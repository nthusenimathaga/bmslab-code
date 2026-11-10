#!/usr/bin/env bash
# Trust the local cluster's certificate authority on this Mac (asks for your password).
set -euo pipefail
cd "$(dirname "$0")/.."
CERT=.local/caddy/caddy/pki/authorities/local/root.crt
[ -f "$CERT" ] || { echo "No certificate yet at $CERT. Run 'make up' and open the studio once first."; exit 1; }
sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain "$CERT"
echo "Trusted. Restart Chrome if the warning is still showing."
