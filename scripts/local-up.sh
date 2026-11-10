#!/usr/bin/env bash
# Bring the whole platform up on this machine: cluster, images, deploy.
set -euo pipefail
cd "$(dirname "$0")/.."
CLUSTER=bmslab
export BMS_LOCAL_DIR="$PWD/.local"
mkdir -p "$BMS_LOCAL_DIR/caddy"

./scripts/gen-local-secrets.sh

if k3d cluster get "$CLUSTER" >/dev/null 2>&1; then
  k3d cluster start "$CLUSTER"
else
  k3d cluster create --config deploy/overlays/local/k3d.yaml
fi

./scripts/build-images.sh
./scripts/import-images.sh
./scripts/deploy.sh local

echo
echo "Studio: https://build.bmslab.localhost"
echo "First time? Run 'make trust' so Chrome accepts the local certificate."
