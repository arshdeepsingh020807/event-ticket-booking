# syntax=docker/dockerfile:1.7
# Multi-stage build for the booking API. Built for linux/arm64 (Graviton t4g) or amd64 alike.
FROM node:24.22.3-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY e2e/package.json e2e/
# argon2 ships prebuilt binaries, so no package needs its install script (and none may run one).
RUN npm ci --ignore-scripts --workspace=shared --workspace=backend --include-workspace-root
COPY shared shared
COPY backend backend
RUN npm run build -w shared && npm run build -w backend

FROM node:24.22.3-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
COPY e2e/package.json e2e/
RUN npm ci --ignore-scripts --omit=dev --workspace=shared --workspace=backend && npm cache clean --force

FROM node:24.22.3-bookworm-slim
ENV NODE_ENV=production PORT=3000
# Patch OS packages from the base image, and drop npm/npx, which the running API never uses.
RUN apt-get update && apt-get -y upgrade && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY --from=build /app/shared/package.json shared/package.json
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/backend/package.json backend/package.json
COPY --from=build /app/backend/dist backend/dist
COPY backend/migrations backend/dist/migrations
USER node
WORKDIR /app/backend
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
# exec form so SIGTERM from Docker reaches Node and the graceful drain runs.
CMD ["node", "dist/src/server.js"]
