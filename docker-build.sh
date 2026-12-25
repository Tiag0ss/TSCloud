#!/bin/bash

# ==============================================================================
# Docker Build and Push Script - TSCloud
# ==============================================================================
# Builds the app image and always tags both the package.json version and latest.
# Usage: ./docker-build.sh
# Env:
#   DOCKER_USERNAME   Docker Hub user (default: tiag0ss)
#   IMAGE_NAME        Full image name without tag (default: $DOCKER_USERNAME/tscloud)
#   SKIP_PUSH=1       Build and tag locally without pushing
#   SKIP_LOGIN=1      Push without prompting docker login
# ==============================================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

echo -e "${GREEN}Docker Build and Push Script${NC}"
echo "======================================"

if ! docker info >/dev/null 2>&1; then
    echo -e "${RED}ERROR: Cannot connect to the Docker daemon${NC}"
    echo ""

    if getent group docker >/dev/null 2>&1 && id -nG "$USER" 2>/dev/null | grep -qw docker; then
        echo -e "${YELLOW}You are in the docker group but this shell session does not have it yet.${NC}"
        echo "Run one of:"
        echo "  newgrp docker"
        echo "  sg docker -c \"./docker-build.sh\""
        echo "  # or open a new terminal / log out and back in"
    elif getent group docker >/dev/null 2>&1 && grep -q "^docker:.*\b${USER}\b" /etc/group 2>/dev/null; then
        echo -e "${YELLOW}You were added to the docker group but this shell was opened before that.${NC}"
        echo "Open a new terminal, or run:"
        echo "  sg docker -c \"./docker-build.sh\""
    else
        echo "On Linux, try:"
        echo "  sudo systemctl start docker"
        echo "  sudo usermod -aG docker \$USER   # then open a new terminal"
    fi

    if ! systemctl is-active --quiet docker 2>/dev/null; then
        echo ""
        echo -e "${YELLOW}Docker service is not running. Start it with:${NC}"
        echo "  sudo systemctl start docker"
    fi

    echo ""
    if [[ "$(pwd)" == /run/media/* ]] || [[ "$(df -T . 2>/dev/null | tail -1)" == *ntfs* ]]; then
        echo -e "${YELLOW}Note: this project is on an NTFS/external drive.${NC}"
        echo "Even with Docker working, builds from NTFS often fail."
        echo "Copy to a native Linux path first, e.g.:"
        echo "  rsync -a --exclude node_modules --exclude .next . ~/TSCloud/"
        echo "  cd ~/TSCloud && ./docker-build.sh"
    fi
    exit 1
fi

FS_TYPE="$(df -T . 2>/dev/null | awk 'NR==2 {print $2}')"
if [[ "$(pwd)" == /run/media/* ]] || [[ "$FS_TYPE" == ntfs* ]] || [[ "$FS_TYPE" == fuse* ]]; then
    echo -e "${YELLOW}[WARN] Building from $FS_TYPE at $(pwd)${NC}"
    echo -e "${YELLOW}       If the build fails with tar/pipe errors, copy the project to an ext4 path first.${NC}"
    echo ""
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
VERSION_TAG="${IMAGE_NAME}:${VERSION}"
LATEST_TAG="${IMAGE_NAME}:latest"

echo ""
echo "Configuration:"
echo "  Docker Hub User: $DOCKER_USERNAME"
echo "  Image Name: $IMAGE_NAME"
echo "  Version tag: $VERSION_TAG"
echo "  Latest tag:  $LATEST_TAG"
echo ""

if [ "${SKIP_PUSH:-0}" != "1" ] && [ "${SKIP_LOGIN:-0}" != "1" ]; then
    echo -e "${BLUE}Logging in to Docker Hub...${NC}"
    if ! docker login; then
        echo -e "${RED}ERROR: Docker login failed${NC}"
        exit 1
    fi
fi

if [ -d node_modules ] && command -v npm >/dev/null 2>&1; then
    echo ""
    echo -e "${BLUE}Running lint and typecheck...${NC}"
    if npm run lint && npm run typecheck; then
        echo -e "${GREEN}[OK] Lint and typecheck passed${NC}"
    else
        echo -e "${RED}ERROR: Lint or typecheck failed${NC}"
        exit 1
    fi
fi

echo ""
echo -e "${BLUE}Building Docker image...${NC}"

build_with_buildx() {
    if ! docker buildx inspect --bootstrap >/dev/null 2>&1; then
        echo -e "${BLUE}Creating buildx builder...${NC}"
        docker buildx create --name tscloud-builder --use --bootstrap >/dev/null
    fi

    # --load keeps both tags available locally for deploy on this machine.
    # Registry copies (when pushing) are created by docker push afterwards.
    docker buildx build \
        -t "$VERSION_TAG" \
        -t "$LATEST_TAG" \
        --load \
        .
}

if docker buildx version >/dev/null 2>&1; then
    if ! build_with_buildx; then
        echo -e "${RED}ERROR: Docker build failed${NC}"
        exit 1
    fi
else
    echo -e "${YELLOW}[WARN] docker buildx not installed — building with the classic builder${NC}"
    echo -e "${YELLOW}       Install buildx for the same result as Docker Desktop.${NC}"
    echo ""
    if ! docker build -t "$VERSION_TAG" -t "$LATEST_TAG" .; then
        echo -e "${RED}ERROR: Docker build failed${NC}"
        exit 1
    fi
fi

echo -e "${GREEN}[OK] Image built successfully${NC}"
echo ""
echo "Local tags:"
echo "  $VERSION_TAG"
echo "  $LATEST_TAG"
docker images "$IMAGE_NAME"

if [ "${SKIP_PUSH:-0}" != "1" ]; then
    echo ""
    echo -e "${BLUE}Pushing to Docker Hub...${NC}"
    if ! docker push "$VERSION_TAG"; then
        echo -e "${RED}ERROR: Docker push failed for $VERSION_TAG${NC}"
        exit 1
    fi
    if ! docker push "$LATEST_TAG"; then
        echo -e "${RED}ERROR: Docker push failed for $LATEST_TAG${NC}"
        exit 1
    fi
    echo -e "${GREEN}[OK] Image built and pushed successfully${NC}"
else
    echo -e "${YELLOW}[SKIP] Push skipped (SKIP_PUSH=1)${NC}"
fi

echo ""
echo "======================================"
echo -e "${GREEN}Build Completed!${NC}"
echo "======================================"
echo ""
echo "Tags:"
echo "  $VERSION_TAG"
echo "  $LATEST_TAG"
echo ""
if [ "${SKIP_PUSH:-0}" != "1" ]; then
    echo "Your image is now available on Docker Hub."
    echo "To pull on another machine:"
    echo "  docker pull $VERSION_TAG"
    echo "  docker pull $LATEST_TAG"
    echo ""
fi
echo "To deploy on this machine:"
echo "  ./deploy.sh"
echo ""
echo "To pull and start elsewhere:"
echo "  PULL=1 ./deploy.sh"
echo ""
