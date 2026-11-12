#!/usr/bin/env bash
# BMS Lab's own DNS on Cloudflare, with Cloudflare's `cf` command (npm install --global cf, then
# cf auth login).
#   deploy/servers/cloudflare.sh zones      add bmslab.co.za and bmslab.site; prints their nameservers
#   deploy/servers/cloudflare.sh records    point the names at the servers (after make servers)
#   DRY=1 deploy/servers/cloudflare.sh records    show what would change, change nothing
#
# Every record is DNS only, never proxied: Caddy holds the certificates and must see the visitor.
# Safe to run again: a record that is already right is left alone.
set -euo pipefail
cd "$(dirname "$0")/../.."
INVENTORY=deploy/ansible/inventory/aws.yml
ZONES="bmslab.co.za bmslab.site"

command -v cf >/dev/null || { echo "Install Cloudflare's CLI first: npm install --global cf"; exit 1; }
command -v jq >/dev/null || { echo "Install jq first: brew install jq"; exit 1; }

zone_id() { cf zones list --name "$1" | jq -r '.[0].id // empty'; }

zones() {
  local account
  account="${CLOUDFLARE_ACCOUNT_ID:-$(cf accounts list | jq -r '.[0].id')}"
  for zone in $ZONES; do
    if [ -z "$(zone_id "$zone")" ]; then
      echo "==> adding $zone"
      cf zones create --account-id "$account" --name "$zone" --type full >/dev/null
    fi
    echo "$zone: set these nameservers at the registrar:"
    cf zones list --name "$zone" | jq -r '.[0].name_servers[] | "  " + .'
    echo "$zone: records Cloudflare has (compare with the registrar's DNS page before switching):"
    cf dns records list --zone "$(zone_id "$zone")" | jq -r '.[] | "  \(.type)\t\(.name)\t\(.content)"'
  done
}

# A records only. name is the full name, such as build.bmslab.co.za.
point() {
  local name="$1" ip="$2" id current body
  body="{\"type\":\"A\",\"name\":\"$name\",\"content\":\"$ip\",\"proxied\":false,\"ttl\":300}"
  read -r id current < <(cf dns records list --zone "$ZONE_ID" --name "$name" --type A | jq -r '.[0] | "\(.id // "") \(.content // "")"')
  if [ "$current" = "$ip" ]; then
    echo "  $name already $ip"
  elif [ -n "$id" ]; then
    echo "  $name $current -> $ip"
    cf dns records update "$id" --zone "$ZONE_ID" --body "$body" ${DRY:+--dry-run} >/dev/null
  else
    echo "  $name -> $ip (new)"
    cf dns records create --zone "$ZONE_ID" --body "$body" ${DRY:+--dry-run} >/dev/null
  fi
}

records() {
  [ -f "$INVENTORY" ] || { echo "No $INVENTORY yet: run make servers first."; exit 1; }
  ip_of() { grep -E "^ +$1: \{" "$INVENTORY" | sed -E 's/.*public_ip: ([0-9.]+).*/\1/'; }
  local platform runtime
  platform=$(ip_of platform)
  runtime=$(ip_of runtime)

  # The website and the studio run on the platform node.
  ZONE_ID=$(zone_id bmslab.co.za)
  echo "==> bmslab.co.za"
  for name in bmslab.co.za www.bmslab.co.za build.bmslab.co.za; do point "$name" "$platform"; done

  # Client apps and their previews run on the runtime node, the edge.
  ZONE_ID=$(zone_id bmslab.site)
  echo "==> bmslab.site"
  for name in bmslab.site '*.bmslab.site' '*.preview.bmslab.site'; do point "$name" "$runtime"; done
}

case "${1:-}" in
  zones) zones ;;
  records) records ;;
  *) sed -n '2,9p' "$0"; exit 1 ;;
esac
