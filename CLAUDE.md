# Projekt: Digitale Kaffeekasse

> **So benutzt du die Datei:** Lege sie in einen leeren Projektordner (gerne umbenannt in `CLAUDE.md`, dann liest Claude Code sie automatisch). Starte Claude Code dort und schreib:
>
> *„Lies KAFFEEKASSE.md komplett. Stell mir zuerst die offenen Fragen aus Abschnitt 12, dann setz Phase 1 um. Arbeite Phase für Phase und zeig mir nach jeder Phase, wie ich es lokal teste."*

---

## 1. Ziel

Eine moderne **Webseite** für die Kaffeekasse unserer Abteilung: Jeder Kollege kann sie **selbst auf seinem Handy** öffnen und den aktuellen Stand sehen (läuft im Handy-Browser und am PC, auch als App-Symbol auf dem Homescreen speicherbar). Sie ersetzt die Papier-Strichliste:

- Strichliste für **Kaffee (0,50 €)** und **Tee (0,30 €)** pro Mitarbeiter
- **Guthaben** pro Person (Plus/Minus), Minus rot markiert
- **Einzahlungen** und **Spenden**
- **„Kaffee ausgeben“**: jemand zahlt pauschal **10 €** (z. B. Geburtstag), dann ist Kaffee/Tee an dem Tag für alle gratis
- **Vorrat**: Kaffeebohnen, Milch, Zucker (und Tee) – per **Barcode-Scan** mit dem Handy
- ~~**Angebote**~~ (gestrichen, siehe §15)
- **Rollen**: Admins dürfen bearbeiten, alle anderen nur ansehen

Sprache der Oberfläche: **Deutsch**. Währung: Euro, intern immer in **Cent als Integer** rechnen (keine Fließkommazahlen für Geld).

---

## 2. Technik-Stack (Entscheidung)

| Baustein | Wahl | Warum |
|---|---|---|
| Frontend | **React + TypeScript + Vite**, **Tailwind CSS**, **shadcn/ui** (Komponenten), **lucide-react** (Icons) | modern, schnell, gut mit Claude Code |
| App-Form | **PWA** (vite-plugin-pwa) | auf dem Handy-Homescreen installierbar, kein App Store |
| Backend/DB | **Supabase** (Postgres, Auth, Row Level Security, Edge Functions, pg_cron) | Login + Datenbank + Rechte in einem, Free-Tier reicht |
| Barcode | **`barcode-detector`** (npm, Polyfill auf ZXing-WASM-Basis) | nutzt die native Browser-API, wo vorhanden, sonst WASM – funktioniert auch auf iPhone/Safari |
| Produktdaten | **Open Food Facts API** (kostenlos, kein Key) | EAN → Name, Marke, Menge, Bild |
| Angebote | Austauschbarer `OfferProvider` (siehe Abschnitt 8) | es gibt keine offizielle Angebots-API |
| Hosting | **Vercel** oder **Netlify** (Free) | HTTPS automatisch – **Kamera geht im Browser nur über HTTPS** |

Wichtige Fakten zu den Bausteinen:
- Safari auf iPhone unterstützt die native `BarcodeDetector`-API nicht (nur hinter einem Entwickler-Flag). Deshalb zwingend das Polyfill-Paket `barcode-detector` verwenden; es patcht nur, wenn die native API fehlt.
- Supabase Free: 500 MB Datenbank, 50.000 aktive Nutzer/Monat, 2 Projekte. **Free-Projekte werden nach 7 Tagen ohne Aktivität pausiert** → in Werksferien/Weihnachten relevant. Lösung: täglicher Keep-alive (GitHub Action oder Vercel Cron, die eine kleine Abfrage macht).
- Open Food Facts: Endpoint `GET https://world.openfoodfacts.org/api/v2/product/{ean}?fields=product_name,brands,quantity,image_front_small_url,categories_tags`. Einen eigenen `User-Agent` setzen (z. B. `Kaffeekasse/1.0 (kontakt@…)`). `world.openfoodfacts.net` ist die Testumgebung, für echten Betrieb `.org` nehmen.

---

## 3. Rollen & Rechte

| Rolle | Darf |
|---|---|
| **admin** (Vorarbeiter + Ersteller) | alles: Striche buchen, Einzahlungen, Spenden, Mitarbeiter anlegen, Vorrat, Preise, Angebote, Storno |
| **viewer** (alle Mitarbeiter) | nur ansehen: Liste, Guthaben, Vorrat, Angebote |

Umsetzung:
- Tabelle `profiles (user_id, role)` mit `role in ('admin','viewer')`.
- **Rechte über Row Level Security in Postgres** erzwingen, nicht nur im Frontend: `select` für eingeloggte Nutzer, `insert/update/delete` nur, wenn `role = 'admin'`.
- **Lesezugang:** Ein gemeinsames Team-Konto (`viewer`) für alle Kollegen, einmal im Handy-Browser einloggen, Sitzung bleibt bestehen. So sind Namen und Guthaben **nicht öffentlich im Internet** sichtbar.
- Admins: eigene Konten (E-Mail + Passwort oder Magic Link). Erster Admin wird manuell im Supabase-Dashboard gesetzt; danach kann ein Admin weitere Admins ernennen.
- Seite mit `noindex` ausliefern (keine Suchmaschinen).

---

## 4. Datenmodell (Postgres)

```sql
-- Mitarbeiter
create table employees (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  active boolean not null default true,      -- ausgeschiedene ausblenden statt löschen
  created_at timestamptz not null default now()
);

-- Preise mit Historie (Preisänderung verändert alte Buchungen nicht)
create table prices (
  id uuid primary key default gen_random_uuid(),
  item text not null check (item in ('kaffee','tee')),
  price_cents int not null,
  valid_from timestamptz not null default now()
);
-- Startwerte: kaffee 50, tee 30

-- Alle Geldbewegungen pro Person
create table bookings (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid references employees(id),
  type text not null check (type in ('kaffee','tee','einzahlung','spende','korrektur')),
  quantity int not null default 1,
  amount_cents int not null,          -- Vorzeichen: Verbrauch negativ, Einzahlung positiv
  note text,                          -- z. B. "Geburtstag 🎂"
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reversed_at timestamptz,            -- Storno statt Löschen
  reversed_by uuid references auth.users(id)
);

-- Produkte im Vorrat
create table products (
  id uuid primary key default gen_random_uuid(),
  barcode text unique,                -- EAN, optional
  name text not null,
  brand text,
  category text not null check (category in ('bohnen','milch','zucker','tee','sonstiges')),
  package_size text,                  -- z. B. "1 kg", "1 l"
  image_url text,
  stock int not null default 0,       -- Anzahl Packungen
  min_stock int not null default 1,   -- Warnschwelle
  active boolean not null default true
);

-- Lagerbewegungen (Einkauf, Verbrauch, Korrektur)
create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id),
  delta int not null,                 -- +3 Einkauf, -1 aufgebraucht
  reason text not null check (reason in ('einkauf','verbrauch','korrektur')),
  price_cents int,                    -- bei Einkauf: bezahlter Betrag aus der Kasse
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
```

Views/Berechnungen:
- `employee_balances`: Guthaben = Summe `amount_cents` aller nicht stornierten Buchungen ohne Typ `spende`.
- **Kassenstand** = Anfangsbestand + Einzahlungen + Spenden − Einkäufe (`stock_movements.price_cents`).
- `products.stock` per Trigger aus `stock_movements` aktuell halten.
- **Audit:** Nichts hart löschen, Geld-Buchungen nur stornieren. Jede Buchung speichert, welcher Admin sie gemacht hat.

---

## 5. Hauptansicht: Strichliste

Layout pro Zeile (Handy zuerst, auch am PC gut lesbar):

```
| Guthaben | Name              | Kaffee ☕                  | Tee 🍵        |
|  +2,50 € | Aigner, Marcel    | 𝍸𝍸 ||  (12)               | | (1)        |
|  −1,80 € | Bauer, Stefan     | 𝍸 |||  (8)                 | — (0)        |   ← rötlich
```

