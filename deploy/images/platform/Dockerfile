# syntax=docker/dockerfile:1
# Two images from one build.
#
# platform (the default): every platform service. The command picks the entrypoint:
#   api      node api/server.cjs        (default)
#   setup    node api/setup.cjs
#   ops      node api/ops.cjs
#   gateway  node gateway/server.cjs
#   studio   node studio/server/index.mjs
#
# app-runner (--target app-runner): the one image every client app's pod runs.
ARG PG_SCHEMA_DIFF=bmslab/pg-schema-diff:dev
FROM ${PG_SCHEMA_DIFF} AS pg-schema-diff

FROM node:24-slim AS build
RUN npm install -g pnpm@10.28.0
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile --offline
RUN pnpm --filter @bms/api --filter @bms/gateway --filter @bms/app-runner --filter @bms/studio build

FROM node:24-slim AS app-runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/apps/app-runner/dist/main.cjs ./runner.cjs
USER node
CMD ["node", "runner.cjs"]

FROM node:24-slim AS platform
ENV NODE_ENV=production
WORKDIR /app
# Plans every schema change before the API applies it.
COPY --from=pg-schema-diff /pg-schema-diff /usr/local/bin/pg-schema-diff
COPY --from=build /repo/apps/api/dist ./api
COPY --from=build /repo/apps/gateway/dist ./gateway
COPY --from=build /repo/packages/db/migrations ./migrations
COPY --from=build /repo/apps/studio/.output ./studio
USER node
CMD ["node", "api/server.cjs"]
