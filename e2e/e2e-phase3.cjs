// Browser-Test Phase 3 (Vorrat + Scanner) – gleiche Umgebung wie e2e.cjs.
// Aufruf: node e2e/e2e-phase3.cjs <screenshot-ordner> <barcode.y4m>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const crypto = require('crypto');
const [OUT, VIDEO] = process.argv.slice(2);
const SECRET = 'e2e-test-secret-that-is-at-least-32-chars-long';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(sub) {
  const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`;
}
const ADMIN = '00000000-0000-0000-0000-00000000000a', TEAM = '00000000-0000-0000-0000-00000000000b';
let failed = 0;
const check = (ok, name) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };

async function open(browser, sub) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'] });
  const token = jwt(sub);
  await ctx.addInitScript(([t, sub]) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify({
    access_token: t, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: sub, email: 'x@example.org', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } })), [token, sub]);
  // Open Food Facts simulieren (im Test kein Internet)
  await ctx.route('https://world.openfoodfacts.org/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({
    status: 1, product: { product_name: 'Crema ganze Bohne', brands: 'Teströsterei', quantity: '1 kg', categories_tags: ['en:beverages', 'en:coffees', 'en:coffee-beans'] } }) }));
  const p = await ctx.newPage();
  p.on('dialog', (d) => d.accept());
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  return p;
}
const cash = async (p) => {
  const box = p.locator('text=Kassenstand').locator('..');
  await box.getByText('€').waitFor();
  return (await box.innerText()).split('\n').pop().trim();
};

let P; (async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${VIDEO}`] });
  const p = await open(browser, ADMIN);
  await p.goto('http://localhost:5173/');
  await p.getByText('Kassenstand').waitFor();
  const cashBefore = await cash(p);

  P = p; await p.goto('http://localhost:5173/vorrat');
  await p.getByText('Noch keine Produkte').waitFor();
  await p.screenshot({ path: `${OUT}/p3-01-leer.png` });

  // 1. Unbekanntes Produkt scannen
  await p.getByRole('button', { name: 'Scannen' }).click();
  await p.waitForTimeout(300);
  check(await p.evaluate(() => document.activeElement?.tagName !== 'INPUT'), 'Scannen öffnet keine Tastatur (kein Feld fokussiert)');
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${OUT}/p3-02-kamera.png` });
  await p.getByText('Neues Produkt').waitFor({ timeout: 20000 });
  check(true, 'Barcode aus Kamerabild erkannt (WASM-Erkennung)');
  check((await p.getByLabel('Name').inputValue()) === 'Crema ganze Bohne', 'Name aus Open Food Facts vorausgefüllt');
  check((await p.getByLabel('Barcode (EAN)').inputValue()) === '4006067084256', 'EAN übernommen');
  check((await p.getByRole('button', { name: '☕ Kaffeebohnen' }).getAttribute('class')).includes('bg-primary'), 'Kategorie Kaffeebohnen geraten');
  await p.screenshot({ path: `${OUT}/p3-03-neu.png` });
  await p.getByRole('button', { name: 'Anlegen' }).click();

  // 2. Direkt Einkauf: 2 Packungen zu je 12,99 € aus der Kasse
  await p.getByRole('button', { name: 'mehr' }).click();
  await p.getByLabel('Preis pro Packung (€)').fill('12,99');
  check(await p.getByText('25,98 €').isVisible(), 'Gesamtpreis 2 × 12,99 € = 25,98 € berechnet');
  await p.screenshot({ path: `${OUT}/p3-04-einkauf.png` });
  await p.getByRole('button', { name: '+2 einbuchen' }).click();
  await p.getByText('2 Packungen').waitFor();
  check(true, 'Einkauf +2 → Bestand 2');
  check(await p.getByText('12,99 €/Packung').isVisible(), 'Preis pro Packung auf der Karte');

  // 3. Gleiches Produkt nochmal scannen → bekannt → Aufgebraucht
  await p.getByRole('button', { name: 'Scannen' }).click();
  await p.getByRole('button', { name: 'Aufgebraucht' }).waitFor({ timeout: 20000 });
  check(true, 'Bekannte EAN → Auswahl Eingekauft/Aufgebraucht');
  await p.getByRole('button', { name: 'Eingekauft' }).click();
  check((await p.getByLabel('Preis pro Packung (€)').inputValue()) === '12,99', 'Gemerkter Preis wird vorgeschlagen');
  await p.getByRole('button', { name: 'Schließen' }).click();
  await p.getByRole('button', { name: 'Scannen' }).click();
  await p.getByRole('button', { name: 'Aufgebraucht' }).waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: 'Aufgebraucht' }).click();
  await p.getByText('1 Packung', { exact: true }).waitFor();
  check(true, 'Aufgebraucht → Bestand 1');

  // 4. Mindestbestand 2 → Nachkaufen-Hinweis; −1 → leer
  await p.getByText('Crema ganze Bohne').first().click();
  await p.getByRole('button', { name: 'Produkt bearbeiten' }).click();
  await p.getByRole('button', { name: 'mehr' }).click(); // Mindestbestand 1 → 2
  await p.getByRole('button', { name: 'Speichern' }).click();
  await p.getByText('Nachkaufen:').waitFor();
  check(true, 'Unter Mindestbestand → „Nachkaufen“');
  await p.getByRole('button', { name: 'Crema ganze Bohne −1' }).click();
  await p.getByText('Leer – nachkaufen!').waitFor();
  check(await p.getByRole('button', { name: 'Crema ganze Bohne −1' }).isDisabled(), 'Leer → −1 gesperrt');
  await p.screenshot({ path: `${OUT}/p3-05-vorrat.png`, fullPage: true });

  // 5. Manuelles Produkt ohne Barcode
  await p.getByRole('button', { name: 'Produkt' }).click();
  await p.getByLabel('Name').fill('Vollmilch 1,5 %');
  await p.getByRole('button', { name: '🥛 Milch' }).click();
  await p.getByRole('button', { name: 'Anlegen' }).click();
  await p.getByRole('button', { name: '+1 einbuchen' }).waitFor(); // erst wenn das Einkaufs-Fenster offen ist
  await p.getByLabel('Preis pro Packung (€)').fill('1,19');
  await p.getByRole('button', { name: 'Privat' }).click();
  await p.getByRole('button', { name: '+1 einbuchen' }).click();
  await p.getByText('🥛 Milch').waitFor();
  await p.getByText('1,19 €/Packung').waitFor();
  check(true, 'Produkt ohne Barcode angelegt, privat bezahlt, Preis gemerkt');

  // 6. Kassenstand und Startseiten-Hinweis
  await p.goto('http://localhost:5173/');
  const cashAfter = await cash(p);
  check(!(await p.getByText('Nachkaufen:').count()), 'Kein Nachkaufen-Hinweis auf der Mitarbeiter-Seite');
  check(cashBefore === '90,00 €' && cashAfter === '64,02 €', `Einkauf mindert Kasse (${cashBefore} → ${cashAfter})`);
  await p.screenshot({ path: `${OUT}/p3-06-start.png` });

  // 7. Storno des Einkaufs → Kasse zurück (Bestand 0, Einkauf +2 → würde negativ → abgelehnt)
  P = p; await p.goto('http://localhost:5173/vorrat');
  await p.getByText('Letzte Lagerbuchungen').waitFor();
  const rows = p.locator('li', { hasText: 'Aufgebraucht' });
  await rows.first().getByRole('button', { name: 'Stornieren' }).click();
  await p.getByText('Storniert', { exact: true }).waitFor();
  check(await p.getByText('1 Packung', { exact: true }).first().isVisible(), 'Storno „Aufgebraucht“ → Bestand wieder 1');

  // 7b. Plus öffnet das Einkaufs-Fenster, Preis vorausgefüllt, „Aus der Kasse“ mindert den Kassenstand (auch im Vorrat sichtbar)
  const vCash = async () => (await p.locator('text=Kassenstand').locator('..').innerText()).split('\n').pop().trim();
  const before7 = await vCash();
  await p.getByRole('button', { name: 'Vollmilch 1,5 % +1' }).click();
  await p.getByRole('button', { name: '+1 einbuchen' }).waitFor();
  check((await p.getByLabel('Preis pro Packung (€)').inputValue()) === '1,19', 'Plus: Einkaufs-Fenster mit gemerktem Preis');
  await p.getByRole('button', { name: 'Aus der Kasse' }).click();
  await p.getByRole('button', { name: '+1 einbuchen' }).click();
  await p.getByText('1,19 € aus der Kasse').first().waitFor();
  await p.waitForTimeout(500);
  const after7 = await vCash();
  check(before7 === '64,02 €' && after7 === '62,83 €', `Vorrat zeigt Kassenstand, Plus mindert ihn (${before7} → ${after7})`);
  execSync(`psql -q -d kk_e2e -c "insert into stock_movements (product_id, delta, reason) select id, 1, 'einkauf' from products"`); // mehr als 5 Buchungen
  await p.reload(); await p.getByText('Letzte Lagerbuchungen').waitFor(); await p.waitForTimeout(500);
  const shown = await p.locator('section', { hasText: 'Letzte Lagerbuchungen' }).locator('li').count();
  const more = p.getByRole('button', { name: /Mehr anzeigen/ });
  if (await more.count()) { await more.click(); }
  const all = await p.locator('section', { hasText: 'Letzte Lagerbuchungen' }).locator('li').count();
  check(shown === 5 && all > 5, `Lagerbuchungen: ${shown} gezeigt, nach „Mehr anzeigen“ ${all}`);
  await p.screenshot({ path: `${OUT}/p3-08-vorrat-kasse.png`, fullPage: true });

  // 8. Viewer
  const v = await open(browser, TEAM);
  await v.goto('http://localhost:5173/vorrat');
  await v.waitForURL('http://localhost:5173/');
  await v.getByText(/^Kaffees seit /).waitFor();
  await v.waitForTimeout(500);
  check(!(await v.getByText('Crema ganze Bohne').count()) && !(await v.getByText('Nachkaufen').count()), 'Viewer: kein Vorrat, keine Vorrats-Hinweise');
  await v.screenshot({ path: `${OUT}/p3-07-viewer.png` });

  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch(async (e) => { console.log('FAIL Exception', e.message.split('\n')[0]); if (P) await P.screenshot({ path: `${OUT}/p3-fehler.png` }).catch(() => {}); process.exit(1); });
