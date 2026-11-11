# Three images from one build.
#
# platform (the default): every platform service. The command picks the entrypoint:
#   api      node api/server.cjs        (default)
#   setup    node api/setup.cjs
#   ops      node api/ops.cjs
#   gateway  node gateway/server.cjs
#   studio   node studio/server/index.mjs
#
# app-runner (--target app-runner): the one image every client app's pod runs.
#
# sandbox (--target sandbox): what a build sandbox runs. The agent runner, the build gates
# and the app template with its packages already installed, so a build starts in seconds.
ARG PG_SCHEMA_DIFF=bmslab/pg-schema-diff:dev
FROM ${PG_SCHEMA_DIFF} AS pg-schema-diff

FROM node:24-slim AS build
# git is for the build sandbox, which is this stage with an app laid out in it. It is installed
# here, before any source is copied, so a change to the code never fetches it again.
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/* \
    && npm install -g pnpm@10.28.0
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

FROM build AS sandbox
COPY --from=pg-schema-diff /pg-schema-diff /usr/local/bin/pg-schema-diff
# The package mirror a sandbox installs from. pnpm remembers which registry an app's packages
# came from and fetches them all again if that changes, so the app laid out here names the
# same registry a sandbox will use.
ARG SANDBOX_REGISTRY=http://verdaccio.bmslab.svc.cluster.local:4873
# The app is laid out with its own copy of pnpm's store beside it, so a sandbox can relink
# packages after a change to dependencies without downloading them again. The store is filled
# from the shared download cache, then cut down to what this app uses.
ENV npm_config_store_dir=/pnpm-store APP_DIR=/home/node/app CI=true
RUN --mount=type=cache,id=pnpm,target=/pnpm-cache \
    mkdir -p /pnpm-store && cp -a /pnpm-cache/v10 /pnpm-store/ && rm -rf /pnpm-store/v10/projects \
    && pnpm exec tsx packages/gates/src/cli.ts sync $APP_DIR \
    && cp examples/salon/pnpm-lock.yaml $APP_DIR/ \
    && cd $APP_DIR && pnpm install --prefer-offline --ignore-scripts --no-frozen-lockfile \
    && echo "registry=$SANDBOX_REGISTRY" > .npmrc \
    && pnpm install --offline --ignore-scripts --frozen-lockfile \
    && pnpm store prune \
    && chown -R node:node /home/node /pnpm-store
USER node
WORKDIR /repo/apps/runner
CMD ["node", "--import", "tsx", "src/main.ts"]

FROM node:24-slim AS platform
ENV NODE_ENV=production
WORKDIR /app
# Plans every schema change before the API applies it.
COPY --from=pg-schema-diff /pg-schema-diff /usr/local/bin/pg-schema-diff
COPY --from=build /repo/apps/api/dist ./api
COPY --from=build /repo/apps/gateway/dist ./gateway
COPY --from=build /repo/packages/db/migrations ./migrations
COPY --from=build /repo/apps/studio/.output ./studio
# The example app the scripted stand-in for the model builds.
COPY --from=build /repo/examples/salon ./fixtures/salon
USER node
CMD ["node", "api/server.cjs"]
