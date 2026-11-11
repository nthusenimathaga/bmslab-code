#!/usr/bin/env bash
# Build the images this repo owns. TAG defaults to "dev" for the local cluster.
set -euo pipefail
cd "$(dirname "$0")/.."
TAG="${TAG:-dev}"
PREFIX="${IMAGE_PREFIX:-bmslab}"
build() { docker build --platform linux/amd64 "$@"; }

build -t "$PREFIX/pg-schema-diff:$TAG" deploy/images/pg-schema-diff
for target in platform app-runner sandbox; do
  build -t "$PREFIX/$target:$TAG" --target "$target" --build-arg PG_SCHEMA_DIFF="$PREFIX/pg-schema-diff:$TAG" \
    -f deploy/images/platform/Dockerfile .
done
build -t "$PREFIX/caddy:$TAG" deploy/images/caddy
build -t "$PREFIX/pgbouncer:$TAG" deploy/images/pgbouncer
