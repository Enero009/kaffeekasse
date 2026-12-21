# Browser-Test ohne Supabase

Startet die echte App gegen ein lokales Postgres + PostgREST (die REST-Schicht, die auch Supabase nutzt)
und klickt die wichtigsten Abläufe durch: Schnellbuchung, Rückgängig, „Kaffee ausgeben“, Einzahlung,
CSV-Import, Viewer-Rechte.

Voraussetzungen: Postgres 15+, PostgREST 12, Node, Playwright.

```bash
# 1. Datenbank anlegen (Stub + Migrationen) und Rolle für PostgREST
createdb kk_e2e
psql -d kk_e2e -f supabase/tests/00_supabase_stub.sql $(printf -- '-f %s ' supabase/migrations/*.sql)
psql -d kk_e2e -c "create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;"
psql -d kk_e2e -c "insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a','admin@example.org'),
  ('00000000-0000-0000-0000-00000000000b','team@example.org');
  update profiles set role='admin' where email='admin@example.org';"
psql -d kk_e2e -f e2e/seed.sql

# 2. PostgREST (db-uri anpassen), Proxy und App starten
#    jwt-secret = "e2e-test-secret-that-is-at-least-32-chars-long", db-anon-role = "anon"
postgrest pgrst.conf &
node e2e/proxy.cjs &
printf 'VITE_SUPABASE_URL=http://localhost:54321\nVITE_SUPABASE_ANON_KEY=anon\n' > .env.local
npx vite --port 5173 &

# 3. Test (Screenshots landen im angegebenen Ordner)
node e2e/e2e.cjs /tmp/screens

# Phase 3 (Vorrat + Scanner mit simulierter Kamera, die einen echten EAN-13-Barcode zeigt)
python3 e2e/make_barcode_video.py 400606708425 /tmp/barcode.y4m
node e2e/e2e-phase3.cjs /tmp/screens /tmp/barcode.y4m

# Phase 4 (Hinweise beim Wachhalten, CSV-Export)
psql -d kk_e2e -f e2e/seed.sql && psql -d kk_e2e -c "update jobs set last_run_at = null, last_ok_at = null, last_error = null"
node e2e/e2e-phase4.cjs /tmp/screens
```

Vor jedem erneuten Lauf `psql -d kk_e2e -f e2e/seed.sql` (setzt die Testdaten zurück).
**Danach `.env.local` wieder auf das echte Supabase-Projekt stellen.**
