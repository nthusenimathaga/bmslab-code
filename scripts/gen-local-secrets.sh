#!/usr/bin/env bash
# Create random secrets for the local cluster. A secret that already exists is kept,
# so this is safe to run every time. They never leave this machine.
set -euo pipefail
cd "$(dirname "$0")/.."
FILE=deploy/overlays/local/secrets.env
hex() { openssl rand -hex "$1"; }
umask 077
touch "$FILE"
# A key added by hand may leave the last line without its newline; the next one must not join it.
[ ! -s "$FILE" ] || [ -z "$(tail -c1 "$FILE")" ] || echo >> "$FILE"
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
# Backups write to a local bucket with the platform's own storage key, encrypted with this.
ensure BACKUP_KEY_ID "$(grep '^S3_ACCESS_KEY_ID=' "$FILE" | cut -d= -f2-)"
ensure BACKUP_KEY "$(grep '^S3_SECRET_ACCESS_KEY=' "$FILE" | cut -d= -f2-)"
ensure BACKUP_ENCRYPTION_KEY "$(hex 32)"
