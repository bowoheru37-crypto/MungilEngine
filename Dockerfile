# Cloud Run container for the canonical Express + Vite application.
# Match package.json engines.node (24.x) and the canonical Vercel runtime.
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080

WORKDIR /app

COPY package.json ./
RUN npm install --no-package-lock --no-audit --no-fund

COPY . .
RUN npm run build

# Node 24's built-in TypeScript support runs the same entrypoint as package.json start.
USER node

EXPOSE 8080
CMD ["node", "server.ts"]
