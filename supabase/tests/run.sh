#!/usr/bin/env bash
# Testet alle Migrationen + RLS gegen ein lokales Postgres (ohne Supabase).
# Jede Testdatei bekommt eine frische Datenbank.
# Aufruf: PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")"
FAILED=0
for TEST in [1-9]*_test.sql; do
  DB=kaffeekasse_test_$$
  psql -q -c "create database $DB"
  psql -q -d "$DB" -v ON_ERROR_STOP=1 -f 00_supabase_stub.sql $(printf -- '-f %s ' ../migrations/*.sql) >/dev/null
  echo "== $TEST"
  OUT=$(psql -q -d "$DB" -f "$TEST" 2>&1 | grep -E "PASS|FAIL|ERROR" | sed 's/.*NOTICE:  //' || true)
  echo "$OUT"
  echo "$OUT" | grep -qE "FAIL|ERROR" && FAILED=1
  psql -q -c "drop database $DB"
done
exit $FAILED