- **Alphabetisch** sortiert (Standard: Nachname, umschaltbar auf Vorname).
- **Guthaben ganz links**, vor dem Namen. Minus → roter Hintergrund/Text; Plus und 0 → neutral/weiß.
- **Striche** als echte Zählstriche in 5er-Bündeln (4 senkrecht + 1 quer), als SVG gezeichnet. Daneben **klein und blass die Zahl** in Klammern.
- **Welche Striche werden gezeigt?** Die Striche zeigen den **aktuellen Zeitraum** (Standard: laufender Monat, in den Einstellungen änderbar), damit die Liste nicht endlos wächst. Das Guthaben läuft durchgehend weiter.
- Suchfeld oben + Filter „nur Minus“.
- Kopfzeile: Kassenstand, Anzahl Kaffees diesen Monat, Warnung falls Vorrat niedrig.

**Admin-Schnellbuchung** (das Wichtigste für den Alltag):
- In jeder Zeile Buttons **+☕** und **+🍵** (groß genug für Daumen/Arbeitshandschuhe).
- Nach jeder Buchung kurzer Toast „Kaffee für Marcel gebucht – **Rückgängig**“ (5 Sekunden).
- Tippen auf den Namen öffnet die Detailansicht: Verlauf, Einzahlung buchen, Korrektur, Storno.

Viewer sehen dieselbe Liste ohne Buttons.

---

## 6. Einzahlungen & Spenden

- **Einzahlung:** Admin wählt Person, Betrag (Schnellwahl 5 € / 10 € / 20 € / frei) → Guthaben steigt.
- **Spende** (Kategorie z. B. „Geburtstag“, „Einstand“, „Abschied“, „Sonstiges“ + Notiz): Geld kommt in die Kasse, zählt **nicht** zum persönlichen Guthaben. Wird in einer eigenen Liste „Spenden & Runden“ mit Emoji angezeigt, z. B. „🎂 Marcel hat 20 € zum Geburtstag gespendet“.
### „Kaffee ausgeben“ (Tagesrunde) – Pflichtfunktion
Wer Kaffee ausgibt (Geburtstag, Einstand usw.), zahlt **pauschal 10,00 €** und alle trinken an diesem Tag gratis.

- Admin tippt auf **„Kaffee ausgeben“** → wählt Person, Anlass (🎂 Geburtstag, 🎉 Einstand, 👋 Abschied, ☕ Sonstiges + Notiz) und Datum (Standard: heute).
- Der Betrag ist **fest 10,00 €**. Er steht in den Einstellungen und kann dort geändert werden, wird aber bei jeder Runde mitgespeichert, damit alte Runden gleich bleiben.
- Zahlungsart wählen:
  - **bar bezahlt** → Kassenstand +10 €, Guthaben der Person bleibt gleich
  - **vom Guthaben** → Guthaben der Person −10 €
- Solange die Runde läuft (bis Tagesende), werden **alle Kaffee- und Tee-Buchungen kostenlos** (0 €) gebucht und mit der Runde verknüpft. In der Strichliste erscheinen diese Striche in einer anderen Farbe (z. B. gold), damit man sie erkennt.
- Oben auf der Startseite erscheint für alle ein Banner: **„☕ Heute gibt Marcel Kaffee aus – 🎂 Geburtstag“**.
- Pro Tag maximal eine Runde (zweiten Versuch mit Hinweis abfangen).
- Eigene Übersicht „Runden“: wer wann ausgegeben hat und wie viele Kaffees/Tees an dem Tag getrunken wurden.

Datenmodell-Ergänzung:

```sql
create table rounds (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references employees(id),
  day date not null unique,                 -- eine Runde pro Tag
  occasion text not null,                   -- geburtstag | einstand | abschied | sonstiges
  note text,
  amount_cents int not null default 1000,   -- 10,00 €
  paid_cash boolean not null,               -- true = bar, false = vom Guthaben
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reversed_at timestamptz
);
alter table bookings add column round_id uuid references rounds(id);
-- bookings.type um 'runde' erweitern (Abbuchung beim Sponsor, falls paid_cash = false)
```

---

## 7. Vorrat & Barcode-Scanner

Unten auf der Startseite (und als eigener Tab): Karten für **Kaffeebohnen, Milch, Zucker, Tee** mit Füllstandsbalken (Bestand vs. Mindestbestand). Unter Mindestbestand → orange/rot + Hinweis „Nachkaufen“.

**Scan-Ablauf (nur Admin):**
1. Button **„Scannen“** → Kamera öffnet sich (Rückkamera, `facingMode: environment`).
2. EAN erkannt (kurzes Vibrieren via `navigator.vibrate`).
3. **Produkt bekannt?** → Dialog mit zwei großen Buttons:
   - **„Eingekauft“** → Anzahl (Stepper, Standard 1) + optional bezahlter Preis (wird vom Kassenstand abgezogen)
   - **„Aufgebraucht“** → −1
4. **Produkt unbekannt?** → Open-Food-Facts-Abfrage, Name/Marke/Menge/Bild vorausgefüllt, Admin wählt Kategorie, speichern, dann wie Schritt 3.
5. Nicht gefunden / kein Barcode → manuelle Eingabe.

Zusätzlich auf jeder Produktkarte **−1 / +1 Buttons**, damit man nicht immer scannen muss. (Scannen ist am schnellsten fürs Einräumen nach dem Einkauf, die Buttons fürs „Packung leer“.)

---

## 8. Angebote der Woche (GESTRICHEN – siehe §15, nur noch zur Info)

Ziel: Anzeigen, welche Kaffeebohnen, Milch, Zucker aktuell bei Edeka, Rewe, Lidl, Kaufland, Aldi, Netto, Penny usw. im Angebot sind. Standort-PLZ in den Einstellungen (Standard: **84130 Dingolfing**).

### Ausgangslage
Kein Supermarkt und kein Prospekt-Portal (kaufDA, MeinProspekt, Marktguru) bietet eine **offizielle öffentliche API**. Die Daten gibt es aber auf drei Wegen:

1. **Direkt von den Angebotsseiten der Märkte.** Einige laden ihre Wochenangebote als JSON, das jeder Browser beim Öffnen der Seite auch abruft. Bekannte Quellen (Stand Ende 2026, vor dem Bau prüfen):
   - **EDEKA:** `edeka.de/eh/service/eh/offers?limit=…&marketId=…` (JSON, Markt-ID des Edeka in der Nähe; `marketId=1` = bundesweit)
   - **PENNY:** `penny.de/.rest/offers/by-category/{woche}/{kategorie}` + Marktsuche über `/.rest/market`
   - **ALDI SÜD:** `api.aldi-sued.de/v3/product-search` (Kategorie Wochenangebote)
   - **REWE:** bundesweite Angebote als HTML unter `rewe.de/angebote/…`; die App-Schnittstelle braucht inzwischen ein App-Zertifikat → **nicht** nutzen
   - **Lidl, Kaufland, Netto:** keine einfache JSON-Quelle bekannt → über Weg 2
2. **Prospekt-Portal kaufDA über einen fertigen Scraper-Dienst** (z. B. Apify-Actor „kaufDA Scraper“): liefert alle Angebote aus den Prospekten **nach Stadt, Händler und Suchwort**, also z. B. Stadt „Dingolfing“, Händler „Lidl, Kaufland, Netto, EDEKA, REWE“, Suchwort „Kaffee“. Deckt **alle** Märkte ab, kostet aber ein paar Cent pro Abruf und braucht einen Apify-Token.
3. **Marktguru** über inoffizielle npm-Pakete (`@udondan/marktguru`, `sydev/marktguru`).

Alle drei Wege sind **inoffiziell** und können sich jederzeit ändern. Deshalb gilt: Abruf nur **serverseitig**, nur **einmal täglich**, nur wenige Suchbegriffe, Ergebnisse cachen, und wenn eine Quelle ausfällt, läuft die App normal weiter.

### Umsetzung
- Interface `OfferProvider { id; search(terms: string[], location): Promise<Offer[]> }` mit
  `Offer = { source, retailer, title, brand?, price_cents, old_price_cents?, unit_price?, valid_from, valid_to, image_url?, url? }`.
