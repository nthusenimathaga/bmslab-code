#!/usr/bin/env bash
# Run the nine build gates on an app:  scripts/gates.sh examples/salon
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/.local/bin:$PATH"
command -v pg-schema-diff >/dev/null || ./scripts/install-tools.sh
export SCRATCH_DATABASE_URL="${SCRATCH_DATABASE_URL:-$(./scripts/scratch-db.sh)}"
exec pnpm exec tsx packages/gates/src/cli.ts run "$@"
