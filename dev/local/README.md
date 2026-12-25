# Local stack

The whole app against a throwaway database, for checking screens and SQL without touching the live project.
It is Postgres + PostgREST plus `server.mjs`, a small stand-in for Supabase auth and storage. Never deployed.

```sh
dev/local/start.sh   # fresh database: all migrations, then demo data. Leaves the server running on :54321
dev/local/build.sh   # builds the web app against it, served at http://localhost:54321
node dev/local/shot.mjs /tmp/shots / /wushi /hall   # signs in as stone and screenshots those paths
```

Accounts: `stone`, `demo_jay`, `demo_kim`, `demo_lee`, `demo_max`, all with the password `password`.
SQL console: `psql -h localhost -p 5433 -U postgres app`. Rerun `start.sh` after changing a migration or the demo data.
Storage rules (RLS on `storage.objects`) are created but not enforced here; test those in SQL.

Edge functions: anything under `/functions/v1` goes to port 8000. Run one there with Deno and the secrets it needs, e.g. `deno run -A --no-config --node-modules-dir=none supabase/functions/send-push/index.ts`. Without one, the app behaves as if it isn't deployed.
