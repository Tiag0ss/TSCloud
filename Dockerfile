# syntax=docker/dockerfile:1
FROM node:26-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY vendor ./vendor
RUN npm ci

FROM node:26-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN node scripts/copy-swagger.mjs \
  && npm run build \
  && rm -f .next/standalone/.env .next/standalone/.env.production \
  && rm -rf .next/standalone/public \
  && find .next/standalone -name '*.map' -delete

FROM node:26-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=43127
ENV APP_PORT=43127
RUN apt-get update \
  && apt-get install -y --no-install-recommends gosu \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd -r app \
  && useradd -r -g app app
COPY --from=builder /app/public ./public
COPY --from=builder --chown=app:app /app/.next/standalone ./
COPY --from=builder --chown=app:app /app/.next/static ./.next/static
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
COPY --chown=app:app tls-proxy.mjs docker-start.sh ./
COPY --chown=app:app scripts/unlock-master-key.mjs ./scripts/unlock-master-key.mjs
RUN chmod 755 /usr/local/bin/docker-entrypoint.sh docker-start.sh
EXPOSE 43127 8443
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||'43127')+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["/app/docker-start.sh"]
