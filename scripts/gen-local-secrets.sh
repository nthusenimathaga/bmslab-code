#!/usr/bin/env bash
# Create random secrets for the local cluster, once. They never leave this machine.
set -euo pipefail
cd "$(dirname "$0")/.."
FILE=deploy/overlays/local/secrets.env
[ -f "$FILE" ] && exit 0
hex() { openssl rand -hex "$1"; }
umask 077
cat > "$FILE" <<SECRETS
POSTGRES_PASSWORD=$(hex 24)
PLATFORM_DB_PASSWORD=$(hex 24)
PGBOUNCER_AUTH_PASSWORD=$(hex 24)
GARAGE_RPC_SECRET=$(hex 32)
GARAGE_ADMIN_TOKEN=$(hex 32)
S3_ACCESS_KEY_ID=GK$(hex 12)
S3_SECRET_ACCESS_KEY=$(hex 32)
SECRETS
echo "wrote $FILE"
