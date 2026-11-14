#!/bin/sh
# Backups to the off-site bucket (Backblaze B2 on the real servers, a local bucket here).
# Everything is encrypted before it leaves, with BACKUP_ENCRYPTION_KEY.
#
#   bms-backup wal <file>    Postgres's archive_command: send one finished change file
#   bms-backup database      run beside Postgres: a full copy now if there is none, then every night
#   bms-backup files         copy every storage bucket (a nightly CronJob)
#   bms-backup list          the database copies there are
#   bms-backup restore <dir> fetch the newest full copy into an empty data folder, to start a restore
#   bms-backup fetch <file> <path>   Postgres's restore_command: bring back one change file
#
# Settings: BACKUP_S3_ENDPOINT, BACKUP_S3_REGION, BACKUP_S3_BUCKET, BACKUP_KEY_ID, BACKUP_KEY,
# BACKUP_ENCRYPTION_KEY (64 hex characters). The key may add files but not delete them; old
# copies are removed by the bucket's own lifecycle rule.
set -eu

case "${1:-}" in
  wal | database | files | list | restore | fetch) ;;
  *) sed -n '2,14p' "$0"; exit 1 ;;
esac

export WALG_S3_PREFIX="s3://$BACKUP_S3_BUCKET/postgres"
export AWS_ENDPOINT="$BACKUP_S3_ENDPOINT" AWS_REGION="$BACKUP_S3_REGION" AWS_S3_FORCE_PATH_STYLE=true
export AWS_ACCESS_KEY_ID="$BACKUP_KEY_ID" AWS_SECRET_ACCESS_KEY="$BACKUP_KEY"
export WALG_LIBSODIUM_KEY="$BACKUP_ENCRYPTION_KEY" WALG_LIBSODIUM_KEY_TRANSFORM=hex

# Note in the platform's database when a backup last finished, for the admin overview and the alerts.
record() {
  PGPASSWORD="$POSTGRES_PASSWORD" psql -q -h "${PGHOST:-localhost}" -U postgres -d bms_platform -v ON_ERROR_STOP=1 -c \
    "insert into platform_meta (key, value) values ('$1', now()::text)
     on conflict (key) do update set value = excluded.value, updated_at = now()" ||
    echo "could not record $1"
}

case "${1:-}" in
  wal)
    exec wal-g wal-push "$2"
    ;;
  database)
    export PGHOST=localhost PGUSER=postgres PGPASSWORD="$POSTGRES_PASSWORD"
    until pg_isready -q; do sleep 5; done
    full_copy() {
      echo "full copy of the database: starting"
      if wal-g backup-push "$PGDATA"; then record backup_database; echo "full copy: done"; else echo "full copy: FAILED"; return 1; fi
    }
    # A change file is useless without a full copy to start from, so keep trying until there is one.
    until wal-g backup-list 2>/dev/null | grep -q base_ || full_copy; do sleep 600; done
    while true; do
      # Every night at one, South African time.
      now=$(date +%s)
      next=$(TZ=Africa/Johannesburg date -d "today 01:00" +%s)
      [ "$next" -gt "$now" ] || next=$(TZ=Africa/Johannesburg date -d "tomorrow 01:00" +%s)
      sleep $((next - now))
      # A missed night shows as an old backup on the admin overview and in the alerts.
      full_copy || true
    done
    ;;
  files)
    export RCLONE_CONFIG_GARAGE_TYPE=s3 RCLONE_CONFIG_GARAGE_PROVIDER=Other RCLONE_CONFIG_GARAGE_REGION=garage
    export RCLONE_CONFIG_GARAGE_ENDPOINT="$S3_ENDPOINT"
    export RCLONE_CONFIG_GARAGE_ACCESS_KEY_ID="$S3_ACCESS_KEY_ID" RCLONE_CONFIG_GARAGE_SECRET_ACCESS_KEY="$S3_SECRET_ACCESS_KEY"
    case "$BACKUP_S3_ENDPOINT" in
      *backblazeb2.com*)
        # B2's own API, not its S3 one: the bucket has file lock on, and B2 then refuses an S3
        # upload without an MD5, which rclone can't give for encrypted files. B2's own uploads
        # carry a SHA1, which rclone adds at the end, and the bucket's lock applies to them too.
        export RCLONE_CONFIG_OFFSITE_TYPE=b2
        export RCLONE_CONFIG_OFFSITE_ACCOUNT="$BACKUP_KEY_ID" RCLONE_CONFIG_OFFSITE_KEY="$BACKUP_KEY"
        ;;
      *)
        export RCLONE_CONFIG_OFFSITE_TYPE=s3 RCLONE_CONFIG_OFFSITE_PROVIDER=Other RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true
        export RCLONE_CONFIG_OFFSITE_ENDPOINT="$BACKUP_S3_ENDPOINT" RCLONE_CONFIG_OFFSITE_REGION="$BACKUP_S3_REGION"
        export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="$BACKUP_KEY_ID" RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="$BACKUP_KEY"
        ;;
    esac
    export RCLONE_CONFIG_SEALED_TYPE=crypt RCLONE_CONFIG_SEALED_REMOTE="offsite:$BACKUP_S3_BUCKET/files"
    RCLONE_CONFIG_SEALED_PASSWORD=$(rclone obscure "$BACKUP_ENCRYPTION_KEY")
    export RCLONE_CONFIG_SEALED_PASSWORD
    # Copy, never sync: nothing is deleted off-site. The backup bucket itself is left out locally,
    # where it lives in the same storage.
    rclone copy garage: sealed: --exclude "$BACKUP_S3_BUCKET/**" --stats-one-line --stats 1m
    record backup_files
    ;;
  list)
    exec wal-g backup-list
    ;;
  restore)
    exec wal-g backup-fetch "$2" LATEST
    ;;
  fetch)
    exec wal-g wal-fetch "$2" "$3"
    ;;
esac
