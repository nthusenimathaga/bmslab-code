#!/usr/bin/env bash
# The real servers' secrets, kept in git encrypted with SOPS and age.
#   scripts/prod-secrets.sh            the first time: make a key and the file; after that: ask
#                                      for each key still saying fill-in, without showing it
#   scripts/prod-secrets.sh NAME ...   ask for these keys again, to change them
#   scripts/prod-secrets.sh edit       open the whole file in the terminal's editor
#
# The age key that unlocks them is ~/.config/sops/age/keys.txt on this machine. Keep a copy in
# your password manager: without it the secrets cannot be read again.
set -euo pipefail
cd "$(dirname "$0")/.."
FILE=deploy/overlays/prod/secrets.enc.env
KEYS="${SOPS_AGE_KEY_FILE:-$HOME/.config/sops/age/keys.txt}"
# SOPS's own default on macOS is ~/Library/Application Support, so say where the key is.
export SOPS_AGE_KEY_FILE="$KEYS"

if [ ! -f "$KEYS" ]; then
  mkdir -p "$(dirname "$KEYS")"
  (umask 077; age-keygen -o "$KEYS")
  echo "Made $KEYS. Copy it into your password manager now."
fi
RECIPIENT=$(age-keygen -y "$KEYS")

if [ ! -f .sops.yaml ]; then
  cat > .sops.yaml <<EOF
creation_rules:
  - path_regex: deploy/overlays/prod/secrets\.enc\.env\$
    age: $RECIPIENT
EOF
fi

# Where each key comes from, in docs/BETA-SETUP.md, and how it starts when we know.
where() {
  case "$1" in
    CLOUDFLARE_API_TOKEN) echo "step 2, Cloudflare" ;;
    PLATFORM_RESEND_KEY) echo "step 3, the Resend key named platform, starts re_" ;;
    RESEND_KEY) echo "step 3, the Resend key named apps, starts re_" ;;
    RESEND_WEBHOOK_SECRET) echo "step 3, the Resend webhook's signing secret, starts whsec_" ;;
    PLATFORM_BULKSMS_TOKEN | BULKSMS_TOKEN) echo "step 4, TOKEN_ID:TOKEN_SECRET" ;;
    ANTHROPIC_API_KEY) echo "step 5, starts sk-ant-" ;;
    ASSEMBLYAI_API_KEY) echo "step 6, AssemblyAI" ;;
    GHCR_TOKEN) echo "step 7, GitHub, starts ghp_" ;;
    PAYFAST_MERCHANT_ID) echo "PayFast sandbox → Settings → Developer Settings, the Merchant ID" ;;
    PAYFAST_MERCHANT_KEY) echo "the Merchant Key, next to it" ;;
    PAYFAST_PASSPHRASE) echo "the Salt Passphrase you set there" ;;
    *) echo "see docs/BETA-SETUP.md" ;;
  esac
}

# Catch a key pasted into the wrong place before it is saved.
looks_wrong() {
  case "$1" in
    PLATFORM_RESEND_KEY | RESEND_KEY) [[ $2 != re_* ]] ;;
    RESEND_WEBHOOK_SECRET) [[ $2 != whsec_* ]] ;;
    PLATFORM_BULKSMS_TOKEN | BULKSMS_TOKEN) [[ $2 != *:* ]] ;;
    ANTHROPIC_API_KEY) [[ $2 != sk-ant-* ]] ;;
    GHCR_TOKEN) [[ $2 != ghp_* ]] ;;
    *) false ;;
  esac
}

