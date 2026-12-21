// Phase 4: Angebote, Hinweise bei Problemen, CSV-Export. Aufruf: node e2e/e2e-phase4.cjs <screenshot-ordner>
const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs');
const { execSync } = require('child_process');
const OUT = process.argv[2];
const SECRET = 'e2e-test-secret-that-is-at-least-32-chars-long';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(sub) {
  const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`;
}
const ADMIN = '00000000-0000-0000-0000-00000000000a', TEAM = '00000000-0000-0000-0000-00000000000b';
let failed = 0;
const check = (ok, name) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const sql = (q) => execSync(`psql -q -d kk_e2e -c "${q}"`);

async function page(browser, sub) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true });
  const token = jwt(sub);
  await ctx.addInitScript(([t, s]) => {
    localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ access_token: t, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'x', user: { id: s, aud: 'authenticated', role: 'authenticated' } }));
  }, [token, sub]);
  return ctx.newPage();
}

(async () => {
  const browser = await chromium.launch();
  const p = await page(browser, ADMIN);

  // 1. Wachhalten noch nie gelaufen → roter Hinweis für Admins auf der Startseite
  await p.goto('http://localhost:5173/');
  await p.getByText('Wachhalten der Datenbank ist noch nicht eingerichtet.').waitFor();
  check(true, 'Admin sieht Hinweis „noch nicht eingerichtet“ auf der Startseite');

  // 2. Angebote-Seite
  await p.goto('http://localhost:5173/angebote');
  await p.getByText('H-Milch 1,5 % 1 l').waitFor();
  check(!(await p.getByText('Abgelaufen').count()), 'Abgelaufene Angebote werden nicht gezeigt');
  check(await p.getByText('Eure Sorte im Angebot').isVisible(), 'Beobachtete Sorte wird hervorgehoben');
  const fav = p.locator('section', { hasText: 'Eure Sorte im Angebot' });
  check((await fav.textContent()).includes('Teströsterei Crema 1 kg'), 'Richtiges Angebot als „Eure Sorte“');
  check(await p.getByText(/^\(ab \S+ \d\d\.\d\d\. – \S+ \d\d\.\d\d\.\)$/).first().isVisible(), 'Späterer Start: „(ab Do. … – Sa. …)“');
  check(await p.getByText(/^\(nur \S+ \d\d\.\d\d\.\)$/).isVisible(), 'Ein-Tages-Angebot: „(nur …)“');
  check(await p.getByText('11,99 €/kg').first().isVisible(), 'Grundpreis angezeigt');
  await p.screenshot({ path: `${OUT}/p4-01-angebote.png`, fullPage: true });

  // 3. Händler-Filter
  await p.getByRole('button', { name: 'Lidl', exact: true }).click();
  check(!(await p.getByText('Feinzucker 1 kg').count()) && (await p.getByText('H-Milch 1,5 % 1 l').isVisible()), 'Filter nach Markt');
  await p.getByRole('button', { name: 'Alle', exact: true }).click();

  // 4. Angebot selbst eintragen und wieder löschen
  await p.getByRole('button', { name: 'Angebot' }).click();
  check(await p.evaluate(() => document.activeElement?.tagName !== 'INPUT'), 'Dialog öffnet ohne Tastatur');
  await p.getByRole('button', { name: 'EDEKA', exact: true }).click();
  await p.getByLabel('Produkt').fill('Würfelzucker 500 g');
  await p.getByRole('button', { name: '🍬 Zucker' }).click();
  await p.getByLabel('Angebotspreis (€)').fill('0,79');
  await p.getByLabel('Normalpreis (€)').fill('1,09');
  await p.screenshot({ path: `${OUT}/p4-02-eintragen.png` });
  await p.getByRole('button', { name: 'Speichern' }).click();
  await p.getByText('Würfelzucker 500 g').waitFor();
  check(true, 'Admin trägt Angebot selbst ein');
  check(await p.getByRole('button', { name: 'Angebot löschen' }).count() === 1, 'Nur selbst eingetragene Angebote löschbar');
  p.once('dialog', (d) => d.accept());
  await p.getByRole('button', { name: 'Angebot löschen' }).click();
  await p.getByText('Würfelzucker 500 g').waitFor({ state: 'detached' });
  check(true, 'Selbst eingetragenes Angebot gelöscht');

  // 5. Prospekt-Links
  check((await p.getByRole('link', { name: /Kaufland/ }).getAttribute('href')).startsWith('https://www.kaufland.de'), 'Prospekt-Links vorhanden');

  // 6. Einstellungen: Automatik + Fehler eines Abrufs
  sql("update jobs set last_run_at = now(), last_ok_at = now() where name = 'wachhalten'; update jobs set last_run_at = now(), last_error = 'Quelle antwortet nicht (HTTP 403)' where name = 'angebote';");
  await p.goto('http://localhost:5173/einstellungen');
  await p.getByText('Angebote-Abruf fehlgeschlagen: Quelle antwortet nicht (HTTP 403)').first().waitFor();
  check(await p.getByText('Letzter Fehler: Quelle antwortet nicht (HTTP 403)').isVisible(), 'Fehler des Angebote-Abrufs wird angezeigt');
  check(!(await p.getByText('noch nicht eingerichtet').count()), 'Wachhalten ok → kein Hinweis mehr');
  await p.locator('#automatik').screenshot({ path: `${OUT}/p4-03-automatik.png` });

  // 7. CSV-Export Guthaben + Buchungen
  let [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Guthaben aller Mitarbeiter (heute)' }).click()]);
  let csv = fs.readFileSync(await dl.path(), 'utf8');
  check(csv.startsWith('\uFEFFName;Guthaben (€);Aktiv') && /\r\n.+;-?\d+,\d\d;ja/.test(csv), `CSV Guthaben (${csv.split('\r\n').length - 2} Zeilen)`);
  [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Buchungen des Monats' }).click()]);
  csv = fs.readFileSync(await dl.path(), 'utf8');
  check(csv.includes('Datum;Uhrzeit;Name;Art;Anzahl;Betrag (€);Notiz;Storniert') && csv.includes(';Kaffee;1;-0,50;'), 'CSV Buchungen mit Kaffee −0,50');
  await p.screenshot({ path: `${OUT}/p4-04-einstellungen.png`, fullPage: true });

  // 8. Viewer
  const v = await page(browser, TEAM);
  await v.goto('http://localhost:5173/angebote');
  await v.getByText('H-Milch 1,5 % 1 l').waitFor();
  check(!(await v.getByRole('button', { name: 'Angebot' }).count()) && !(await v.getByText('fehlgeschlagen').count()), 'Viewer: kein Eintragen, keine Admin-Hinweise');

  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();
