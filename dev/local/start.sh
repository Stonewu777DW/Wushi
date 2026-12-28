#!/usr/bin/env bash
# Fresh local database with every migration and the demo data, then PostgREST and server.mjs in the background.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$here/../..
data=/tmp/klore-local; bin=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
pg() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }

if [ -f $data/pids ]; then kill $(cat $data/pids) 2>/dev/null || true; fi
[ -d $data/db ] && pg "$bin/pg_ctl -D $data/db -m immediate stop" >/dev/null 2>&1 || true
rm -rf $data; mkdir -p $data/files $data/bin; chmod 777 $data
pg "$bin/initdb -D $data/db -A trust -U postgres" >/dev/null
pg "$bin/pg_ctl -D $data/db -o '-p 5433 -k /tmp' -l $data/pg.log -w start" >/dev/null

export PGHOST=localhost PGPORT=5433 PGUSER=postgres
createdb app
q() { psql -v ON_ERROR_STOP=1 -q app "$@"; }
q -f "$here/stubs.sql"
for f in "$root"/supabase/migrations/*.sql; do q -f "$f" || { echo "failed: $f"; exit 1; }; done
q -c "insert into auth.users (email, raw_user_meta_data) values ('stone@users.wushi.app', '{\"username\": \"stone\"}')"
q -f "$root/supabase/demo/demo-data.sql"
q -c "update auth.users set encrypted_password = extensions.crypt('password', extensions.gen_salt('bf', 4))"

# Without a recovery question every first sign in would stop at making one. The answer is "password" too.
q -c "insert into recovery_questions (user_id, question, answer_hash) select id, 'What is the demo word?', hash_answer('password') from profiles"

pgrst=${POSTGREST:-/opt/pgrst/postgrest}
if [ ! -x "$pgrst" ]; then
  curl -sSL https://github.com/PostgREST/postgrest/releases/download/v12.2.3/postgrest-v12.2.3-linux-static-x64.tar.xz | tar xJ -C $data/bin
  pgrst=$data/bin/postgrest
fi
PGRST_DB_URI=postgres://authenticator@localhost:5433/app PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
  PGRST_JWT_SECRET=local-only-secret-local-only-secret PGRST_SERVER_PORT=3001 nohup "$pgrst" >$data/pgrst.log 2>&1 & echo $! >$data/pids
nohup node "$here/server.mjs" >$data/server.log 2>&1 & echo $! >>$data/pids
sleep 2; curl -sf http://localhost:54321/rest/v1/ -o /dev/null && echo "Ready: http://localhost:54321"
