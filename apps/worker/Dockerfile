# Execution worker. Build context: repository root.
# The worker never runs submitted code itself: it sends it to Judge0 over HTTP and stores the normalised results.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/execution/package.json packages/execution/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
RUN npm ci --workspace @vn/worker --workspace @vn/execution --workspace @vn/api --include-workspace-root=false

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/execution packages/execution
COPY apps/api/prisma apps/api/prisma
COPY apps/worker apps/worker
# The Prisma client is generated from the API's schema (single source of truth for the database).
RUN npm run build -w @vn/execution \
 && npx -w @vn/api prisma generate \
 && npm run build -w @vn/worker

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/execution/package.json packages/execution/package.json
COPY --from=build /app/packages/execution/dist packages/execution/dist
COPY --from=build /app/apps/worker/package.json apps/worker/package.json
COPY --from=build /app/apps/worker/dist apps/worker/dist
WORKDIR /app/apps/worker
USER node
# Liveness: the process exits on fatal errors; compose restarts it.
CMD ["node", "dist/index.js"]
