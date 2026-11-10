#!/bin/sh
# PgBouncer signs in to Postgres as one lookup role and reads every other role's
# password hash through auth_query, so this file only ever holds that one role.
set -eu
printf '"%s" "%s"\n' "$PGBOUNCER_AUTH_USER" "$PGBOUNCER_AUTH_PASSWORD" > /tmp/userlist.txt
exec pgbouncer /etc/pgbouncer/pgbouncer.ini