- **Ein Adapter pro Quelle**, einzeln in den Einstellungen an-/abschaltbar:
  - `EdekaProvider`, `PennyProvider`, `AldiSuedProvider`, `ReweProvider` (direkt, kostenlos)
  - `KaufdaApifyProvider` (für Lidl, Kaufland, Netto und alle anderen; Token als Secret)
  - `MarktguruProvider` (optional)
  - `ManualProvider`: Admin trägt ein Angebot selbst ein (Händler, Produkt, Preis, gültig bis), z. B. nach einem Blick in den Prospekt
- Alle Adapter laufen in einer **Supabase Edge Function**, die **pg_cron täglich um ca. 6 Uhr** startet. Ergebnisse kommen in die Tabelle `offers_cache`. Doppelte Angebote (gleicher Händler + Titel + Preis) werden zusammengefasst. Die App liest nur den Cache.
- **Suchbegriffe** in den Einstellungen pflegbar, Standard: „Kaffeebohnen“, „Kaffee ganze Bohne“, „Espresso Bohnen“, „Milch“, „H-Milch“, „Zucker“, „Tee“. Danach filtern, damit z. B. „Milchschokolade“ nicht als Milch erscheint (Ausschlussliste).
- **Händler-Filter**: Standard EDEKA, Netto, Kaufland, REWE, Lidl, Aldi Süd, Penny, Norma. Standort: Dingolfing / 84130.
- **Anzeige:** Tab „Angebote“, gruppiert nach Kategorie (Bohnen · Milch · Zucker · Tee), sortiert nach Preis bzw. Preis pro kg/l. Je Karte: Händler-Name als farbiges Text-Badge (keine Logos), Produkt, Preis, durchgestrichener alter Preis, „gültig bis Sa.“, Link zum Angebot. Oben „Zuletzt aktualisiert: heute 06:02“.
- **Fallback:** Liefert keine Quelle etwas, zeigt der Tab Links zu den Angebotsseiten der Märkte und zu kaufDA für Dingolfing.
- **Merkliste:** Produkte aus dem Vorrat können „beobachtet“ werden; Treffer mit gleichem Namen/Marke werden hervorgehoben („Eure Sorte ist bei Kaufland im Angebot: 9,99 € statt 14,99 €“).

---

## 9. Design

- Modern, ruhig, kaffeebraune Akzentfarbe (z. B. Espresso-Braun + Crema-Beige), Dark Mode.
- Mobile-first, große Touch-Flächen, Tabellenzeilen auf dem Handy als kompakte Karten.
- Tabs unten (Handy): **Liste · Vorrat · Angebote · Verlauf · Einstellungen** (Einstellungen nur für Admins).
- Zahlen tabellarisch (`font-variant-numeric: tabular-nums`), Beträge immer als `+2,50 €` / `−1,80 €`.
- Ladezustände (Skeletons), leere Zustände mit kurzem Hinweistext, Fehler als Toast.
- PWA-Icon: Kaffeetasse.

---

## 10. Umsetzung in Phasen

**Phase 1 – Grundgerüst**
- Vite + React + TS + Tailwind + shadcn/ui einrichten, PWA-Plugin
- Supabase-Projekt anbinden (`.env.local` mit `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` – **nie committen**)
- SQL-Migrationen für Tabellen, Views, RLS-Policies, Startpreise
- Login, Rollen, geschützte Admin-Aktionen

**Phase 2 – Strichliste & Geld**
- Mitarbeiterverwaltung (anlegen, deaktivieren, CSV-Import der Namensliste)
- Strichliste mit Zählstrich-SVG, Guthaben links, rote Markierung
- Schnellbuchung + Rückgängig, Einzahlung, Spende, Storno, Verlauf
- **„Kaffee ausgeben“ (10-€-Tagesrunde)** mit Banner und Gratis-Buchungen
- Kassenstand

**Phase 3 – Vorrat & Scanner**
- Produktkarten mit Füllstand, ±1-Buttons
- Barcode-Scanner (`barcode-detector`), Open-Food-Facts-Lookup, Einkauf mit Preis

**Phase 4 – Angebote & Extras**
- Angebote: erst `ManualProvider` + Fallback-Links, dann die Direkt-Adapter (EDEKA, Penny, Aldi Süd, REWE), dann optional kaufDA/Apify für Lidl, Kaufland, Netto; alles mit täglichem Cache + Merkliste
- CSV-Export (Buchungen, Guthaben) für den Monatsabschluss
- Keep-alive-Job gegen Supabase-Pausierung

**Phase 5 – Deployment**
- Vercel/Netlify, Umgebungsvariablen dort setzen
- Kurze Anleitung `ANLEITUNG.md` für Kollegen: Link öffnen → Team-Login → „Zum Home-Bildschirm hinzufügen“

---

## 11. Akzeptanzkriterien (zum Testen)

- Ein Viewer kann **keine** Buchung anlegen – auch nicht per direktem API-Aufruf (RLS-Test).
- 3× Kaffee + 1× Tee bei 0 € Guthaben → Guthaben **−1,80 €**, Zeile rot.
- Einzahlung 5 € → **+3,20 €**, Zeile nicht mehr rot.
- Preisänderung Kaffee auf 0,60 € ändert alte Buchungen **nicht**.
- Storno einer Buchung stellt das Guthaben wieder her, Buchung bleibt im Verlauf sichtbar (durchgestrichen).
- Spende erhöht den Kassenstand, aber nicht das Guthaben der Person.
- Marcel gibt heute Kaffee aus (bar) → Kassenstand +10 €, sein Guthaben unverändert; 3 Kaffees von anderen an dem Tag kosten 0 €, Striche erscheinen gold, Banner ist für alle sichtbar.
- Dasselbe „vom Guthaben“ → Marcels Guthaben −10 €.
- Eine zweite Runde am selben Tag wird abgelehnt.
- Scan einer bekannten EAN → Einkauf +2 → Bestand steigt um 2.
- Scan auf iPhone (Safari) **und** Android (Chrome) funktioniert.
- Liste ist alphabetisch, 5 Striche werden als Bündel gezeichnet, Zahl daneben klein und blass.

---

## 12. Offene Fragen (vor dem Start klären)

1. Sortierung nach **Nachname oder Vorname**? Namensformat in der Liste (z. B. „Aigner, Marcel“ oder „Marcel A.“)?
2. Zeitraum der Striche: **pro Monat** oder seit der letzten Einzahlung der Person?
3. Gibt es einen **Anfangsbestand** in der Kasse und alte Guthaben/Schulden von der Papierliste, die übernommen werden müssen?
4. Wer sind die ersten Admins (E-Mail-Adressen)?
5. Wird Tee aus Beuteln vom Vorrat abgezogen (eigene Kategorie) oder nur gezählt?
6. Angebote: Welche Märkte gibt es konkret in der Nähe (z. B. welcher EDEKA/Netto/Kaufland in Dingolfing)? Soll der kostenpflichtige kaufDA-Abruf über Apify dazu (ein paar Cent pro Tag), damit auch Lidl, Kaufland und Netto automatisch drin sind?

---

## 13. Hinweise

- **Datenschutz:** Es werden Namen und Geldbeträge von Kollegen gespeichert. So wenig Daten wie nötig (Name reicht, keine Personalnummern). Vor dem Einsatz kurz mit dem Vorarbeiter abklären, ob das so passt – in großen Firmen gibt es dafür manchmal interne Regeln.
- Keine Firmen-Logos oder Firmen-Systeme verwenden; das ist ein privates Team-Tool.
- Secrets (Supabase Service-Role-Key) nur in Edge Functions / Server-Umgebung, **nie** im Frontend.

---

## 14. Geklärte Entscheidungen (20.12.2026)

