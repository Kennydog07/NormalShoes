#!/usr/bin/env bash
# Spins up a throwaway local Postgres, applies the Supabase stub + migrations,
# and runs supabase/tests/*.test.sql. Requires Postgres 15+ binaries on PATH
# (or PG_BIN pointing at them).
set -euo pipefail
cd "$(dirname "$0")/.."
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PG_BIN:$PATH"
DIR="$(mktemp -d)"; PORT="${PGTEST_PORT:-54329}"
RUN=""
cleanup() { $RUN pg_ctl -D "$DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }

RUN=""; if [ "$(id -u)" = "0" ]; then chown -R postgres "$DIR" 2>/dev/null || true; RUN="runuser -u postgres --"; fi
trap cleanup EXIT
$RUN initdb -D "$DIR/data" -U postgres -A trust >/dev/null
$RUN pg_ctl -D "$DIR/data" -o "-p $PORT -k $DIR" -l "$DIR/log" -w start >/dev/null
PSQL="psql -X -q -v ON_ERROR_STOP=1 -h $DIR -p $PORT -U postgres -d postgres"
$PSQL -f supabase/tests/_supabase_stub.sql
for f in supabase/migrations/*.sql; do $PSQL -f "$f"; done
$PSQL -f supabase/tests/_grants.sql
for t in supabase/tests/*.test.sql; do echo "== $t"; $PSQL -f "$t"; done
echo "== demo data (vitest against the same database)"
DATABASE_URL="postgres://postgres@localhost:$PORT/postgres?host=$DIR" VITE_CONFIG_NATIVE_IGNORE_WARNING=true npx vitest run tests/db
