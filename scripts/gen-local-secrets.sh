#!/usr/bin/env bash
# Create random secrets for the local cluster. A secret that already exists is kept,
# so this is safe to run every time. They never leave this machine.
set -euo pipefail
cd "$(dirname "$0")/.."
FILE=deploy/overlays/local/secrets.env
hex() { openssl rand -hex "$1"; }
umask 077
touch "$FILE"
ensure() { grep -q "^$1=" "$FILE" || echo "$1=$2" >> "$FILE"; }
ensure POSTGRES_PASSWORD "$(hex 24)"
ensure PLATFORM_DB_PASSWORD "$(hex 24)"
ensure PGBOUNCER_AUTH_PASSWORD "$(hex 24)"
ensure GARAGE_RPC_SECRET "$(hex 32)"
ensure GARAGE_ADMIN_TOKEN "$(hex 32)"
ensure S3_ACCESS_KEY_ID "GK$(hex 12)"
ensure S3_SECRET_ACCESS_KEY "$(hex 32)"
# Encrypts the secrets the platform stores for client apps.
ensure SECRETS_KEY "$(hex 32)"