1. Namensformat **„Vorname Nachname“**, Sortierung nach **Vorname** (umschaltbar).
2. Striche zählen **seit Beginn der aktuellen Papierliste** (Einstellungen → Strichliste → „Neue Liste beginnen“, bei jeder Abrechnung; Guthaben laufen weiter). Anzeige „Kaffees seit 21.12.“. Die Papierliste läuft parallel, ein Admin hält die App aktuell. (Früher: Woche/Monat – ersetzt 21.12.2026.)
3. Es gibt Bargeld → **Anfangsbestand** in den Einstellungen. Alte Stände der Papierliste als Buchung `uebertrag` je Person (Schulden negativ, Rest positiv).
4. Erster Admin: der Ersteller (per `supabase/bootstrap_admin.sql` setzen).
5. **Tee wird nicht im Vorrat geführt**, nur gezählt. Vorratskategorien: bohnen, milch, zucker, sonstiges.
6. Märkte: **REWE, EDEKA, Kaufland, Lidl, Netto**. Standort für Angebote: **84028 Landshut**. Kein Apify (Entscheidung Phase 4).
7. **„Kaffee ausgeben“ – geänderte Regel (ersetzt Abschnitt 6):** An einem Runden-Tag werden **keine Striche** gemacht, Kaffee/Tee ist einfach frei. Schon gemachte Striche bleiben bezahlt (keine Rückerstattung). Wird trotzdem ein Strich gebucht, kostet er normal (App fragt vorher nach). Keine Gold-Striche, keine Kaffee-Zählung pro Runde.

---

## 15. Aktueller Stand (Stand 21.12.2026)

**Fertig und auf GitHub (`main`):** Phase 1 (Grundgerüst, Login, Rollen, RLS), Phase 2 (Strichliste, Schnellbuchung, Einzahlung/Spende/Korrektur/Übertrag, Storno, Verlauf, „Kaffee ausgeben“, CSV-Import, Preise) und Phase 3 (Vorrat mit Füllstand, ±1, Barcode-Scanner, Open Food Facts, Einkauf mit Preis, Storno von Lagerbuchungen, Nachkaufen-Hinweis). Nachbesserungen nach dem ersten Handy-Test: keine Tastatur beim Öffnen von Dialogen, Taschenlampen-Knopf im Scanner, Preis pro Packung (gemerkt, Gesamtbetrag berechnet, „Aus der Kasse“ oder „Privat“).

Testdaten wurden gelöscht, die echte Namensliste und der echte Anfangsbestand sind eingetragen – **ab jetzt nie wieder `truncate`!**

**Betrieb:**
- Datenbank: Supabase (Region Frankfurt). Selbst-Registrierung ist ausgeschaltet. Konten: 1 Admin (der Ersteller) + 1 gemeinsames Team-Konto (viewer).
- Hosting: **Netlify** (`kaffeekasse-jkxt.netlify.app`), baut bei jedem Push auf `main` automatisch neu. Vercel wurde nicht genutzt (Bestätigungscode kam nicht an). `netlify.toml` und `vercel.json` liegen beide im Repo.
- Umgebungsvariablen in Netlify: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SECRET_KEY` (nur für die Netlify-Funktionen), `VITE_TEAM_EMAIL` (E-Mail des Team-Kontos: dann gibt das Team auf der Anmeldeseite nur das Passwort ein; Admins tippen auf „Admin-Anmeldung“). Team-Anmeldung bleibt (Entscheidung 21.12.2026: kein offener Zugang ohne Passwort). Neu bauen lässt sich Netlify am einfachsten durch einen Push auf `main`.

**Migrationen** (in Supabase im SQL-Editor, der Reihe nach, jede nur einmal):
1. `20261220000000_init.sql` – eingespielt
2. `20261220010000_phase2.sql` – eingespielt
3. `20261220020000_grants.sql` – eingespielt (behebt „permission denied for table bookings“: neue Supabase-Projekte vergeben Tabellenrechte nicht mehr automatisch)
4. `20261220030000_round_no_tally.sql` – eingespielt (neue Runden-Regel, siehe 14.7)
5. `20261221000000_phase3_stock.sql` – eingespielt (Vorrat: Storno, Bestand ≥ 0)
6. `20261221010000_product_price.sql` – eingespielt (Preis pro Packung am Produkt merken)
7. `20261222000000_phase4_offers.sql` – eingespielt (Status der automatischen Abläufe; legt auch die Angebote-Tabelle an, die Migration 8 wieder entfernt)
8. `20261222010000_remove_offers.sql` – eingespielt (Angebote wieder entfernt)
9. `20261223000000_team_view_list_period.sql` – eingespielt (Team-Konto sieht nur die Mitarbeiter-Liste, „Neue Liste beginnen“, „Letzter Stand“)

Neue Migrationen immer als neue Datei mit späterem Zeitstempel anlegen, nie alte ändern. Tabellenrechte (`grant …`) immer ausdrücklich mitschreiben. Tests: `supabase/tests/run.sh` (Stub ist so streng wie Supabase), Browser-Test: `e2e/README.md`.

**Nächste Schritte:**
1. Phase 3 am Handy getestet (21.12.2026): Scannen, Taschenlampe, Preis pro Packung funktionieren. Offen: Safari im normalen Modus zeigte noch eine alte zwischengespeicherte Version – bis das geklärt ist, wird im privaten Tab gearbeitet.
2. Phase 4 gebaut: CSV-Export, Wachhalten donnerstags über Netlify (`netlify/functions/wachhalten.mts`), rote Hinweise bei Problemen, „Verbindung prüfen“. Eingerichtet und geprüft (21.12.2026): `SUPABASE_SECRET_KEY` ist in Netlify gesetzt (Netlify-Oberfläche: Manage → Keys and secrets), „Verbindung prüfen“ klappt.
3. **Angebote der Woche: gestrichen (Entscheidung des Nutzers).** Es gibt keinen kostenlosen, offiziell erlaubten automatischen Weg: kaufDA/Marktguru bekommen die Daten per Vertrag von den Händlern; Marktguru-Schnittstelle (Schlüssel aus der Webseite) und Apify/kaufDA (umgeht Sperren) sind Grauzone – will der Nutzer nicht. Manuelles Eintragen, Schnellsuche-Links und Newsletter hat er abgelehnt. Nicht wieder anbieten, außer er fragt danach. Spalte `products.watched` bleibt ungenutzt in der Datenbank.
4. Phase 5: `ANLEITUNG.md` für Kollegen (Link öffnen → Team-Login → „Zum Home-Bildschirm“).
5. **Idee (noch nicht gebaut): Papier-Strichliste fotografieren.** Admin fotografiert die Kaffeeliste, eine KI liest Namen und Striche, Sichere werden übernommen, bei unsicheren Personen fragt die App nach (Prüf-Ansicht vor dem Buchen). Der Nutzer schickt ein Beispielfoto der echten Liste. Braucht vermutlich eine KI-Schnittstelle mit Bilderkennung (Schlüssel nur auf dem Server, Kosten klären).
6. Oberfläche: Titel „Kaffeekasse VAM2“ (Abteilung VAM2, Schicht 2 muss nicht dastehen), erster Reiter heißt „Mitarbeiter“ statt „Liste“.
# Projekt: Digitale Kaffeekasse

> **So benutzt du die Datei:** Lege sie in einen leeren Projektordner (gerne umbenannt in `CLAUDE.md`, dann liest Claude Code sie automatisch). Starte Claude Code dort und schreib:
>
> *„Lies KAFFEEKASSE.md komplett. Stell mir zuerst die offenen Fragen aus Abschnitt 12, dann setz Phase 1 um. Arbeite Phase für Phase und zeig mir nach jeder Phase, wie ich es lokal teste."*

---

## 1. Ziel

Eine moderne **Webseite** für die Kaffeekasse unserer Abteilung: Jeder Kollege kann sie **selbst auf seinem Handy** öffnen und den aktuellen Stand sehen (läuft im Handy-Browser und am PC, auch als App-Symbol auf dem Homescreen speicherbar). Sie ersetzt die Papier-Strichliste:

- Strichliste für **Kaffee (0,50 €)** und **Tee (0,30 €)** pro Mitarbeiter
- **Guthaben** pro Person (Plus/Minus), Minus rot markiert
- **Einzahlungen** und **Spenden**
- **„Kaffee ausgeben“**: jemand zahlt pauschal **10 €** (z. B. Geburtstag), dann ist Kaffee/Tee an dem Tag für alle gratis
- **Vorrat**: Kaffeebohnen, Milch, Zucker (und Tee) – per **Barcode-Scan** mit dem Handy
- ~~**Angebote**~~ (gestrichen, siehe §15)
- **Rollen**: Admins dürfen bearbeiten, alle anderen nur ansehen

Sprache der Oberfläche: **Deutsch**. Währung: Euro, intern immer in **Cent als Integer** rechnen (keine Fließkommazahlen für Geld).

---

## 2. Technik-Stack (Entscheidung)

| Baustein | Wahl | Warum |
|---|---|---|
| Frontend | **React + TypeScript + Vite**, **Tailwind CSS**, **shadcn/ui** (Komponenten), **lucide-react** (Icons) | modern, schnell, gut mit Claude Code |
| App-Form | **PWA** (vite-plugin-pwa) | auf dem Handy-Homescreen installierbar, kein App Store |
| Backend/DB | **Supabase** (Postgres, Auth, Row Level Security, Edge Functions, pg_cron) | Login + Datenbank + Rechte in einem, Free-Tier reicht |
| Barcode | **`barcode-detector`** (npm, Polyfill auf ZXing-WASM-Basis) | nutzt die native Browser-API, wo vorhanden, sonst WASM – funktioniert auch auf iPhone/Safari |
| Produktdaten | **Open Food Facts API** (kostenlos, kein Key) | EAN → Name, Marke, Menge, Bild |
| Angebote | Austauschbarer `OfferProvider` (siehe Abschnitt 8) | es gibt keine offizielle Angebots-API |
| Hosting | **Vercel** oder **Netlify** (Free) | HTTPS automatisch – **Kamera geht im Browser nur über HTTPS** |

Wichtige Fakten zu den Bausteinen:
- Safari auf iPhone unterstützt die native `BarcodeDetector`-API nicht (nur hinter einem Entwickler-Flag). Deshalb zwingend das Polyfill-Paket `barcode-detector` verwenden; es patcht nur, wenn die native API fehlt.
- Supabase Free: 500 MB Datenbank, 50.000 aktive Nutzer/Monat, 2 Projekte. **Free-Projekte werden nach 7 Tagen ohne Aktivität pausiert** → in Werksferien/Weihnachten relevant. Lösung: täglicher Keep-alive (GitHub Action oder Vercel Cron, die eine kleine Abfrage macht).
- Open Food Facts: Endpoint `GET https://world.openfoodfacts.org/api/v2/product/{ean}?fields=product_name,brands,quantity,image_front_small_url,categories_tags`. Einen eigenen `User-Agent` setzen (z. B. `Kaffeekasse/1.0 (kontakt@…)`). `world.openfoodfacts.net` ist die Testumgebung, für echten Betrieb `.org` nehmen.

