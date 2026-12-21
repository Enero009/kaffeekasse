# Kaffeekasse

Digitale Kaffeekasse der Abteilung – React + TypeScript + Vite, Tailwind, Supabase, PWA.
Die vollständige Spezifikation steht in `CLAUDE.md`.

## Stand: Phase 4 (Angebote & Extras)

### Phase 4
- Angebote-Tab: nach Kategorie (Kaffeebohnen, Milch, Zucker, Tee), Händler als farbiges Text-Abzeichen, Preis, alter Preis, Grundpreis,
  Gültigkeit klein daneben („ab Do. 24.12. – Sa. 27.12.“, „nur Sa. 27.12.“), Filter nach Markt, Links zu den Prospekten
- „Eure Sorte im Angebot“: beobachtete Produkte aus dem Vorrat werden hervorgehoben
- Admins können Angebote selbst eintragen und wieder löschen
- Automatischer Abruf **einmal pro Woche (Montag)** – Quelle wird noch geklärt
- Wachhalten der Datenbank jeden Donnerstag (Netlify Scheduled Function `netlify/functions/wachhalten.mts`)
- Rote Hinweise für Admins, wenn ein automatischer Ablauf fehlschlägt oder nicht läuft; „Verbindung prüfen“ in den Einstellungen
- CSV-Export: Guthaben, Buchungen, Vorrat & Einkäufe, Runden (pro Monat)

Netlify braucht dafür zusätzlich die Umgebungsvariable `SUPABASE_SECRET_KEY` (geheimer Schlüssel aus Supabase → Project Settings → API Keys).
Er wird nur in den Netlify-Funktionen auf dem Server benutzt, nie im Browser.


### Phase 3
- Vorrat-Tab: Karten je Kategorie (Kaffeebohnen, Milch, Zucker, Sonstiges) mit Füllstand, ±1-Knöpfen und „Nachkaufen“ (orange) bzw. „Leer“ (rot)
- Barcode-Scanner mit der Handykamera (eingebaute Erkennung auf Android, mitgelieferte WASM-Erkennung auf iPhone – ohne fremde Server), Taschenlampen-Knopf, wenn Handy/Browser ihn anbieten
- Unbekannte Barcodes: Name, Marke, Größe, Bild und Kategorie automatisch von Open Food Facts
- Einkauf mit Anzahl und **Preis pro Packung** (Gesamtbetrag wird berechnet), „Aus der Kasse“ (vom Kassenstand abgezogen) oder „Privat“; der Preis wird am Produkt gemerkt und beim nächsten Einkauf vorgeschlagen; „Aufgebraucht“ −1
- Dialoge öffnen ohne Tastatur (kein automatischer Fokus auf Eingabefelder)
- Lagerbuchungen stornierbar (Bestand und Kasse werden zurückgerechnet), Bestand kann nie negativ werden
- Startseite: Hinweis „Nachkaufen: …“, wenn etwas unter den Mindestbestand fällt


### Phase 2
- Strichliste mit Zählstrich-SVG (5er-Bündel), Zahl klein daneben, Gratis-Striche gold
- Schnellbuchung +☕ / +🍵 mit „Rückgängig“ (5 s), Preis kommt aus der Datenbank
- Detailseite je Person: Einzahlung (5/10/20 €/frei), Spende mit Anlass, Korrektur, Übertrag Papierliste, Storno, Name ändern, deaktivieren
- „Kaffee ausgeben“ (10-€-Runde, bar oder vom Guthaben) mit Banner für alle; an dem Tag werden keine Striche gemacht (Kaffee ist frei). Schon gemachte Striche bleiben bezahlt, ein Strich trotz Runde kostet normal (mit Rückfrage)
- Verlauf: alle Buchungen mit Filter, „Spenden & Runden“, Runden-Übersicht mit Kaffee/Tee-Zahl und Storno
- Einstellungen: Preise (mit Historie), Betrag „Kaffee ausgeben“, Mitarbeiter aktivieren/deaktivieren, CSV-Import der Namensliste mit altem Stand
- Liste aktualisiert sich, wenn man die App wieder öffnet

