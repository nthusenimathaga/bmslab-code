#!/usr/bin/env bash
# A throwaway Postgres for the build gates: they create and drop temporary databases in it.
# Its data lives in memory and is gone when the container stops.
set -euo pipefail
NAME=bms-scratch-pg
PORT=54329
if [ "$(docker inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null)" != true ]; then
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run -d --name "$NAME" -e POSTGRES_PASSWORD=scratch -p "127.0.0.1:$PORT:5432" \
    --tmpfs /var/lib/postgresql/data postgres:17 -c fsync=off >/dev/null
fi
for _ in $(seq 1 60); do
  # The image restarts Postgres once while it initialises, so check over TCP, not the socket.
  if docker exec "$NAME" pg_isready -q -h 127.0.0.1 -U postgres 2>/dev/null; then
    echo "postgres://postgres:scratch@127.0.0.1:$PORT/postgres"
    exit 0
  fi
  sleep 0.5
done
echo "scratch Postgres did not start" >&2
exit 1