---

## 3. Rollen & Rechte

| Rolle | Darf |
|---|---|
| **admin** (Vorarbeiter + Ersteller) | alles: Striche buchen, Einzahlungen, Spenden, Mitarbeiter anlegen, Vorrat, Preise, Angebote, Storno |
| **viewer** (alle Mitarbeiter) | nur ansehen: Liste, Guthaben, Vorrat, Angebote |

Umsetzung:
- Tabelle `profiles (user_id, role)` mit `role in ('admin','viewer')`.
- **Rechte über Row Level Security in Postgres** erzwingen, nicht nur im Frontend: `select` für eingeloggte Nutzer, `insert/update/delete` nur, wenn `role = 'admin'`.
- **Lesezugang:** Ein gemeinsames Team-Konto (`viewer`) für alle Kollegen, einmal im Handy-Browser einloggen, Sitzung bleibt bestehen. So sind Namen und Guthaben **nicht öffentlich im Internet** sichtbar.
- Admins: eigene Konten (E-Mail + Passwort oder Magic Link). Erster Admin wird manuell im Supabase-Dashboard gesetzt; danach kann ein Admin weitere Admins ernennen.
- Seite mit `noindex` ausliefern (keine Suchmaschinen).

---

## 4. Datenmodell (Postgres)

```sql
-- Mitarbeiter
create table employees (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  active boolean not null default true,      -- ausgeschiedene ausblenden statt löschen
  created_at timestamptz not null default now()
);

-- Preise mit Historie (Preisänderung verändert alte Buchungen nicht)
create table prices (
  id uuid primary key default gen_random_uuid(),
  item text not null check (item in ('kaffee','tee')),
  price_cents int not null,
  valid_from timestamptz not null default now()
);
-- Startwerte: kaffee 50, tee 30

-- Alle Geldbewegungen pro Person
create table bookings (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid references employees(id),
  type text not null check (type in ('kaffee','tee','einzahlung','spende','korrektur')),
  quantity int not null default 1,
  amount_cents int not null,          -- Vorzeichen: Verbrauch negativ, Einzahlung positiv
  note text,                          -- z. B. "Geburtstag 🎂"
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reversed_at timestamptz,            -- Storno statt Löschen
  reversed_by uuid references auth.users(id)
);

-- Produkte im Vorrat
create table products (
  id uuid primary key default gen_random_uuid(),
  barcode text unique,                -- EAN, optional
  name text not null,
  brand text,
  category text not null check (category in ('bohnen','milch','zucker','tee','sonstiges')),
  package_size text,                  -- z. B. "1 kg", "1 l"
  image_url text,
  stock int not null default 0,       -- Anzahl Packungen
  min_stock int not null default 1,   -- Warnschwelle
  active boolean not null default true
);

-- Lagerbewegungen (Einkauf, Verbrauch, Korrektur)
create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id),
  delta int not null,                 -- +3 Einkauf, -1 aufgebraucht
  reason text not null check (reason in ('einkauf','verbrauch','korrektur')),
  price_cents int,                    -- bei Einkauf: bezahlter Betrag aus der Kasse
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
```

Views/Berechnungen:
- `employee_balances`: Guthaben = Summe `amount_cents` aller nicht stornierten Buchungen ohne Typ `spende`.
- **Kassenstand** = Anfangsbestand + Einzahlungen + Spenden − Einkäufe (`stock_movements.price_cents`).
- `products.stock` per Trigger aus `stock_movements` aktuell halten.
- **Audit:** Nichts hart löschen, Geld-Buchungen nur stornieren. Jede Buchung speichert, welcher Admin sie gemacht hat.

---

## 5. Hauptansicht: Strichliste

Layout pro Zeile (Handy zuerst, auch am PC gut lesbar):

```
| Guthaben | Name              | Kaffee ☕                  | Tee 🍵        |
|  +2,50 € | Aigner, Marcel    | 𝍸𝍸 ||  (12)               | | (1)        |
|  −1,80 € | Bauer, Stefan     | 𝍸 |||  (8)                 | — (0)        |   ← rötlich
```

- **Alphabetisch** sortiert (Standard: Nachname, umschaltbar auf Vorname).
- **Guthaben ganz links**, vor dem Namen. Minus → roter Hintergrund/Text; Plus und 0 → neutral/weiß.
- **Striche** als echte Zählstriche in 5er-Bündeln (4 senkrecht + 1 quer), als SVG gezeichnet. Daneben **klein und blass die Zahl** in Klammern.
- **Welche Striche werden gezeigt?** Die Striche zeigen den **aktuellen Zeitraum** (Standard: laufender Monat, in den Einstellungen änderbar), damit die Liste nicht endlos wächst. Das Guthaben läuft durchgehend weiter.
- Suchfeld oben + Filter „nur Minus“.
- Kopfzeile: Kassenstand, Anzahl Kaffees diesen Monat, Warnung falls Vorrat niedrig.

**Admin-Schnellbuchung** (das Wichtigste für den Alltag):
- In jeder Zeile Buttons **+☕** und **+🍵** (groß genug für Daumen/Arbeitshandschuhe).
- Nach jeder Buchung kurzer Toast „Kaffee für Marcel gebucht – **Rückgängig**“ (5 Sekunden).
- Tippen auf den Namen öffnet die Detailansicht: Verlauf, Einzahlung buchen, Korrektur, Storno.

