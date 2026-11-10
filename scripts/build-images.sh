#!/usr/bin/env bash
# Build the three images this repo owns. TAG defaults to "dev" for the local cluster.
set -euo pipefail
cd "$(dirname "$0")/.."
TAG="${TAG:-dev}"
PREFIX="${IMAGE_PREFIX:-bmslab}"
docker build --platform linux/amd64 -t "$PREFIX/platform:$TAG" -f deploy/images/platform/Dockerfile .
docker build --platform linux/amd64 -t "$PREFIX/caddy:$TAG" deploy/images/caddy
docker build --platform linux/amd64 -t "$PREFIX/pgbouncer:$TAG" deploy/images/pgbouncer
