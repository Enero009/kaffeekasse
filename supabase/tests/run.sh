#!/usr/bin/env bash
# Testet Migration + RLS gegen ein lokales Postgres (ohne Supabase).
# Aufruf: PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")"
DB=kaffeekasse_test_$$
psql -q -c "create database $DB"
trap 'psql -q -c "drop database $DB"' EXIT
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f 00_supabase_stub.sql -f ../migrations/*_init.sql
OUT=$(psql -q -d "$DB" -f 10_rls_test.sql 2>&1 | grep -E "PASS|FAIL|ERROR" | sed 's/.*NOTICE:  //')
echo "$OUT"
! echo "$OUT" | grep -qE "FAIL|ERROR"