Viewer sehen dieselbe Liste ohne Buttons.

---

## 6. Einzahlungen & Spenden

- **Einzahlung:** Admin wählt Person, Betrag (Schnellwahl 5 € / 10 € / 20 € / frei) → Guthaben steigt.
- **Spende** (Kategorie z. B. „Geburtstag“, „Einstand“, „Abschied“, „Sonstiges“ + Notiz): Geld kommt in die Kasse, zählt **nicht** zum persönlichen Guthaben. Wird in einer eigenen Liste „Spenden & Runden“ mit Emoji angezeigt, z. B. „🎂 Marcel hat 20 € zum Geburtstag gespendet“.
### „Kaffee ausgeben“ (Tagesrunde) – Pflichtfunktion
Wer Kaffee ausgibt (Geburtstag, Einstand usw.), zahlt **pauschal 10,00 €** und alle trinken an diesem Tag gratis.

- Admin tippt auf **„Kaffee ausgeben“** → wählt Person, Anlass (🎂 Geburtstag, 🎉 Einstand, 👋 Abschied, ☕ Sonstiges + Notiz) und Datum (Standard: heute).
- Der Betrag ist **fest 10,00 €**. Er steht in den Einstellungen und kann dort geändert werden, wird aber bei jeder Runde mitgespeichert, damit alte Runden gleich bleiben.
- Zahlungsart wählen:
  - **bar bezahlt** → Kassenstand +10 €, Guthaben der Person bleibt gleich
  - **vom Guthaben** → Guthaben der Person −10 €
- Solange die Runde läuft (bis Tagesende), werden **alle Kaffee- und Tee-Buchungen kostenlos** (0 €) gebucht und mit der Runde verknüpft. In der Strichliste erscheinen diese Striche in einer anderen Farbe (z. B. gold), damit man sie erkennt.
- Oben auf der Startseite erscheint für alle ein Banner: **„☕ Heute gibt Marcel Kaffee aus – 🎂 Geburtstag“**.
- Pro Tag maximal eine Runde (zweiten Versuch mit Hinweis abfangen).
- Eigene Übersicht „Runden“: wer wann ausgegeben hat und wie viele Kaffees/Tees an dem Tag getrunken wurden.

Datenmodell-Ergänzung:

```sql
create table rounds (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references employees(id),
  day date not null unique,                 -- eine Runde pro Tag
  occasion text not null,                   -- geburtstag | einstand | abschied | sonstiges
  note text,
  amount_cents int not null default 1000,   -- 10,00 €
  paid_cash boolean not null,               -- true = bar, false = vom Guthaben
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reversed_at timestamptz
);
alter table bookings add column round_id uuid references rounds(id);
-- bookings.type um 'runde' erweitern (Abbuchung beim Sponsor, falls paid_cash = false)
```

---

## 7. Vorrat & Barcode-Scanner

Unten auf der Startseite (und als eigener Tab): Karten für **Kaffeebohnen, Milch, Zucker, Tee** mit Füllstandsbalken (Bestand vs. Mindestbestand). Unter Mindestbestand → orange/rot + Hinweis „Nachkaufen“.

**Scan-Ablauf (nur Admin):**
1. Button **„Scannen“** → Kamera öffnet sich (Rückkamera, `facingMode: environment`).
2. EAN erkannt (kurzes Vibrieren via `navigator.vibrate`).
3. **Produkt bekannt?** → Dialog mit zwei großen Buttons:
   - **„Eingekauft“** → Anzahl (Stepper, Standard 1) + optional bezahlter Preis (wird vom Kassenstand abgezogen)
   - **„Aufgebraucht“** → −1
4. **Produkt unbekannt?** → Open-Food-Facts-Abfrage, Name/Marke/Menge/Bild vorausgefüllt, Admin wählt Kategorie, speichern, dann wie Schritt 3.
5. Nicht gefunden / kein Barcode → manuelle Eingabe.

Zusätzlich auf jeder Produktkarte **−1 / +1 Buttons**, damit man nicht immer scannen muss. (Scannen ist am schnellsten fürs Einräumen nach dem Einkauf, die Buttons fürs „Packung leer“.)

---

## 8. Angebote der Woche (GESTRICHEN – siehe §15, nur noch zur Info)

Ziel: Anzeigen, welche Kaffeebohnen, Milch, Zucker aktuell bei Edeka, Rewe, Lidl, Kaufland, Aldi, Netto, Penny usw. im Angebot sind. Standort-PLZ in den Einstellungen (Standard: **84130 Dingolfing**).

### Ausgangslage
Kein Supermarkt und kein Prospekt-Portal (kaufDA, MeinProspekt, Marktguru) bietet eine **offizielle öffentliche API**. Die Daten gibt es aber auf drei Wegen:

1. **Direkt von den Angebotsseiten der Märkte.** Einige laden ihre Wochenangebote als JSON, das jeder Browser beim Öffnen der Seite auch abruft. Bekannte Quellen (Stand Ende 2026, vor dem Bau prüfen):
   - **EDEKA:** `edeka.de/eh/service/eh/offers?limit=…&marketId=…` (JSON, Markt-ID des Edeka in der Nähe; `marketId=1` = bundesweit)
   - **PENNY:** `penny.de/.rest/offers/by-category/{woche}/{kategorie}` + Marktsuche über `/.rest/market`
   - **ALDI SÜD:** `api.aldi-sued.de/v3/product-search` (Kategorie Wochenangebote)
   - **REWE:** bundesweite Angebote als HTML unter `rewe.de/angebote/…`; die App-Schnittstelle braucht inzwischen ein App-Zertifikat → **nicht** nutzen
   - **Lidl, Kaufland, Netto:** keine einfache JSON-Quelle bekannt → über Weg 2
2. **Prospekt-Portal kaufDA über einen fertigen Scraper-Dienst** (z. B. Apify-Actor „kaufDA Scraper“): liefert alle Angebote aus den Prospekten **nach Stadt, Händler und Suchwort**, also z. B. Stadt „Dingolfing“, Händler „Lidl, Kaufland, Netto, EDEKA, REWE“, Suchwort „Kaffee“. Deckt **alle** Märkte ab, kostet aber ein paar Cent pro Abruf und braucht einen Apify-Token.
3. **Marktguru** über inoffizielle npm-Pakete (`@udondan/marktguru`, `sydev/marktguru`).

Alle drei Wege sind **inoffiziell** und können sich jederzeit ändern. Deshalb gilt: Abruf nur **serverseitig**, nur **einmal täglich**, nur wenige Suchbegriffe, Ergebnisse cachen, und wenn eine Quelle ausfällt, läuft die App normal weiter.

### Umsetzung
- Interface `OfferProvider { id; search(terms: string[], location): Promise<Offer[]> }` mit
  `Offer = { source, retailer, title, brand?, price_cents, old_price_cents?, unit_price?, valid_from, valid_to, image_url?, url? }`.
- **Ein Adapter pro Quelle**, einzeln in den Einstellungen an-/abschaltbar:
  - `EdekaProvider`, `PennyProvider`, `AldiSuedProvider`, `ReweProvider` (direkt, kostenlos)
  - `KaufdaApifyProvider` (für Lidl, Kaufland, Netto und alle anderen; Token als Secret)
  - `MarktguruProvider` (optional)
  - `ManualProvider`: Admin trägt ein Angebot selbst ein (Händler, Produkt, Preis, gültig bis), z. B. nach einem Blick in den Prospekt
