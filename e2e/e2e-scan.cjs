// Browser-Test Listen-Scanner (gleiche Umgebung wie e2e.cjs).
// Aufruf: node e2e/e2e-scan.cjs <screenshot-ordner> <video.y4m> <foto.jpg> <auto|manual>
// Video aus einem Foto eines Blatts: ffmpeg -loop 1 -i blatt.png -t 4 -r 10 -pix_fmt yuv420p blatt.y4m (Foto ca. 960x1280).
// auto: Blatt wird automatisch erkannt und ausgelöst; manual: von Hand auslösen → Ecken-Editor.
const { chromium } = require('playwright');
const crypto = require('crypto');
const [OUT, VIDEO, PHOTO, MODE] = process.argv.slice(2);
const SECRET = 'e2e-test-secret-that-is-at-least-32-chars-long';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(sub) { const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${h}.${p}.${crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`; }
const ADMIN = '00000000-0000-0000-0000-00000000000a';
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${VIDEO}`] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'] });
  const token = jwt(ADMIN);
  await ctx.addInitScript(([t, sub]) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ access_token: t, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: sub, email: 'x@example.org', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } })), [token, ADMIN]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await p.goto('http://localhost:5173/einstellungen');
  await p.getByRole('link', { name: 'Papierliste fotografieren' }).click();
  await p.getByTestId('scan-hint').waitFor();
  const hints = new Set(); const log = []; const t0 = Date.now(); let shot = false;
  while (Date.now() - t0 < (MODE === 'manual' ? 4000 : 15000)) {
    const st = await p.evaluate(() => ({ res: !!document.querySelector('[data-testid=scan-result]'), h: document.querySelector('[data-testid=scan-hint]')?.textContent, pts: document.querySelector('svg polygon')?.getAttribute('points') }));
    if (st.res) break;
    if (st.h) hints.add(st.h);
    if (!shot && st.h && st.h.startsWith('Gut')) { await p.screenshot({ path: OUT + '/scan-live.png' }); shot = true; }
    if (log.length < 12) log.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + st.h + ' ' + (st.pts || '-').split(' ').map((q) => q.split(',').map((n) => Math.round(+n)).join(',')).join(' '));
    await p.waitForTimeout(100);
  }
  console.log(log.slice(0, 4).join('\n')); console.log('Hinweise:', [...hints].join(' | '), '| Zeit ms', Date.now() - t0);
  if (MODE === 'manual') {
    await p.getByRole('button', { name: 'Foto aufnehmen' }).click();
    await p.getByTestId('corner-editor').waitFor(); await p.waitForTimeout(800);
    await p.screenshot({ path: OUT + '/scan-manual-edit.png' }); console.log('Von Hand ausgelöst → Ecken-Editor');
    await p.getByRole('button', { name: 'Übernehmen' }).click();
  }
  await p.getByTestId('scan-result').waitFor({ timeout: 5000 });
  console.log('Ergebnisbild', await p.getByTestId('scan-result').evaluate((i) => [i.naturalWidth, i.naturalHeight]));
  await p.screenshot({ path: OUT + '/scan-result-' + MODE + '.png', fullPage: true });
  await p.getByRole('button', { name: 'Neu aufnehmen' }).click();
  await p.getByTestId('scan-hint').waitFor(); console.log('Neu aufnehmen ok');
  // Hochladen
  await p.getByTestId('scan-upload').setInputFiles(PHOTO);
  await p.getByTestId('corner-editor').waitFor({ timeout: 10000 }); await p.waitForTimeout(500);
  await p.getByRole('button', { name: 'Übernehmen' }).click();
  await p.getByTestId('scan-result').waitFor({ timeout: 10000 });
  console.log('Upload-Ergebnis', await p.getByTestId('scan-result').evaluate((i) => [i.naturalWidth, i.naturalHeight]));
  await browser.close();
})().catch((e) => { console.log('FEHLER', e.message); process.exit(1); });
