# Reproducible Cloud Run image: resolve dependencies from the committed Bun lockfile.
# Build with the same pinned Bun version used by Web CI; run on the supported Node 24 runtime.
FROM oven/bun:1.4.5 AS build

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Keep only runtime dependencies in the final image.
RUN bun install --frozen-lockfile --production

FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080

WORKDIR /app

COPY --from=build --chown=node:node /app /app

USER node

EXPOSE 8080
CMD ["node", "server.ts"]