- Alle Adapter laufen in einer **Supabase Edge Function**, die **pg_cron täglich um ca. 6 Uhr** startet. Ergebnisse kommen in die Tabelle `offers_cache`. Doppelte Angebote (gleicher Händler + Titel + Preis) werden zusammengefasst. Die App liest nur den Cache.
- **Suchbegriffe** in den Einstellungen pflegbar, Standard: „Kaffeebohnen“, „Kaffee ganze Bohne“, „Espresso Bohnen“, „Milch“, „H-Milch“, „Zucker“, „Tee“. Danach filtern, damit z. B. „Milchschokolade“ nicht als Milch erscheint (Ausschlussliste).
- **Händler-Filter**: Standard EDEKA, Netto, Kaufland, REWE, Lidl, Aldi Süd, Penny, Norma. Standort: Dingolfing / 84130.
- **Anzeige:** Tab „Angebote“, gruppiert nach Kategorie (Bohnen · Milch · Zucker · Tee), sortiert nach Preis bzw. Preis pro kg/l. Je Karte: Händler-Name als farbiges Text-Badge (keine Logos), Produkt, Preis, durchgestrichener alter Preis, „gültig bis Sa.“, Link zum Angebot. Oben „Zuletzt aktualisiert: heute 06:02“.
- **Fallback:** Liefert keine Quelle etwas, zeigt der Tab Links zu den Angebotsseiten der Märkte und zu kaufDA für Dingolfing.
- **Merkliste:** Produkte aus dem Vorrat können „beobachtet“ werden; Treffer mit gleichem Namen/Marke werden hervorgehoben („Eure Sorte ist bei Kaufland im Angebot: 9,99 € statt 14,99 €“).

---

## 9. Design

- Modern, ruhig, kaffeebraune Akzentfarbe (z. B. Espresso-Braun + Crema-Beige), Dark Mode.
- Mobile-first, große Touch-Flächen, Tabellenzeilen auf dem Handy als kompakte Karten.
- Tabs unten (Handy): **Liste · Vorrat · Angebote · Verlauf · Einstellungen** (Einstellungen nur für Admins).
- Zahlen tabellarisch (`font-variant-numeric: tabular-nums`), Beträge immer als `+2,50 €` / `−1,80 €`.
- Ladezustände (Skeletons), leere Zustände mit kurzem Hinweistext, Fehler als Toast.
- PWA-Icon: Kaffeetasse.

---

## 10. Umsetzung in Phasen

**Phase 1 – Grundgerüst**
- Vite + React + TS + Tailwind + shadcn/ui einrichten, PWA-Plugin
- Supabase-Projekt anbinden (`.env.local` mit `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` – **nie committen**)
- SQL-Migrationen für Tabellen, Views, RLS-Policies, Startpreise
- Login, Rollen, geschützte Admin-Aktionen

**Phase 2 – Strichliste & Geld**
- Mitarbeiterverwaltung (anlegen, deaktivieren, CSV-Import der Namensliste)
- Strichliste mit Zählstrich-SVG, Guthaben links, rote Markierung
- Schnellbuchung + Rückgängig, Einzahlung, Spende, Storno, Verlauf
- **„Kaffee ausgeben“ (10-€-Tagesrunde)** mit Banner und Gratis-Buchungen
- Kassenstand

**Phase 3 – Vorrat & Scanner**
- Produktkarten mit Füllstand, ±1-Buttons
- Barcode-Scanner (`barcode-detector`), Open-Food-Facts-Lookup, Einkauf mit Preis

**Phase 4 – Angebote & Extras**
- Angebote: erst `ManualProvider` + Fallback-Links, dann die Direkt-Adapter (EDEKA, Penny, Aldi Süd, REWE), dann optional kaufDA/Apify für Lidl, Kaufland, Netto; alles mit täglichem Cache + Merkliste
- CSV-Export (Buchungen, Guthaben) für den Monatsabschluss
- Keep-alive-Job gegen Supabase-Pausierung

**Phase 5 – Deployment**
- Vercel/Netlify, Umgebungsvariablen dort setzen
- Kurze Anleitung `ANLEITUNG.md` für Kollegen: Link öffnen → Team-Login → „Zum Home-Bildschirm hinzufügen“

---

## 11. Akzeptanzkriterien (zum Testen)

- Ein Viewer kann **keine** Buchung anlegen – auch nicht per direktem API-Aufruf (RLS-Test).
- 3× Kaffee + 1× Tee bei 0 € Guthaben → Guthaben **−1,80 €**, Zeile rot.
- Einzahlung 5 € → **+3,20 €**, Zeile nicht mehr rot.
- Preisänderung Kaffee auf 0,60 € ändert alte Buchungen **nicht**.
- Storno einer Buchung stellt das Guthaben wieder her, Buchung bleibt im Verlauf sichtbar (durchgestrichen).
- Spende erhöht den Kassenstand, aber nicht das Guthaben der Person.
- Marcel gibt heute Kaffee aus (bar) → Kassenstand +10 €, sein Guthaben unverändert; 3 Kaffees von anderen an dem Tag kosten 0 €, Striche erscheinen gold, Banner ist für alle sichtbar.
- Dasselbe „vom Guthaben“ → Marcels Guthaben −10 €.
- Eine zweite Runde am selben Tag wird abgelehnt.
- Scan einer bekannten EAN → Einkauf +2 → Bestand steigt um 2.
- Scan auf iPhone (Safari) **und** Android (Chrome) funktioniert.
- Liste ist alphabetisch, 5 Striche werden als Bündel gezeichnet, Zahl daneben klein und blass.

---

## 12. Offene Fragen (vor dem Start klären)

1. Sortierung nach **Nachname oder Vorname**? Namensformat in der Liste (z. B. „Aigner, Marcel“ oder „Marcel A.“)?
2. Zeitraum der Striche: **pro Monat** oder seit der letzten Einzahlung der Person?
3. Gibt es einen **Anfangsbestand** in der Kasse und alte Guthaben/Schulden von der Papierliste, die übernommen werden müssen?
4. Wer sind die ersten Admins (E-Mail-Adressen)?
5. Wird Tee aus Beuteln vom Vorrat abgezogen (eigene Kategorie) oder nur gezählt?
6. Angebote: Welche Märkte gibt es konkret in der Nähe (z. B. welcher EDEKA/Netto/Kaufland in Dingolfing)? Soll der kostenpflichtige kaufDA-Abruf über Apify dazu (ein paar Cent pro Tag), damit auch Lidl, Kaufland und Netto automatisch drin sind?

---

## 13. Hinweise

- **Datenschutz:** Es werden Namen und Geldbeträge von Kollegen gespeichert. So wenig Daten wie nötig (Name reicht, keine Personalnummern). Vor dem Einsatz kurz mit dem Vorarbeiter abklären, ob das so passt – in großen Firmen gibt es dafür manchmal interne Regeln.
- Keine Firmen-Logos oder Firmen-Systeme verwenden; das ist ein privates Team-Tool.
- Secrets (Supabase Service-Role-Key) nur in Edge Functions / Server-Umgebung, **nie** im Frontend.

---

## 14. Geklärte Entscheidungen (20.12.2026)

1. Namensformat **„Vorname Nachname“**, Sortierung nach **Vorname** (umschaltbar).
2. Striche zählen **seit Beginn der aktuellen Papierliste** (Einstellungen → Strichliste → „Neue Liste beginnen“, bei jeder Abrechnung; Guthaben laufen weiter). Anzeige „Kaffees seit 21.12.“. Die Papierliste läuft parallel, ein Admin hält die App aktuell. (Früher: Woche/Monat – ersetzt 21.12.2026.)
3. Es gibt Bargeld → **Anfangsbestand** in den Einstellungen. Alte Stände der Papierliste als Buchung `uebertrag` je Person (Schulden negativ, Rest positiv).
4. Erster Admin: der Ersteller (per `supabase/bootstrap_admin.sql` setzen).
5. **Tee wird nicht im Vorrat geführt**, nur gezählt. Vorratskategorien: bohnen, milch, zucker, sonstiges.
6. Märkte: **REWE, EDEKA, Kaufland, Lidl, Netto**. Standort für Angebote: **84028 Landshut**. Kein Apify (Entscheidung Phase 4).
7. **„Kaffee ausgeben“ – geänderte Regel (ersetzt Abschnitt 6):** An einem Runden-Tag werden **keine Striche** gemacht, Kaffee/Tee ist einfach frei. Schon gemachte Striche bleiben bezahlt (keine Rückerstattung). Wird trotzdem ein Strich gebucht, kostet er normal (App fragt vorher nach). Keine Gold-Striche, keine Kaffee-Zählung pro Runde.