### Phase 1

- Vite + React + TS + Tailwind (shadcn/ui-Komponenten), PWA (installierbar, `noindex`)
- Supabase-Schema mit allen Tabellen, Views (`employee_balances`, `cash_balance`, `current_prices`), Startpreisen
- Rechte per Row Level Security: eingeloggt = lesen, nur Admins schreiben, niemand löscht
- Login (Passwort oder Anmelde-Link), Rollen, Admin-Einstellungen (Anfangsbestand, Sortierung, Strich-Zeitraum, Admins ernennen)
- Liste mit Guthaben (Minus rot), Suche, „Nur Minus“, Mitarbeiter anlegen (Admin)

## Einrichtung

**Nur Handy/Tablet?** → Schritt-für-Schritt in [`EINRICHTUNG-HANDY.md`](EINRICHTUNG-HANDY.md) (Supabase + Vercel, ganz ohne PC).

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

### Migrationen
Alle Dateien in `supabase/migrations/` **der Reihe nach** im SQL-Editor ausführen.
Bereits eingespielte Dateien nicht noch einmal ausführen – nur die neuen.
`20261220020000_grants.sql` vergibt die Tabellenrechte, die neue Supabase-Projekte nicht mehr automatisch setzen
(ohne sie: „permission denied for table …“).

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

### Testen (Phase 2)
1. Einstellungen → **Namensliste importieren**: z. B.
   ```
   Marcel;Aigner;-3,50
   Stefan;Bauer;2,00
   Anna Zeller
   ```
   → Vorschau prüfen → importieren. Marcel steht mit −3,50 € rot in der Liste, Stefan mit +2,00 €.
2. Bei Anna 3× **+☕** und 1× **+🍵** → Guthaben −1,80 €, Zeile rot, Striche ||| und |.
3. Im Toast **Rückgängig** tippen → Strich und Betrag verschwinden wieder.
4. Auf „Anna Zeller“ tippen → **Einzahlung 5 €** → +3,20 €, Zeile nicht mehr rot.
5. **Kaffee ausgeben** → Marcel, 🎂 Geburtstag, bar → Banner oben, Kassenstand +10 €.
   Annas Striche von heute bleiben bezahlt. Tippt man heute auf +☕, fragt die App nach („trotzdem buchen?“)
   und berechnet den Strich normal. Der Button „Kaffee ausgeben“ ist für heute weg.
6. Verlauf → Runden → Runde stornieren → Banner weg, Kasse −10 €.
7. Einstellungen → Kaffeepreis 0,60 € → alte Buchungen bleiben bei 0,50 €.
8. Mit dem Team-Konto: gleiche Liste, Banner sichtbar, aber keine Buttons.

### Datenbank-Tests ohne Supabase
Die Migration und alle Rechte-Regeln lassen sich gegen ein lokales Postgres 15+ prüfen:
```bash
PGHOST=localhost PGUSER=postgres ./supabase/tests/run.sh
```
85 Prüfungen, u. a.: Viewer kann nicht buchen (auch nicht per RPC), 3 Kaffee + 1 Tee = −1,80 €, Einzahlung 5 € = +3,20 €,
Storno, Spende ≠ Guthaben, Runde bar/vom Guthaben, Gratis-Getränke während der Runde, zweite Runde am Tag abgelehnt, Preisänderung, Vorrat.

Ein Browser-Test der ganzen App ohne Supabase steht in `e2e/README.md`.

## Getroffene Entscheidungen
- Anzeige „Vorname Nachname“, Sortierung nach Vorname (umschaltbar)
- Striche zeigen die **aktuelle Woche** (umschaltbar auf Monat), Guthaben läuft durchgehend
- Alte Stände der Papierliste werden als Buchung `uebertrag` erfasst (Schulden negativ, Guthaben positiv)
- Tee wird nur gezählt, nicht im Vorrat geführt
- Märkte für Angebote: REWE, EDEKA, Kaufland, Lidl, Netto
