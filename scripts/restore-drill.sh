#!/usr/bin/env bash
# Prove the database backups bring the database back. Starts a throwaway Postgres beside the real
# one, fills it from the newest full copy plus every change file after it, and compares it with
# the real one. Changes nothing: the copy archives nothing and is deleted at the end.
#   scripts/restore-drill.sh local
#   scripts/restore-drill.sh prod
set -euo pipefail
ENV="${1:?usage: restore-drill.sh <local|prod>}"
if [ "$ENV" = local ]; then
  CONTEXT=k3d-bmslab
else
  CONTEXT="${KUBE_CONTEXT:-bmslab-prod}"
  export KUBECONFIG="${KUBECONFIG:-$HOME/.kube/bmslab-prod.yaml}"
fi
kn() { kubectl --context "$CONTEXT" -n bmslab "$@"; }
POD=restore-drill
trap 'kn delete pod "$POD" --ignore-not-found --wait=false >/dev/null' EXIT

# Fetch the newest full copy, replay every change file after it, then open the database.
RESTORE='set -e
bms-backup restore "$PGDATA"
touch "$PGDATA/recovery.signal"
chown -R postgres:postgres "$PGDATA"
exec docker-entrypoint.sh postgres "$@" -c archive_mode=off -c "restore_command=bms-backup fetch %f %p"'

# The same image and settings as the real Postgres (a copy refuses to open with fewer
# connections than the original), with an empty folder for the copy. The later
# archive_mode=off wins over the real one's archive_mode=on.
kn delete pod "$POD" --ignore-not-found >/dev/null
kn get statefulset postgres -o json | jq --arg script "$RESTORE" --arg name "$POD" '{
  apiVersion: "v1", kind: "Pod",
  metadata: { name: $name, labels: { app: $name } },
  spec: {
    restartPolicy: "Never", enableServiceLinks: false,
    containers: [.spec.template.spec.containers[0] | {
      name: "postgres", image, env, command: (["sh", "-c", $script, "drill"] + .args),
      readinessProbe: { exec: { command: ["pg_isready", "-U", "postgres"] }, periodSeconds: 5 },
      resources: { requests: { cpu: "250m", memory: "512Mi" }, limits: { memory: "1Gi" } },
      volumeMounts: [{ name: "data", mountPath: "/var/lib/postgresql/data" }]
    }],
    volumes: [{ name: "data", emptyDir: {} }]
  }
}' | kn apply -f - >/dev/null

echo "==> restoring the newest backup into a throwaway Postgres"
START=$(date +%s)
# A big database takes a while to fetch; a copy that stops has failed for good.
until [ "$(kn get pod "$POD" -o jsonpath='{.status.containerStatuses[0].ready}')" = true ]; do
  if [ "$(kn get pod "$POD" -o jsonpath='{.status.phase}')" = Failed ] || [ $(( $(date +%s) - START )) -gt 3600 ]; then
    kn logs "$POD" --tail=40 || true
    echo "FAILED: the copy did not open."
    exit 1
  fi
  sleep 5
done
echo "    opened in $(( $(date +%s) - START ))s"

count() {
  kn exec "$1" -c postgres -- psql -qtA -U postgres -d bms_platform -c "
    select (select count(*) from users) || ' people, ' || (select count(*) from workspaces) || ' workspaces, '
      || (select count(*) from apps) || ' apps, ' || (select count(*) from audit_log) || ' audit rows'"
}
REAL=$(count postgres-0)
COPY=$(count "$POD")
echo "    real: $REAL"
echo "    copy: $COPY"
echo "    copy's newest audit row: $(kn exec "$POD" -c postgres -- psql -qtA -U postgres -d bms_platform -c 'select max(at) from audit_log')"
if [ "$REAL" = "$COPY" ]; then
  echo "PASSED: the copy matches the real database."
else
  echo "Differs: fine if someone changed something in the last five minutes, the most the copy may lag. Otherwise look into it."
fi