---

## 15. Aktueller Stand (Stand 21.12.2026)

**Fertig und auf GitHub (`main`):** Phase 1 (Grundgerüst, Login, Rollen, RLS), Phase 2 (Strichliste, Schnellbuchung, Einzahlung/Spende/Korrektur/Übertrag, Storno, Verlauf, „Kaffee ausgeben“, CSV-Import, Preise) und Phase 3 (Vorrat mit Füllstand, ±1, Barcode-Scanner, Open Food Facts, Einkauf mit Preis, Storno von Lagerbuchungen, Nachkaufen-Hinweis). Nachbesserungen nach dem ersten Handy-Test: keine Tastatur beim Öffnen von Dialogen, Taschenlampen-Knopf im Scanner, Preis pro Packung (gemerkt, Gesamtbetrag berechnet, „Aus der Kasse“ oder „Privat“).

Testdaten wurden gelöscht, die echte Namensliste und der echte Anfangsbestand sind eingetragen – **ab jetzt nie wieder `truncate`!**

**Betrieb:**
- Datenbank: Supabase (Region Frankfurt). Selbst-Registrierung ist ausgeschaltet. Konten: 1 Admin (der Ersteller) + 1 gemeinsames Team-Konto (viewer).
- Hosting: **Netlify** (`kaffeekasse-jkxt.netlify.app`), baut bei jedem Push auf `main` automatisch neu. Vercel wurde nicht genutzt (Bestätigungscode kam nicht an). `netlify.toml` und `vercel.json` liegen beide im Repo.
- Umgebungsvariablen in Netlify: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SECRET_KEY` (nur für die Netlify-Funktionen), `VITE_TEAM_EMAIL` (E-Mail des Team-Kontos: dann gibt das Team auf der Anmeldeseite nur das Passwort ein; Admins tippen auf „Admin-Anmeldung“). Team-Anmeldung bleibt (Entscheidung 21.12.2026: kein offener Zugang ohne Passwort). Neu bauen lässt sich Netlify am einfachsten durch einen Push auf `main`.

**Migrationen** (in Supabase im SQL-Editor, der Reihe nach, jede nur einmal):
1. `20261220000000_init.sql` – eingespielt
2. `20261220010000_phase2.sql` – eingespielt
3. `20261220020000_grants.sql` – eingespielt (behebt „permission denied for table bookings“: neue Supabase-Projekte vergeben Tabellenrechte nicht mehr automatisch)
4. `20261220030000_round_no_tally.sql` – eingespielt (neue Runden-Regel, siehe 14.7)
5. `20261221000000_phase3_stock.sql` – eingespielt (Vorrat: Storno, Bestand ≥ 0)
6. `20261221010000_product_price.sql` – eingespielt (Preis pro Packung am Produkt merken)
7. `20261222000000_phase4_offers.sql` – eingespielt (Status der automatischen Abläufe; legt auch die Angebote-Tabelle an, die Migration 8 wieder entfernt)
8. `20261222010000_remove_offers.sql` – eingespielt (Angebote wieder entfernt)
9. `20261223000000_team_view_list_period.sql` – eingespielt (Team-Konto sieht nur die Mitarbeiter-Liste, „Neue Liste beginnen“, „Letzter Stand“)

Neue Migrationen immer als neue Datei mit späterem Zeitstempel anlegen, nie alte ändern. Tabellenrechte (`grant …`) immer ausdrücklich mitschreiben. Tests: `supabase/tests/run.sh` (Stub ist so streng wie Supabase), Browser-Test: `e2e/README.md`.

**Nächste Schritte:**
1. Phase 3 am Handy getestet (21.12.2026): Scannen, Taschenlampe, Preis pro Packung funktionieren. Offen: Safari im normalen Modus zeigte noch eine alte zwischengespeicherte Version – bis das geklärt ist, wird im privaten Tab gearbeitet.
2. Phase 4 gebaut: CSV-Export, Wachhalten donnerstags über Netlify (`netlify/functions/wachhalten.mts`), rote Hinweise bei Problemen, „Verbindung prüfen“. Eingerichtet und geprüft (21.12.2026): `SUPABASE_SECRET_KEY` ist in Netlify gesetzt (Netlify-Oberfläche: Manage → Keys and secrets), „Verbindung prüfen“ klappt.
3. **Angebote der Woche: gestrichen (Entscheidung des Nutzers).** Es gibt keinen kostenlosen, offiziell erlaubten automatischen Weg: kaufDA/Marktguru bekommen die Daten per Vertrag von den Händlern; Marktguru-Schnittstelle (Schlüssel aus der Webseite) und Apify/kaufDA (umgeht Sperren) sind Grauzone – will der Nutzer nicht. Manuelles Eintragen, Schnellsuche-Links und Newsletter hat er abgelehnt. Nicht wieder anbieten, außer er fragt danach. Spalte `products.watched` bleibt ungenutzt in der Datenbank.
4. Phase 5: `ANLEITUNG.md` für Kollegen (Link öffnen → Team-Login → „Zum Home-Bildschirm“).
5. **Idee (noch nicht gebaut): Papier-Strichliste fotografieren.** Admin fotografiert die Kaffeeliste, eine KI liest Namen und Striche, Sichere werden übernommen, bei unsicheren Personen fragt die App nach (Prüf-Ansicht vor dem Buchen). Der Nutzer schickt ein Beispielfoto der echten Liste. Braucht vermutlich eine KI-Schnittstelle mit Bilderkennung (Schlüssel nur auf dem Server, Kosten klären).
6. Oberfläche: Titel „Kaffeekasse VAM2“ (Abteilung VAM2, Schicht 2 muss nicht dastehen), erster Reiter heißt „Mitarbeiter“ statt „Liste“.
7. **Team-Konto (viewer) sieht nur die Mitarbeiter-Liste:** Namen, Guthaben, Striche, „Kaffees seit …“, „Letzter Stand“, Banner „Heute gibt … Kaffee aus“. Kein Kassenstand, kein Vorrat, kein Verlauf, keine Einstellungen, keine Detailseite, keine Knöpfe (auch in der Datenbank per RLS gesperrt).
8. **Verlauf (Vorschlag B, 21.12.2026):** zwei Reiter. „Buchungen“ zeigt alle Buchungen, „Kaffee ausgeben“ steht als goldene Zeile dazwischen (Filter „🎉 Kaffee ausgegeben“; die interne `runde`-Buchung wird dort nicht doppelt gezeigt). „🎉 Besonderes“ zeigt, wer Kaffee ausgegeben oder gespendet hat; Runden dort auch stornierbar. Der frühere Reiter „Runden“ ist weg. Vorrat zeigt oben „Letzter Stand“.

**Arbeitsweise:** Gearbeitet wird **nur mit Handy und Tablet** (kein PC). Anleitungen deshalb kurz, Schritt für Schritt, in kleinen Etappen, mit genauen Menünamen und Hinweis, dass Knöpfe leicht anders heißen können. Eingaben kommen per Spracheingabe – Tippfehler/Verhörer wohlwollend deuten. Keine E-Mail-Adressen oder Schlüssel ins Repo schreiben.
 Namen, Guthaben, Striche, „Kaffees seit …“, „Letzter Stand“, Banner „Heute gibt … Kaffee aus“. Kein Kassenstand, kein Vorrat, kein Verlauf, keine Einstellungen, keine Detailseite, keine Knöpfe (auch in der Datenbank per RLS gesperrt).

**Arbeitsweise:** Gearbeitet wird **nur mit Handy und Tablet** (kein PC). Anleitungen deshalb kurz, Schritt für Schritt, in kleinen Etappen, mit genauen Menünamen und Hinweis, dass Knöpfe leicht anders heißen können. Eingaben kommen per Spracheingabe – Tippfehler/Verhörer wohlwollend deuten. Keine E-Mail-Adressen oder Schlüssel ins Repo schreiben.
