# Einrichtung nur mit Handy oder Tablet

Alles läuft im Browser, ein PC ist nicht nötig. **Tipp:** Am Tablet geht es bequemer.
Wenn eine Seite gequetscht aussieht, im Browser-Menü „Desktop-Website anfordern“ wählen.

Dauer: etwa 20–30 Minuten. Die Bezeichnungen der Knöpfe können sich bei Supabase und Vercel leicht ändern.

---

## Teil A – Datenbank (Supabase)

**A1. Konto und Projekt anlegen**
1. <https://supabase.com> öffnen → **Start your project** → mit GitHub anmelden.
2. **New project**:
   - Name: `kaffeekasse`
   - Database Password: auf **Generate** tippen und das Passwort im Passwort-Manager speichern
   - Region: **Central EU (Frankfurt)**
3. **Create new project** → 1–2 Minuten warten.

**A2. Datenbank-Tabellen anlegen** (dreimal dasselbe, für alle Dateien im Ordner – der Reihe nach)
1. In einem zweiten Tab das Repo öffnen:
   `github.com/Enero009/kaffeekasse` → Ordner `supabase` → `migrations` → **erste Datei** `20261220000000_init.sql`.
2. Oben rechts beim Dateiinhalt auf das **Kopieren-Symbol** (zwei Rechtecke, „Copy raw file“) tippen.
3. Zurück zu Supabase → links **SQL Editor** → **New query** → ins Textfeld tippen → **Einfügen** → **Run**.
   Erwartet: „Success. No rows returned“.
4. Dasselbe mit der **zweiten Datei** `20261220010000_phase2.sql`
   und der **dritten Datei** `20261220020000_grants.sql`.

**A3. Fremde Anmeldungen sperren** (wichtig!)
Links **Authentication** → **Sign In / Providers** → **Allow new users to sign up** ausschalten → **Save**.

**A4. Zwei Konten anlegen**
**Authentication → Users → Add user → Create new user**, jeweils mit **Auto Confirm User** angehakt:
- dein Admin-Konto: deine E-Mail-Adresse + eigenes Passwort
- das Team-Konto für alle Kollegen, z. B. `kaffee.team@…` (eine echte Adresse ist nicht nötig, sie muss nur wie eine E-Mail aussehen) + ein einfaches gemeinsames Passwort

**A5. Dich zum Admin machen**
**SQL Editor → New query**, einfügen und **Run**:
```sql
update public.profiles set role = 'admin' where email = 'DEINE-EMAIL';   -- deine Adresse einsetzen
select email, role from public.profiles;
```
Erwartet: dein Konto mit `admin`, das Team-Konto mit `viewer`.

**A6. Zugangsdaten für Teil B notieren**
Links unten **Project Settings** (Zahnrad) → **API** (oder **Data API / API Keys**). Zwei Werte kopieren:
- **Project URL** – sieht aus wie `https://abcdefgh.supabase.co`
- **anon public** Key (beginnt mit `eyJ…`) oder **Publishable key** (beginnt mit `sb_publishable_…`)

**Nicht** den `service_role`- oder `secret`-Key nehmen – der gehört nie in die App.

---

## Teil B – Webseite (Vercel)

**B1. Konto**
<https://vercel.com> → **Sign Up** → **Hobby** (kostenlos) → **Continue with GitHub**.

**B2. Projekt importieren**
1. **Add New… → Project**.
2. Bei `kaffeekasse` auf **Import** tippen.
   (Fehlt es in der Liste: **Adjust GitHub App Permissions** → Repo `kaffeekasse` freigeben.)
3. Framework Preset: **Vite** (wird automatisch erkannt, sonst auswählen).
4. **Environment Variables** aufklappen und zwei Einträge anlegen:

   | Key | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | die Project URL aus A6 |
   | `VITE_SUPABASE_ANON_KEY` | der anon/publishable Key aus A6 |

5. **Deploy** → 1–2 Minuten warten → du bekommst eine Adresse wie `kaffeekasse-xyz.vercel.app`.

**B3. Adresse bei Supabase eintragen** (damit der Anmelde-Link per E-Mail funktioniert)
Supabase → **Authentication → URL Configuration** → **Site URL** = deine Vercel-Adresse → **Save**.

---

## Teil C – Ausprobieren

1. Vercel-Adresse am Handy öffnen → mit dem **Admin-Konto** anmelden. Oben steht „Admin“.
2. **Einstellungen** (unten rechts) → **Anfangsbestand** = das Bargeld in der Kasse → Speichern.
3. **Namensliste importieren**: ins Feld schreiben, eine Person pro Zeile, z. B.
   ```
   Marcel;Aigner;-3,50
   Stefan;Bauer;2,00
   Anna;Zeller
   ```
   Der dritte Wert ist der alte Stand von der Papierliste (Minus = Schulden). → importieren.
4. **Liste**: bei Anna 3× **+☕** und 1× **+🍵** → −1,80 €, Zeile rot, Striche erscheinen.
5. Im kurzen Hinweis oben **Rückgängig** tippen → der letzte Strich verschwindet.
6. Auf **Anna Zeller** tippen → **Einzahlung** → **5 €** → **Buchen** → +3,50 €, nicht mehr rot (der Tee wurde ja rückgängig gemacht).
7. Zurück → **Kaffee ausgeben** → Marcel, 🎂 Geburtstag, **Bar bezahlt** → Runde starten.
   Oben erscheint das Banner, der Kassenstand steigt um 10 €. An diesem Tag werden keine Striche gemacht –
   tippt man trotzdem auf +☕, fragt die App nach und berechnet den Strich normal.
8. **Verlauf** → Runden → Runde stornieren, falls das nur ein Test war.
9. Abmelden (Pfeil oben rechts) → mit dem **Team-Konto** anmelden → gleiche Liste, aber keine Knöpfe.

**Aufs Handy legen:**
- iPhone (Safari): Teilen-Symbol → **Zum Home-Bildschirm**
- Android (Chrome): Menü ⋮ → **App installieren** bzw. **Zum Startbildschirm hinzufügen**

**Testdaten wieder loswerden:** Buchungen im Verlauf stornieren, Test-Personen unter Einstellungen → Mitarbeiter deaktivieren.
Oder für einen ganz frischen Start: in Supabase **SQL Editor** →
```sql
truncate bookings, rounds, stock_movements, products, employees cascade;
```
(Löscht alle Buchungen und Mitarbeiter endgültig – nur vor dem echten Start benutzen.)

---

## Wenn etwas nicht klappt

- **„Supabase ist noch nicht verbunden“** → in Vercel die beiden Environment Variables prüfen, dann **Deployments → ⋯ → Redeploy**.
- **Anmeldung schlägt fehl** → bei Supabase unter Authentication → Users prüfen, ob das Konto „Confirmed“ ist.
- **Als Admin angemeldet, aber oben steht „Nur ansehen“** → Schritt A5 wiederholen, dann ab- und wieder anmelden.
- Sonst: Screenshot der Fehlermeldung an Claude schicken.

Jede Änderung, die Claude ins GitHub-Repo pusht, baut Vercel automatisch neu – die App aktualisiert sich von selbst.
