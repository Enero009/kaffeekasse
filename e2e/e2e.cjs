const { chromium } = require('playwright');
const crypto = require('crypto');
const OUT = process.argv[2];
let dialogs = 0;
const SECRET = 'e2e-test-secret-that-is-at-least-32-chars-long';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(sub) {
  const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`;
}
const ADMIN = '00000000-0000-0000-0000-00000000000a', TEAM = '00000000-0000-0000-0000-00000000000b';
const check = (ok, name) => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);

async function page(browser, sub, email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const token = jwt(sub);
  await ctx.addInitScript(([t, sub, email]) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify({
    access_token: t, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: sub, email, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } })), [token, sub, email]);
  const p = await ctx.newPage();
  p.on('dialog', (d) => { dialogs++; d.accept(); });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  if (process.env.DBG) p.on('response', (r) => r.url().includes('54321') && console.log('  ', r.status(), r.url().slice(0, 140)));
  return { p, token };
}
const row = (p, name) => p.locator('li', { hasText: name }).first();
const balanceOf = async (p, name) => (await row(p, name).locator('span').first().innerText()).trim();

(async () => {
  const browser = await chromium.launch();
  const { p } = await page(browser, ADMIN, 'admin@example.org');
  await p.goto('http://localhost:5173/');
  await p.getByText('Anna Zeller').waitFor();
  await p.screenshot({ path: `${OUT}/01-liste-admin.png` });

  // Schnellbuchung + Rückgängig
  const before = await balanceOf(p, 'Anna Zeller');
  await p.getByRole('button', { name: 'Kaffee für Anna' }).click();
  await p.getByText('☕ Kaffee für Anna gebucht').waitFor();
  await p.waitForTimeout(500);
  check((await balanceOf(p, 'Anna Zeller')) === '−0,80 €', `Kaffee bucht 0,50 € (vorher ${before}, jetzt ${await balanceOf(p, 'Anna Zeller')})`);
  await p.getByRole('button', { name: 'Rückgängig' }).click();
  await p.getByText('Buchung storniert').waitFor();
  await p.waitForTimeout(500);
  check((await balanceOf(p, 'Anna Zeller')) === before, 'Rückgängig stellt Guthaben wieder her');

  // Kaffee ausgeben (bar)
  const cashBefore = await p.locator('text=Kassenstand').locator('..').innerText();
  await p.getByRole('button', { name: 'Kaffee ausgeben' }).click();
  await p.getByLabel('Wer gibt aus?').selectOption({ label: 'Marcel Aigner' });
  await p.getByRole('button', { name: '🎂 Geburtstag' }).click();
  await p.screenshot({ path: `${OUT}/02-runde-dialog.png` });
  await p.getByRole('button', { name: 'Runde starten' }).click();
  await p.getByText('Heute gibt Marcel Aigner Kaffee aus').waitFor();
  await p.waitForTimeout(500);
  const cashAfter = await p.locator('text=Kassenstand').locator('..').innerText();
  console.log('  Kasse:', cashBefore.replace(/\n/g, ' '), '→', cashAfter.replace(/\n/g, ' '));
  const stefanBefore = await balanceOf(p, 'Stefan Bauer');
  for (let i = 0; i < 3; i++) {
    await p.getByRole('button', { name: 'Kaffee für Stefan' }).click();
    await p.waitForTimeout(300);
  }
  await p.waitForTimeout(600);
  // Runden-Tag: Rückfrage wird bestätigt (dialog-Handler), Strich kostet normal
  check((await balanceOf(p, 'Stefan Bauer')) === '−3,30 €', `Striche trotz Runde normal berechnet (${stefanBefore} → ${await balanceOf(p, 'Stefan Bauer')})`);
  check(dialogs === 3, `Rückfrage bei jedem Strich am Runden-Tag (${dialogs}×)`);
  await p.screenshot({ path: `${OUT}/03-liste-runde.png` });

  // Zweite Runde: Button weg (Banner da)
  check(!(await p.getByRole('button', { name: 'Kaffee ausgeben' }).isVisible()), 'kein zweiter „Kaffee ausgeben“-Button am Rundentag');

  // Detailseite + Einzahlung
  await p.getByRole('link', { name: 'Josef Wimmer' }).click();
  await p.getByRole('button', { name: 'Einzahlung' }).click();
  await p.getByRole('button', { name: '5 €' }).click();
  await p.getByRole('button', { name: 'Buchen' }).click();
  await p.getByText('Einzahlung für Josef').waitFor();
  await p.waitForTimeout(500);
  check((await p.locator('.text-3xl').innerText()).trim() === '+2,70 €', 'Übertrag −2,30 + Einzahlung 5 € = +2,70 €');
  await p.screenshot({ path: `${OUT}/04-detail.png`, fullPage: true });

  // Verlauf
  await p.goto('http://localhost:5173/verlauf');
  await p.getByText(/^12× Kaffee · /).first().waitFor();
  check(await p.locator('li', { hasText: 'Lukas Huber' }).getByText(/^12× Kaffee · /).isVisible(), 'Verlauf: 12 gleiche Kaffees als eine Zeile');
  await p.getByText(/^12× Kaffee · /).click();
  check((await p.locator('ul ul li').count()) === 12, 'Verlauf: Aufklappen zeigt die 12 einzelnen');
  await p.getByText(/^12× Kaffee · /).click();
  check(await p.getByText('Marcel Aigner gibt Kaffee aus').isVisible(), 'Verlauf: Runde steht bei den Buchungen');
  check(!(await p.getByText('Kaffee ausgegeben · ').count()), 'Verlauf: keine doppelte Runden-Buchung');
  await p.screenshot({ path: `${OUT}/05-verlauf.png` });
  await p.getByRole('button', { name: '🎉 Besonderes' }).click();
  await p.getByText('Marcel hat Kaffee ausgegeben').waitFor();
  await p.screenshot({ path: `${OUT}/06-spenden.png` });

  // Einstellungen: CSV-Vorschau
  await p.goto('http://localhost:5173/einstellungen');
  await p.locator('textarea').fill('Vorname;Nachname;Stand\nMaria;Gruber;-4,50\nTobias;Huber;1,20\nKevin Maier\nX;Y;abc');
  await p.getByRole('button', { name: /3 Personen importieren/ }).click();
  await p.getByText('3 Mitarbeiter importiert').waitFor();
  check(true, 'CSV-Import: 3 importiert, fehlerhafte Zeile ignoriert');
  await p.goto('http://localhost:5173/');
  await p.getByText('Maria Gruber').waitFor();
  check((await balanceOf(p, 'Maria Gruber')) === '−4,50 €', 'Importierter Übertrag −4,50 €');

  // Viewer
  const v = await page(browser, TEAM, 'team@example.org');
  await v.p.goto('http://localhost:5173/');
  await v.p.getByText('Anna Zeller').waitFor();
  await v.p.waitForTimeout(500);
  check(!(await v.p.getByRole('button', { name: /Kaffee für/ }).count()), 'Viewer sieht keine Buchungs-Buttons');
  check(await v.p.getByText('Heute gibt Marcel Aigner Kaffee aus').isVisible(), 'Banner auch für Viewer');
  check(!(await v.p.getByText('Kassenstand').count()), 'Viewer sieht keinen Kassenstand');
  check(!(await v.p.getByRole('link', { name: 'Verlauf' }).count()) && !(await v.p.getByRole('link', { name: 'Vorrat' }).count()), 'Viewer: keine Reiter Verlauf/Vorrat');
  check(await v.p.getByText(/^Kaffees seit /).isVisible(), 'Viewer: „Kaffees seit …“');
  check(await v.p.getByText(/Letzter Stand:/).isVisible(), 'Viewer: „Letzter Stand“');
  check(!(await v.p.getByRole('link', { name: 'Anna Zeller' }).count()), 'Viewer: Namen nicht anklickbar');
  await v.p.screenshot({ path: `${OUT}/07-liste-viewer.png` });
  await v.p.goto('http://localhost:5173/verlauf');
  await v.p.waitForURL('http://localhost:5173/');
  check(true, 'Viewer: /verlauf leitet zur Liste um');
  const r = await fetch('http://localhost:54321/rest/v1/rpc/book_drink', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${v.token}`, apikey: 'anon' },
    body: JSON.stringify({ p_employee_id: '00000000-0000-0000-0000-000000000000', p_item: 'kaffee' }),
  });
  check(r.status === 403, `Viewer: direkter API-Aufruf book_drink abgelehnt (HTTP ${r.status})`);
  await browser.close();
})().catch(async (e) => { console.log('FAIL Exception', e.message.split('\n')[0]); process.exit(1); });
