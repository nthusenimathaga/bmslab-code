#!/usr/bin/env bash
# Deploy an overlay in three stages: backing services, then the setup job
# (database, migrations, storage), then the platform pods.
#   scripts/deploy.sh local
#   KUBE_CONTEXT=<context> scripts/deploy.sh prod
set -euo pipefail
cd "$(dirname "$0")/.."
ENV="${1:?usage: deploy.sh <local|prod>}"
OVERLAY="deploy/overlays/$ENV"
[ -d "$OVERLAY" ] || { echo "no overlay at $OVERLAY"; exit 1; }
if [ "$ENV" = local ]; then CONTEXT=k3d-bmslab; else CONTEXT="${KUBE_CONTEXT:?set KUBE_CONTEXT for $ENV}"; fi

k() { kubectl --context "$CONTEXT" "$@"; }
kn() { k -n bmslab "$@"; }
STAGE=bmslab.co.za/stage

echo "==> backing services"
k apply -k "$OVERLAY" -l "$STAGE notin (jobs,apps)"
for workload in statefulset/postgres statefulset/garage statefulset/verdaccio statefulset/victoria-logs daemonset/vlagent statefulset/victoria-metrics deployment/kube-state-metrics daemonset/node-exporter deployment/pgbouncer deployment/sablier daemonset/caddy; do
  kn rollout status "$workload" --timeout=300s
done

echo "==> setup job"
kn delete job platform-setup --ignore-not-found
k apply -k "$OVERLAY" -l "$STAGE=jobs"
if ! kn wait --for=condition=complete job/platform-setup --timeout=300s; then
  kn logs job/platform-setup --tail=50 || true
  exit 1
fi
kn logs job/platform-setup

echo "==> platform"
k apply -k "$OVERLAY" -l "$STAGE=apps"
# The local image tag never changes, so restart to pick up a rebuilt image.
[ "$ENV" = local ] && kn rollout restart deployment/api deployment/gateway deployment/studio deployment/pgbouncer daemonset/caddy >/dev/null
for workload in deployment/api deployment/gateway deployment/studio deployment/pgbouncer daemonset/caddy; do
  kn rollout status "$workload" --timeout=300s
done
echo "==> deployed $ENV"
