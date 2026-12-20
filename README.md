# Kaffeekasse

Digitale Kaffeekasse der Abteilung – React + TypeScript + Vite, Tailwind, Supabase, PWA.
Die vollständige Spezifikation steht in `CLAUDE.md`.

## Stand: Phase 1 (Grundgerüst)

- Vite + React + TS + Tailwind (shadcn/ui-Komponenten), PWA (installierbar, `noindex`)
- Supabase-Schema mit allen Tabellen, Views (`employee_balances`, `cash_balance`, `current_prices`), Startpreisen
- Rechte per Row Level Security: eingeloggt = lesen, nur Admins schreiben, niemand löscht
- Login (Passwort oder Anmelde-Link), Rollen, Admin-Einstellungen (Anfangsbestand, Sortierung, Strich-Zeitraum, Admins ernennen)
- Liste mit Guthaben (Minus rot), Suche, „Nur Minus“, Mitarbeiter anlegen (Admin)

## Einrichtung

### 1. Supabase-Projekt
1. Auf <https://supabase.com> ein kostenloses Projekt anlegen (Region Frankfurt).
2. **SQL Editor** → Inhalt von `supabase/migrations/20261220000000_init.sql` einfügen → *Run*.
3. **Authentication → Sign In / Providers**: „Allow new users to sign up“ **ausschalten**.
   Sonst könnte sich jeder Fremde ein Konto anlegen und mitlesen.
4. **Authentication → Users → Add user → Create new user** (Häkchen „Auto Confirm User“):
   - dein Admin-Konto
   - ein Team-Konto für alle Kollegen, z. B. `team@…` mit gemeinsamem Passwort
5. **SQL Editor**: `supabase/bootstrap_admin.sql` mit deiner E-Mail ausführen → du bist Admin.

### 2. Lokal starten
```bash
npm install
cp .env.example .env.local   # URL + anon key aus Project Settings → API eintragen
npm run dev                  # http://localhost:5173
```

### 3. Testen (Phase 1)
1. Mit dem **Admin-Konto** anmelden → Badge „Admin“, Tab „Einstellungen“ sichtbar.
2. Zwei Mitarbeiter anlegen (Vorname + Nachname, Plus-Button) → erscheinen alphabetisch nach Vorname.
3. Einstellungen → Anfangsbestand z. B. `87,30` → Speichern → Kassenstand auf der Liste zeigt 87,30 €.
4. Abmelden, mit dem **Team-Konto** anmelden → Badge „Nur ansehen“, kein Eingabefeld, kein Einstellungen-Tab.
5. RLS-Test direkt gegen die API (als Team-Konto darf das **nicht** klappen):
   in den Browser-Entwicklertools (F12 → Konsole) auf der Seite eingeben:
   ```js
   const m = await import('/src/lib/supabase.ts');
   await m.supabase.from('employees').insert({ first_name: 'Hacker' })
   // → error: new row violates row-level security policy
   ```
6. Handy im selben WLAN: `npm run dev -- --host` und die angezeigte Network-Adresse öffnen.
   (Kamera/Scanner geht später nur über HTTPS – also nach dem Deployment.)

### Datenbank-Tests ohne Supabase
Die Migration und alle Rechte-Regeln lassen sich gegen ein lokales Postgres 15+ prüfen:
```bash
PGHOST=localhost PGUSER=postgres ./supabase/tests/run.sh
```
Prüft u. a.: Viewer kann nicht buchen, 3 Kaffee + 1 Tee = −1,80 €, Einzahlung 5 € = +3,20 €,
Storno, Spende ≠ Guthaben, Runde bar = Kasse +10 €, zweite Runde am Tag abgelehnt, Preisänderung, Vorrat.

## Getroffene Entscheidungen
- Anzeige „Vorname Nachname“, Sortierung nach Vorname (umschaltbar)
- Striche zeigen die **aktuelle Woche** (umschaltbar auf Monat), Guthaben läuft durchgehend
- Alte Stände der Papierliste werden als Buchung `uebertrag` erfasst (Schulden negativ, Guthaben positiv)
- Tee wird nur gezählt, nicht im Vorrat geführt
- Märkte für Angebote: REWE, EDEKA, Kaufland, Lidl, Netto
