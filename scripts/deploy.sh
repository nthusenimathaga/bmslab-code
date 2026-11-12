#!/usr/bin/env bash
# Deploy an overlay in three stages: backing services, then the setup job
# (database, migrations, storage), then the platform pods.
#   scripts/deploy.sh local
#   scripts/deploy.sh prod      the images CI built for the commit that is checked out
set -euo pipefail
cd "$(dirname "$0")/.."
ENV="${1:?usage: deploy.sh <local|prod>}"
OVERLAY="deploy/overlays/$ENV"
[ -d "$OVERLAY" ] || { echo "no overlay at $OVERLAY"; exit 1; }
RENDERED=$(mktemp)
trap 'rm -f "$RENDERED"' EXIT

if [ "$ENV" = local ]; then
  CONTEXT=k3d-bmslab
  kubectl kustomize "$OVERLAY" > "$RENDERED"
else
  CONTEXT="${KUBE_CONTEXT:-bmslab-prod}"
  export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/bmslab-prod.yaml}"
  # The servers run the images `make images` built for a commit, so deploy only that commit.
  [ -z "$(git status --porcelain)" ] || { echo "Commit first, then make images: the servers run the images built for a commit."; exit 1; }
  TAG=$(git rev-parse HEAD)
  # A deploy of images that were never built takes the services down while they fail to pull.
  BUILT=deploy/ansible/out/images-built
  [ "$(cat "$BUILT" 2>/dev/null)" = "$TAG" ] || { echo "The images for ${TAG:0:7} are not built yet: make images first."; exit 1; }
  # The image store on the sandbox node, by the name every node knows it by (group_vars/all.yml).
  REGISTRY=bmslab-images:5000/bmslab
  # The decrypted copy lives only while kustomize reads it. The local overlay's secrets.env is
  # the local cluster's own and is never touched here.
  trap 'rm -f "$RENDERED" "$OVERLAY/secrets.env"' EXIT
  # The image store's password and the registry login are for the nodes (Ansible), not the cluster.
  (umask 077; sops decrypt "$OVERLAY/secrets.enc.env" | grep -vE '^(GHCR_|REGISTRY_PASSWORD=)' > "$OVERLAY/secrets.env")
  kubectl kustomize "$OVERLAY" | sed -E "s#bmslab/(platform|app-runner|sandbox|caddy|pgbouncer|postgres):dev#$REGISTRY/\1:$TAG#g" > "$RENDERED"
  rm -f "$OVERLAY/secrets.env"
fi

k() { kubectl --context "$CONTEXT" "$@"; }
kn() { k -n bmslab "$@"; }
STAGE=bmslab.co.za/stage

echo "==> backing services"
k apply -f "$RENDERED" -l "$STAGE notin (jobs,apps)"
for workload in statefulset/postgres statefulset/garage statefulset/verdaccio statefulset/victoria-logs daemonset/vlagent statefulset/victoria-metrics deployment/kube-state-metrics daemonset/node-exporter deployment/pgbouncer deployment/sablier daemonset/caddy; do
  kn rollout status "$workload" --timeout=300s
done

echo "==> setup job"
kn delete job platform-setup --ignore-not-found
k apply -f "$RENDERED" -l "$STAGE=jobs"
if ! kn wait --for=condition=complete job/platform-setup --timeout=300s; then
  kn logs job/platform-setup --tail=50 || true
  exit 1
fi
kn logs job/platform-setup

echo "==> platform"
k apply -f "$RENDERED" -l "$STAGE=apps"
# The local image tag never changes, so restart to pick up a rebuilt image.
[ "$ENV" = local ] && kn rollout restart deployment/api deployment/gateway deployment/studio deployment/pgbouncer daemonset/caddy >/dev/null
for workload in deployment/api deployment/gateway deployment/studio deployment/pgbouncer daemonset/caddy; do
  kn rollout status "$workload" --timeout=300s
done
echo "==> deployed $ENV"