if [ -f "$FILE" ]; then
  # By hand, in the terminal's editor: scripts/prod-secrets.sh edit
  [ "${1:-}" = edit ] && exec sops edit "$FILE"
  # Named keys, to change one already filled in; otherwise every key still saying fill-in.
  names="$*"
  [ -n "$names" ] || names=$(sops decrypt "$FILE" | awk -F= '$2 ~ /fill-in/ {print $1}')
  if [ -z "$names" ]; then
    echo "Every key is filled in. To change one: make secrets SET=NAME"
    exit 0
  fi
  echo "Paste each key and press Enter. Nothing shows while you paste."
  echo "Press Enter on its own to skip one and come back later."
  echo
  bulksms=""
  for name in $names; do
    if [ "$name" = PLATFORM_BULKSMS_TOKEN ] || [ "$name" = BULKSMS_TOKEN ]; then
      # BulkSMS shows two values; the platform signs in with them joined by a colon. One
      # account serves both lines, so ask once.
      if [ -z "$bulksms" ]; then
        read -rsp "BulkSMS Token ID (step 4): " id
        echo
        read -rsp "BulkSMS Token Secret (step 4): " secret
        echo
        id=$(printf '%s' "$id" | tr -d '[:space:]')
        secret=$(printf '%s' "$secret" | tr -d '[:space:]')
        [ -n "$id" ] && [ -n "$secret" ] && bulksms="$id:$secret"
        unset id secret
      fi
      value="$bulksms"
    else
      read -rsp "$name ($(where "$name")): " value
      echo
    fi
    value=$(printf '%s' "$value" | tr -d '[:space:]')
    if [ -z "$value" ]; then
      echo "  skipped"
    elif looks_wrong "$name" "$value"; then
      echo "  not saved: that doesn't look like this key. Run make secrets again to retry."
    else
      jq -Rn --arg v "$value" '$v' | sops set --value-stdin "$FILE" "[\"$name\"]"
      echo "  saved"
    fi
  done
  unset value bulksms
  left=$(sops decrypt "$FILE" | awk -F= '$2 ~ /fill-in/ {print $1}' | tr '\n' ' ')
  echo
  if [ -n "$left" ]; then echo "Still to fill in: $left"; else echo "Every key is filled in."; fi
  exit 0
fi

hex() { openssl rand -hex "$1"; }
PLAIN=$(mktemp)
trap 'rm -f "$PLAIN"' EXIT
cat > "$PLAIN" <<EOF
POSTGRES_PASSWORD=$(hex 24)
PLATFORM_DB_PASSWORD=$(hex 24)
PGBOUNCER_AUTH_PASSWORD=$(hex 24)
GARAGE_RPC_SECRET=$(hex 32)
GARAGE_ADMIN_TOKEN=$(hex 32)
S3_ACCESS_KEY_ID=GK$(hex 12)
S3_SECRET_ACCESS_KEY=$(hex 32)
SECRETS_KEY=$(hex 32)
RESEND_WEBHOOK_SECRET=fill-in
BULKSMS_WEBHOOK_SECRET=$(hex 24)
AI_DRIVER=anthropic
ANTHROPIC_API_KEY=fill-in
ASSEMBLYAI_API_KEY=fill-in
PLATFORM_RESEND_KEY=fill-in
RESEND_KEY=fill-in
PLATFORM_BULKSMS_TOKEN=fill-in
BULKSMS_TOKEN=fill-in
PAYFAST_MERCHANT_ID=10000100
PAYFAST_MERCHANT_KEY=46f0cd694581a
PAYFAST_PASSPHRASE=jt7NOE43FZPn
CLOUDFLARE_API_TOKEN=fill-in
BACKUP_KEY_ID=fill-in
BACKUP_KEY=fill-in
BACKUP_ENCRYPTION_KEY=$(hex 32)
UPTIME_SECRET=$(hex 32)
ALERT_PHONE=+27fill-in
ALERT_EMAIL=fill-in@bmslab.co.za
REGISTRY_PASSWORD=$(hex 32)
GHCR_USER=fill-in
GHCR_TOKEN=fill-in
EOF
sops encrypt --input-type dotenv --output-type dotenv --filename-override "$FILE" "$PLAIN" > "$FILE"
echo "Made $FILE. Run this script again to fill in each 'fill-in'."
