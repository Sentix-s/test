// End-to-end test of the real Flutter client (browser build) against the real host engine.
// The page is opened through a LAN address (not localhost), like Safari on an iPhone would,
// so it runs in a NON-secure context: nothing may depend on Web Crypto.
//   node Tests/e2e/run-flutter-e2e.mjs        (needs MobileClient/build/web and the E2EHost Release build)
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const webRoot = process.env.E2E_WEBROOT ?? path.join(root, 'WindowsHost/RemoteDesk.Host.Windows/webclient');
const port = 47820;
const lanIp = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address;
const shots = path.join(here, 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

if (!process.env.E2E_SKIP_BUILD) execSync('dotnet build Tests/RemoteDesk.E2EHost -c Release -v q -nologo', { cwd: root, stdio: 'inherit' });
if (!fs.existsSync(path.join(webRoot, 'index.html'))) throw new Error('Build the web client first: (cd MobileClient && flutter build web --no-web-resources-cdn)');
if (!lanIp) throw new Error('No non-loopback IPv4 address');

// ---- host
const events = [];
const waiters = [];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-flutter-e2e-'));
const host = spawn('dotnet', [path.join(root, 'Tests/RemoteDesk.E2EHost/bin/Release/net10.0/RemoteDesk.E2EHost.dll'),
  '--port', String(port), '--data', data, '--approve', 'yes', '--webclient', webRoot], { cwd: root });
let buf = '';
const onData = (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trimEnd();
    buf = buf.slice(i + 1);
    if (process.env.E2E_VERBOSE) console.log('[host]', line);
    if (!line.startsWith('@@')) continue;
    const e = JSON.parse(line.slice(2));
    events.push(e);
    for (const w of [...waiters]) if (w.pred(e)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(e); }
  }
};
host.stdout.on('data', onData);
host.stderr.on('data', onData);
const waitFor = (pred, ms = 20000, what = 'event') => {
  const found = events.find(pred);
  if (found) return Promise.resolve(found);
  return new Promise((resolve, reject) => {
    waiters.push({ pred, resolve });
    setTimeout(() => reject(new Error('timeout waiting for ' + what)), ms);
  });
};
const inputsSince = (n) => events.slice(n).filter((e) => e.evt === 'input');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let browser;
try {
  const ready = await waitFor((e) => e.evt === 'ready', 30000, 'host ready');
  check('host started', true, `ID ${ready.hostId}`);

  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--proxy-server=direct://', '--proxy-bypass-list=*'] }) // this container forces a proxy; a phone on Wi-Fi has none;
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'] });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => { if (process.env.E2E_VERBOSE) console.log('[page]', m.text()); });

  const url = `http://${lanIp}:${port}/${process.env.E2E_DEBUG ? '?debug=input' : ''}`;
  const resp = await page.goto(url);
  check('host serves the web client', resp.status() === 200, url);
  check('page is NOT a secure context (like Safari over Wi-Fi)', (await page.evaluate(() => window.isSecureContext)) === false);

  // Flutter renders to a canvas; turn on its accessibility tree to find buttons by label.
  await page.waitForSelector('flt-semantics-placeholder, flt-glass-pane', { state: 'attached', timeout: 30000 });
  await page.evaluate(() => document.querySelector('flt-semantics-placeholder')?.click());
  const connect = page.getByRole('button', { name: 'Connect' }).first();
  await connect.waitFor({ timeout: 20000 });
  await page.screenshot({ path: path.join(shots, '1-home.png') });
  const formatted = ready.hostId.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
  check('home screen lists the PC automatically (from /info)', (await page.locator('flt-semantics').filter({ hasText: formatted }).count()) > 0 || (await page.content()).includes(formatted), formatted);

  await connect.click();
  const active = await waitFor((e) => e.evt === 'session' && e.state === 'Active', 30000, 'session active');
  check('pairing + authentication over WebRTC', true, `client "${active.client}" via ${active.via}`);

  // video: wait for the <video> element Flutter's RTCVideoView creates to have frames
  const vid = await page.waitForFunction(() => {
    const v = [...document.querySelectorAll('video')].find((x) => x.videoWidth > 0);
    return v ? { w: v.videoWidth, h: v.videoHeight, t: v.currentTime } : null;
  }, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
  check('desktop video is playing', !!vid && vid.w > 0, vid ? `${vid.w}x${vid.h}` : 'no frames');
  await sleep(1500);
  await page.screenshot({ path: path.join(shots, '2-session.png') });

  const vp = page.viewportSize();
  const cx = vp.width / 2, cy = vp.height * 0.4;

  // Trackpad mode (default): tap = left click (after the double-tap window)
  let n = events.length;
  await page.touchscreen.tap(cx, cy);
  await sleep(700);
  let ins = inputsSince(n);
  check('trackpad tap -> left click', ins.some((e) => e.kind === 'button' && e.button === 'Left' && e.down) && ins.some((e) => e.kind === 'button' && e.button === 'Left' && !e.down),
    JSON.stringify(ins.map((e) => e.kind + (e.button ?? ''))));

  // Trackpad: one-finger drag -> relative motion (CDP touch events)
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  n = events.length;
  await touch('touchStart', [[cx, cy]]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [[cx + i * 8, cy + i * 3]]); await sleep(16); }
  await touch('touchEnd', []);
  await sleep(500);
  ins = inputsSince(n);
  const rel = ins.filter((e) => e.kind === 'rel');
  check('trackpad drag -> relative pointer motion', rel.length > 0 && rel.reduce((s, e) => s + e.dx, 0) > 0, `${rel.length} moves, dx=${rel.reduce((s, e) => s + e.dx, 0)}`);

  // two-finger tap -> right click
  n = events.length;
  await touch('touchStart', [[cx - 40, cy], [cx + 40, cy]]);
  await sleep(60);
  await touch('touchEnd', []);
  await sleep(400);
  ins = inputsSince(n);
  check('two-finger tap -> right click', ins.some((e) => e.kind === 'button' && e.button === 'Right'), JSON.stringify(ins.map((e) => e.kind + (e.button ?? ''))));

  // two-finger vertical drag -> wheel
  await page.evaluate(() => { window.__ev = {}; for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchmove']) addEventListener(t, () => { window.__ev[t] = (window.__ev[t] || 0) + 1; }, true); });
  n = events.length;
  await touch('touchStart', [[cx - 40, cy], [cx + 40, cy]]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [[cx - 40, cy + i * 10], [cx + 40, cy + i * 10]]); await sleep(16); }
  await touch('touchEnd', []);
  await sleep(400);
  ins = inputsSince(n);
  const wheel = ins.filter((e) => e.kind === 'wheel');
  if (process.env.E2E_DEBUG) console.log('browser events during scroll', await page.evaluate(() => window.__ev));
  check('two-finger scroll -> mouse wheel', wheel.length > 0 && wheel.every((e) => e.dy > 0), `${wheel.length} wheel events; all: ${ins.map((e) => e.kind).join(',')}`);
  await page.screenshot({ path: path.join(shots, 'dbg-scroll.png') });

  // Touch mode: tap = absolute move + click at that spot
  await page.getByRole('button', { name: 'Trackpad mode' }).click();
  await sleep(300);
  n = events.length;
  await page.touchscreen.tap(cx, cy);
  await sleep(500);
  ins = inputsSince(n);
  const abs = ins.find((e) => e.kind === 'abs');
  check('touch mode tap -> absolute move + click', !!abs && ins.some((e) => e.kind === 'button' && e.button === 'Left'), abs ? `at ${abs.x},${abs.y}` : 'no abs move');

  // On-screen keyboard: text (Cyrillic) goes as Unicode, Enter as a key
  await page.getByRole('button', { name: 'Keyboard' }).click();
  await sleep(400);
  // the user taps the typing bar (Safari opens the keyboard only for a direct tap on a text field)
  const bar = page.getByRole('textbox').first();
  await bar.click();
  await sleep(300);
  await page.screenshot({ path: path.join(shots, '3-keyboard.png') });
  if (process.env.E2E_DEBUG) console.log('active element', await page.evaluate(() => { const a = document.activeElement; return a ? a.tagName + ' ' + (a.className || '') + ' ' + (a.getAttribute('aria-label') || '') : null; }));
  n = events.length;
  await page.keyboard.type('Привет');
  await sleep(600);
  ins = inputsSince(n);
  const typed = ins.filter((e) => e.kind === 'unicode' && e.down).map((e) => e.ch).join('');
  check('iOS keyboard text -> Unicode input', typed === 'Привет', `got "${typed}"`);

  // Hardware keyboard: Ctrl+C as physical keys (Ctrl scan code 0x1D, C 0x2E)
  n = events.length;
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyC');
  await page.keyboard.up('Control');
  await sleep(400);
  ins = inputsSince(n).filter((e) => e.kind === 'key');
  check('hardware keyboard Ctrl+C -> key down/up in order',
    ins.length >= 4 && ins[0].sc === 0x1d && ins[0].down && ins[1].sc === 0x2e && ins[1].down && ins.at(-1).sc === 0x1d && !ins.at(-1).down,
    ins.map((e) => `${e.sc.toString(16)}${e.down ? '↓' : '↑'}`).join(' '));
  await page.getByRole('button', { name: 'Keyboard' }).click();

  // Special keys panel: Task Manager = Ctrl+Shift+Esc
  await page.getByRole('button', { name: 'Special keys' }).click();
  await sleep(300);
  await page.screenshot({ path: path.join(shots, '3-special-keys.png') });
  n = events.length;
  await page.getByRole('button', { name: 'Esc' }).click();
  await sleep(400);
  ins = inputsSince(n).filter((e) => e.kind === 'key');
  check('special keys panel: Esc', ins.some((e) => e.sc === 0x01 && e.down) && ins.some((e) => e.sc === 0x01 && !e.down));

  // Stats from the host reach the client
  host.stdin.write('stats\n');
  const st = await waitFor((e) => e.evt === 'stats', 5000, 'stats').catch(() => null);
  check('host is encoding video', !!st && st.Stats?.Encoder?.length > 0, st ? `${st.Stats.Encoder} ${st.Stats.Fps?.toFixed?.(1)} fps` : '');

  // Disconnect
  n = events.length;
  await page.getByRole('button', { name: 'Disconnect' }).click();
  const ended = await waitFor((e, i) => e.evt === 'session' && e.state === 'Ended', 10000, 'session ended').catch(() => null);
  check('disconnect ends the session on the PC', !!ended);
  await sleep(800);
  await page.screenshot({ path: path.join(shots, '4-after.png') });

  // Reconnect as a trusted device (no approval needed)
  await page.getByRole('button', { name: 'Connect' }).first().click();
  const again = await waitFor((e) => e.evt === 'session' && e.state === 'Active' && e.id !== active.id, 30000, 'second session').catch(() => null);
  check('reconnect works', !!again);
  await page.setViewportSize({ width: 852, height: 393 }); // landscape iPhone 15 Pro
  await sleep(2500);
  await page.screenshot({ path: path.join(shots, '5-landscape.png') });

  check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('unexpected failure', false, e.message);
} finally {
  await browser?.close();
  try { host.stdin.write('quit\n'); } catch { /* ignore */ }
  setTimeout(() => host.kill('SIGKILL'), 1500);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
fs.writeFileSync(path.join(here, 'flutter-e2e-results.json'), JSON.stringify(results, null, 2));
setTimeout(() => process.exit(failed ? 1 : 0), 1800);
