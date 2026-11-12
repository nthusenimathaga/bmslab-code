#!/usr/bin/env bash
# Put the uptime monitor on Cloudflare, or update it. Safe to run again.
#   deploy/uptime/deploy.sh      (or: make uptime)
#
# Needs Wrangler signed in once (npx wrangler@4.138.0 login) and the servers' encrypted secrets
# (make secrets). Its alerts use the platform's own SMS and email keys from those.
set -euo pipefail
cd "$(dirname "$0")"
WRANGLER=(npx --yes wrangler@4.138.0)
# No questions: after d1 create, Wrangler otherwise waits for an answer about its config file.
export CI=true
SECRETS=../overlays/prod/secrets.enc.env

# Its database, made once. The id is not secret and is kept in wrangler.jsonc.
if grep -q '"DATABASE_ID"' wrangler.jsonc; then
  id=$("${WRANGLER[@]}" d1 list --json | jq -r '.[] | select(.name == "bms-uptime") | .uuid')
  [ -n "$id" ] || id=$("${WRANGLER[@]}" d1 create bms-uptime --location weur 2>&1 | grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)
  [ -n "$id" ] || { echo "Could not make the database."; exit 1; }
  sed -i.bak "s/\"DATABASE_ID\"/\"$id\"/" wrangler.jsonc && rm -f wrangler.jsonc.bak
  echo "Database bms-uptime is $id (now in wrangler.jsonc; commit it)."
fi

"${WRANGLER[@]}" deploy

# The secrets it shares with the platform, and where alerts go.
PLAIN=$(mktemp)
trap 'rm -f "$PLAIN"' EXIT
sops decrypt "$SECRETS" | jq -Rn '[inputs | capture("^(?<key>[A-Z_]+)=(?<value>.*)$")] | from_entries |
  { UPTIME_SECRET, BULKSMS_TOKEN: .PLATFORM_BULKSMS_TOKEN, RESEND_KEY: .PLATFORM_RESEND_KEY, ALERT_PHONE, ALERT_EMAIL }' > "$PLAIN"
"${WRANGLER[@]}" secret bulk "$PLAIN"
echo "The uptime monitor is at https://uptime.bmslab.co.za and runs every five minutes."
