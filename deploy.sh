#!/bin/bash

# ==============================================================================
# Docker Deploy Script - TSCloud
# ==============================================================================
# Starts the Compose stack from the tagged image (package.json version + latest).
# Usage: ./deploy.sh
# Env:
#   DOCKER_USERNAME   Docker Hub user (default: tiag0ss)
#   IMAGE_NAME        Full image name without tag (default: $DOCKER_USERNAME/tscloud)
#   TSCLOUD_TAG       Tag to run (default: latest)
#   PULL=1            Pull the version and latest tags before starting
#   BUILD=1           Build locally first via ./docker-build.sh (SKIP_PUSH=1)
# ==============================================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

echo -e "${GREEN}Docker Deploy Script${NC}"
echo "======================================"

if ! docker info >/dev/null 2>&1; then
    echo -e "${RED}ERROR: Cannot connect to the Docker daemon${NC}"
    exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
    echo -e "${RED}ERROR: docker compose is required${NC}"
    exit 1
fi

if [ ! -f .env ]; then
    echo -e "${RED}ERROR: .env not found${NC}"
    echo "Create it with: node scripts/prepare-env.mjs"
    exit 1
fi

if ! grep -q "^DB_PASSWORD=" .env || ! grep -q "^ONLYOFFICE_JWT_SECRET=" .env; then
    echo -e "${RED}ERROR: .env is missing DB_PASSWORD or ONLYOFFICE_JWT_SECRET${NC}"
    exit 1
fi

if [ ! -f package.json ]; then
    echo -e "${RED}ERROR: package.json not found${NC}"
    exit 1
fi

VERSION="$(node -p "require('./package.json').version" 2>/dev/null || true)"
if [ -z "$VERSION" ]; then
    VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' package.json | head -n 1)"
fi
if [ -z "$VERSION" ] || [ "$VERSION" = "latest" ]; then
    echo -e "${RED}ERROR: package.json version is missing or invalid${NC}"
    exit 1
fi

DOCKER_USERNAME="${DOCKER_USERNAME:-tiag0ss}"
IMAGE_NAME="${IMAGE_NAME:-${DOCKER_USERNAME}/tscloud}"
TSCLOUD_TAG="${TSCLOUD_TAG:-latest}"
VERSION_TAG="${IMAGE_NAME}:${VERSION}"
LATEST_TAG="${IMAGE_NAME}:latest"
RUN_IMAGE="${IMAGE_NAME}:${TSCLOUD_TAG}"

APP_PORT="$(grep -E '^APP_PORT=' .env | tail -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
APP_PORT="${APP_PORT:-43127}"

echo ""
echo "Configuration:"
echo "  Image: $RUN_IMAGE"
echo "  Version tag: $VERSION_TAG"
echo "  Latest tag:  $LATEST_TAG"
echo "  App port: $APP_PORT"
echo ""

export TSCLOUD_IMAGE="$RUN_IMAGE"

if [ "${BUILD:-0}" = "1" ]; then
    echo -e "${BLUE}Building image before deploy...${NC}"
    SKIP_PUSH=1 ./docker-build.sh
fi

if [ "${PULL:-0}" = "1" ]; then
    echo -e "${BLUE}Pulling image tags...${NC}"
    docker pull "$VERSION_TAG"
    docker pull "$LATEST_TAG"
fi

if ! docker image inspect "$RUN_IMAGE" >/dev/null 2>&1; then
    echo -e "${YELLOW}Local image $RUN_IMAGE not found. Trying to pull...${NC}"
    if ! docker pull "$RUN_IMAGE"; then
        echo -e "${RED}ERROR: Image $RUN_IMAGE is not available locally or on the registry${NC}"
        echo "Build it with: ./docker-build.sh"
        echo "Or: BUILD=1 ./deploy.sh"
        exit 1
    fi
fi

echo -e "${BLUE}Starting Compose stack...${NC}"
docker compose up -d --no-build --remove-orphans

echo ""
echo -e "${BLUE}Waiting for health check...${NC}"
HEALTH_URL="http://127.0.0.1:${APP_PORT}/health"
OK=0
for _ in $(seq 1 30); do
    if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
        OK=1
        break
    fi
    sleep 2
done

if [ "$OK" != "1" ]; then
    echo -e "${RED}ERROR: Health check failed at $HEALTH_URL${NC}"
    echo "Checking app logs:"
    docker compose logs --tail 40 app
    exit 1
fi

echo -e "${GREEN}[OK] Health check passed${NC}"
echo ""
echo "======================================"
echo -e "${GREEN}Deployment completed successfully${NC}"
echo "======================================"
echo ""
echo "Running image: $RUN_IMAGE"
echo "Tags available after ./docker-build.sh:"
echo "  $VERSION_TAG"
echo "  $LATEST_TAG"
echo ""
echo "App:     http://127.0.0.1:${APP_PORT}"
echo "Health:  $HEALTH_URL"
echo "Logs:    docker compose logs -f app"
echo "Unlock:  docker compose exec -it app npm run unlock"
echo ""
