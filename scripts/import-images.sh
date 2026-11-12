#!/usr/bin/env bash
# Copy images from Docker into the local cluster, so the cluster never downloads them itself.
set -euo pipefail
cd "$(dirname "$0")/.."
CLUSTER=bmslab
NODE="k3d-$CLUSTER-server-0"

# A pull can hang on one layer. Give each attempt a time limit and try again;
# Docker keeps the layers it already has, so a retry carries on from there.
pull() {
  local image="$1" pid watchdog
  for attempt in 1 2 3 4 5 6; do
    docker pull -q "$image" >/dev/null &
    pid=$!
    ( sleep 240; kill -9 "$pid" 2>/dev/null ) &
    watchdog=$!
    if wait "$pid" 2>/dev/null; then kill "$watchdog" 2>/dev/null; return 0; fi
    kill "$watchdog" 2>/dev/null || true
    echo "pull of $image did not finish (attempt $attempt), retrying"
  done
  echo "could not pull $image" >&2
  return 1
}

# Our own images change on every build, so they always go in.
IMAGES=(bmslab/platform:dev bmslab/app-runner:dev bmslab/sandbox:dev bmslab/caddy:dev bmslab/pgbouncer:dev bmslab/postgres:dev)

# Third-party images are pulled once and only imported if the cluster lacks them.
PRESENT="$(docker exec "$NODE" crictl images 2>/dev/null | awk 'NR>1 {print $1":"$2}')"
while read -r image; do
  case "$image" in ''|'#'*) continue ;; esac
  if grep -qE "(^|/)${image}\$" <<<"$PRESENT"; then continue; fi
  docker image inspect "$image" >/dev/null 2>&1 || pull "$image"
  IMAGES+=("$image")
done < deploy/images/third-party.txt

k3d image import --cluster "$CLUSTER" "${IMAGES[@]}"
