#!/usr/bin/env bash
# Build the images this repo owns. TAG defaults to "dev" for the local cluster.
set -euo pipefail
cd "$(dirname "$0")/.."
TAG="${TAG:-dev}"
PREFIX="${IMAGE_PREFIX:-bmslab}"
# BUILD_NETWORK=host on the image builder node, where Docker has no network of its own.
build() { docker build --platform linux/amd64 ${BUILD_NETWORK:+--network "$BUILD_NETWORK"} "$@"; }

build -t "$PREFIX/pg-schema-diff:$TAG" deploy/images/pg-schema-diff
for target in platform app-runner sandbox; do
  build -t "$PREFIX/$target:$TAG" --target "$target" --build-arg PG_SCHEMA_DIFF="$PREFIX/pg-schema-diff:$TAG" \
    -f deploy/images/platform/Dockerfile .
done
build -t "$PREFIX/caddy:$TAG" -f deploy/images/caddy/Dockerfile .
build -t "$PREFIX/pgbouncer:$TAG" deploy/images/pgbouncer
build -t "$PREFIX/postgres:$TAG" deploy/images/postgres

# PUSH=1 sends them to the image store, which is how `make images` hands them to the real servers.
if [ "${PUSH:-}" = 1 ]; then
  for image in platform app-runner sandbox caddy pgbouncer postgres; do
    docker push "$PREFIX/$image:$TAG"
  done
fi
