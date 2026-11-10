#!/usr/bin/env bash
# Build pg-schema-diff for this machine into .local/bin. It publishes no binaries,
# so it is compiled in Docker from the same pinned version the platform image uses.
set -euo pipefail
cd "$(dirname "$0")/.."
case "$(uname -s)" in Darwin) GOOS=darwin ;; *) GOOS=linux ;; esac
case "$(uname -m)" in arm64 | aarch64) GOARCH=arm64 ;; *) GOARCH=amd64 ;; esac
mkdir -p .local/bin
docker build --build-arg GOOS=$GOOS --build-arg GOARCH=$GOARCH \
  --output type=local,dest=.local/bin deploy/images/pg-schema-diff
echo "installed .local/bin/pg-schema-diff"
