# syntax=docker/dockerfile:1
# One image for every platform service. The command picks the entrypoint:
#   api     node api/server.cjs        (default)
#   setup   node api/setup.cjs
#   studio  node studio/server/index.mjs
FROM node:24-slim AS build
RUN npm install -g pnpm@10.28.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm --filter @bms/api build && pnpm --filter @bms/studio build

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/apps/api/dist ./api
COPY --from=build /repo/packages/db/migrations ./migrations
COPY --from=build /repo/apps/studio/.output ./studio
USER node
CMD ["node", "api/server.cjs"]
