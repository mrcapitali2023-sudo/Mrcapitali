# syntax=docker/dockerfile:1
FROM oven/bun:1.4-alpine AS runtime

WORKDIR /app

# Install dependencies (none required, but keeps the layer cache warm).
COPY package.json ./
RUN bun install --production 2>/dev/null || true

# App source.
COPY src ./src
COPY public ./public
COPY README.md ./

# Data directory for SQLite (mount a persistent volume here in production).
ENV DATA_DIR=/data
RUN mkdir -p /data
VOLUME ["/data"]

ENV PORT=3000
ENV HOST=0.0.0.0
EXPOSE 3000

# Healthcheck.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/ >/dev/null 2>&1 || exit 1

CMD ["bun", "run", "src/server.js"]