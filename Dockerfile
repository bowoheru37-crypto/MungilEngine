# Cloud Run container for the canonical Express + Vite application.
# Keep the same server.ts and route contracts used by Vercel and local development.
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080

WORKDIR /app

COPY package.json ./
RUN npm install --no-package-lock --no-audit --no-fund

COPY . .
RUN npm run build

# The application is TypeScript-first and uses .js specifiers for source modules.
# tsx resolves the repository's TypeScript module graph consistently on Cloud Run.
USER node

EXPOSE 8080
CMD ["./node_modules/.bin/tsx", "server.ts"]
