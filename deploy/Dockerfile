# Web ve API aynı imajdan çalışır; hangisinin başlayacağını compose.yml belirler.
FROM node:22-bookworm-slim
RUN corepack enable
WORKDIR /app
ENV COREPACK_HOME=/opt/corepack NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm install --frozen-lockfile
# Web'in API adresi ve harita kaynağı derleme sırasında sabitlenir.
ARG API_URL=http://api:4000
ARG NEXT_PUBLIC_MAP_TILES
ENV API_URL=$API_URL
RUN pnpm --filter @karavan/web build \
 && mkdir -p /data/storage && chown node:node /data/storage \
 && chown -R node:node apps/web/.next
ENV NODE_ENV=production
USER node
