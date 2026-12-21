// Phase 4: Hinweise bei Problemen (Wachhalten), CSV-Export. Aufruf: node e2e/e2e-phase4.cjs <screenshot-ordner>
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

  check(!(await p.getByRole('link', { name: 'Angebote' }).count()), 'Kein Angebote-Tab mehr');

  // 2. Einstellungen: Fehler beim Wachhalten wird angezeigt, Erfolg lässt den Hinweis verschwinden
  sql("update jobs set last_run_at = now(), last_error = 'Netzwerkfehler (Test)'");
  await p.goto('http://localhost:5173/einstellungen');
  await p.getByText('Wachhalten der Datenbank fehlgeschlagen: Netzwerkfehler (Test)').first().waitFor();
  check(await p.getByText('Letzter Fehler: Netzwerkfehler (Test)').isVisible(), 'Fehler beim Wachhalten wird angezeigt');
  await p.locator('#automatik').screenshot({ path: `${OUT}/p4-03-automatik.png` });
  sql("update jobs set last_run_at = now(), last_ok_at = now(), last_error = null");
  await p.goto('http://localhost:5173/');
  await p.getByText('Kassenstand').waitFor();
  await p.waitForTimeout(500);
  check(!(await p.getByText('Wachhalten der Datenbank').count()), 'Wachhalten ok → kein Hinweis mehr');
  await p.goto('http://localhost:5173/einstellungen');

  // 3. CSV-Export Guthaben + Buchungen
  let [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Guthaben aller Mitarbeiter (heute)' }).click()]);
  let csv = fs.readFileSync(await dl.path(), 'utf8');
  check(csv.startsWith('\uFEFFName;Guthaben (€);Aktiv') && /\r\n.+;-?\d+,\d\d;ja/.test(csv), `CSV Guthaben (${csv.split('\r\n').length - 2} Zeilen)`);
  [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Buchungen des Monats' }).click()]);
  csv = fs.readFileSync(await dl.path(), 'utf8');
  check(csv.includes('Datum;Uhrzeit;Name;Art;Anzahl;Betrag (€);Notiz;Storniert') && csv.includes(';Kaffee;1;-0,50;'), 'CSV Buchungen mit Kaffee −0,50');
  await p.screenshot({ path: `${OUT}/p4-04-einstellungen.png`, fullPage: true });

  // 3a. Mehrfach-Rückgängig: 3× Kaffee schnell hintereinander → „Alle rückgängig“
  await p.goto('http://localhost:5173/');
  await p.getByText('Josef Wimmer').waitFor();
  const jRow = () => p.locator('li', { hasText: 'Josef Wimmer' }).first();
  await p.waitForTimeout(500);
  const jBefore = (await jRow().innerText()).split('\n')[0].trim();
  for (let i = 0; i < 3; i++) { await p.getByRole('button', { name: 'Kaffee für Josef' }).click(); await p.waitForTimeout(400); }
  await p.getByText('3× ☕ Kaffee für Josef gebucht').waitFor();
  check(true, 'Gesammelte Meldung „3× Kaffee für Josef gebucht“');
  await p.screenshot({ path: `${OUT}/p4-07-sammel.png` });
  await p.getByRole('button', { name: 'Alle rückgängig' }).click();
  await p.getByText('3 Buchungen storniert').waitFor();
  await p.waitForTimeout(800);
  const jAfter = (await jRow().innerText()).split('\n')[0].trim();
  check(jBefore === jAfter, `„Alle rückgängig“ stellt Guthaben wieder her (${jBefore} → ${jAfter})`);

  // 3a2. Mitarbeiter-Seite: mehrere Buchungen auf einmal stornieren
  for (let i = 0; i < 2; i++) { await p.getByRole('button', { name: 'Kaffee für Josef' }).click(); await p.waitForTimeout(400); }
  await p.getByRole('link', { name: 'Josef Wimmer' }).click();
  await p.getByRole('button', { name: 'Mehrere stornieren' }).click();
  const open2 = p.locator('li').filter({ hasNotText: 'storniert' }).filter({ hasText: 'Kaffee' });
  await open2.nth(0).click(); await open2.nth(1).click();
  await p.getByText('2 ausgewählt').waitFor();
  await p.screenshot({ path: `${OUT}/p4-08-mehrere.png` });
  p.once('dialog', (d) => d.accept());
  await p.getByRole('button', { name: 'Stornieren', exact: true }).click();
  await p.getByText('2 Buchungen storniert').waitFor();
  await p.waitForTimeout(500);
  check((await p.locator('.text-3xl').innerText()).trim() === jBefore, `Mehrere stornieren: Guthaben wieder ${jBefore}`);

  // 3b. Neue Liste beginnen → Striche auf 0, Guthaben bleiben
  sql("update bookings set created_at = created_at - interval '7 days' where reversed_at is null"); // Testdaten vor heute legen
  await p.goto('http://localhost:5173/');
  await p.getByText(/^Kaffees seit /).waitFor();
  await p.waitForTimeout(500);
  const before = await p.getByText(/^Kaffees seit /).locator('..').innerText();
  await p.goto('http://localhost:5173/einstellungen');
  p.once('dialog', (d) => d.accept());
  await p.getByRole('button', { name: 'Neue Liste beginnen' }).click();
  await p.getByText('Neue Liste begonnen').waitFor();
  await p.locator('text=Strichliste').locator('xpath=ancestor::*[@data-slot="card"][1]').screenshot({ path: `${OUT}/p4-05-strichliste.png` }).catch(() => {});
  await p.goto('http://localhost:5173/');
  await p.getByText(/^Kaffees seit /).waitFor();
  await p.waitForTimeout(500);
  const after = await p.getByText(/^Kaffees seit /).locator('..').innerText();
  const n = (t) => Number(t.match(/(\d+)\s*$/)?.[1]);
  check(n(before) > 0 && n(after) === 0, `Neue Liste: Kaffees ${n(before)} → ${n(after)}`);
  await p.screenshot({ path: `${OUT}/p4-06-neue-liste.png` });

  // 4. Viewer sieht keine Admin-Hinweise
  sql("update jobs set last_run_at = null, last_ok_at = null, last_error = null");
  const v = await page(browser, TEAM);
  await v.goto('http://localhost:5173/');
  await v.getByText(/^Kaffees seit /).waitFor();
  await v.waitForTimeout(500);
  check(!(await v.getByText('Wachhalten der Datenbank').count()), 'Viewer: keine Admin-Hinweise');

  await browser.close();
  console.log(failed ? `${failed} FEHLER` : 'ALLES OK');
  process.exit(failed ? 1 : 0);
})();
