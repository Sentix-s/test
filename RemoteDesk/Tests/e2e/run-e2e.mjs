// End-to-end test: real host engine (RemoteDesk.E2EHost) + real signaling server + Chromium client.
// Verifies: LAN + Internet signaling, WebRTC H.264 video decode, data channel, mutual channel-bound
// authentication, pairing approval/denial, trusted reconnect, replay protection, input mapping,
// revocation and tamper detection.
//
//   cd Tests/e2e && npm install && node run-e2e.mjs
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import http from 'node:http';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const results = [];
let failures = 0;

function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

function build() {
  console.log('Building host harness and signaling server…');
  execSync('dotnet build Tests/RemoteDesk.E2EHost -c Release -v q -nologo', { cwd: root, stdio: 'inherit' });
  execSync('dotnet build SignalingServer/RemoteDesk.SignalingServer -c Release -v q -nologo', { cwd: root, stdio: 'inherit' });
}

class Proc {
  constructor(name, cmd, args, opts = {}) {
    this.name = name;
    this.events = [];
    this.waiters = [];
    this.log = [];
    this.p = spawn(cmd, args, { cwd: root, env: { ...process.env, ...opts.env } });
    const onLine = (line) => {
      this.log.push(line);
      if (process.env.E2E_VERBOSE) console.log(`[${name}] ${line}`);
      if (line.startsWith('@@')) {
        const e = JSON.parse(line.slice(2));
        this.events.push(e);
        this.waiters = this.waiters.filter((w) => (w.pred(e) ? (w.resolve(e), false) : true));
      }
    };
    let buf = '';
    const feed = (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, i).trimEnd()); buf = buf.slice(i + 1); }
    };
    this.p.stdout.on('data', feed);
    this.p.stderr.on('data', feed);
  }
  waitFor(pred, timeoutMs = 15000, what = 'event') {
    const found = this.events.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      this.waiters.push(w);
      setTimeout(() => reject(new Error(`${this.name}: timeout waiting for ${what}`)), timeoutMs);
    });
  }
  since(n) { return this.events.slice(n); }
  send(line) { this.p.stdin.write(line + '\n'); }
  kill() { try { this.p.stdin.write('quit\n'); } catch { /* ignore */ } setTimeout(() => this.p.kill('SIGKILL'), 1500); }
}

const harnessDll = path.join(root, 'Tests/RemoteDesk.E2EHost/bin/Release/net10.0/RemoteDesk.E2EHost.dll');
const serverDll = path.join(root, 'SignalingServer/RemoteDesk.SignalingServer/bin/Release/net10.0/RemoteDesk.SignalingServer.dll');
const startHost = (port, extra = []) => {
  const data = fs.mkdtempSync('/tmp/rd-e2e-');
  return new Proc(`host:${port}`, 'dotnet', [harnessDll, '--port', String(port), '--data', data, ...extra]);
};

// The client page must be a secure context (WebCrypto), so it is served from http://127.0.0.1.
const pageHtml = '<html><body style="background:#000"><video id="v" muted playsinline autoplay width="640"></video>' +
  '<script src="/nacl.js"></script><script src="/client.js"></script></body></html>';
const pageServer = http.createServer((req, res) => {
  const files = { '/nacl.js': 'node_modules/tweetnacl/nacl-fast.min.js', '/client.js': 'browser-client.js' };
  if (files[req.url]) {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    res.end(fs.readFileSync(path.join(here, files[req.url])));
  } else {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(pageHtml);
  }
});
await new Promise((r) => pageServer.listen(47990, '127.0.0.1', r));

async function newPage(browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('console', (m) => { if (process.env.E2E_VERBOSE) console.log('[page]', m.text()); });
  page.on('pageerror', (e) => console.log('[page error]', e.message));
  await page.goto('http://127.0.0.1:47990/');
  await page.waitForFunction(() => typeof window.rdConnect === 'function');
  return page;
}

// Starts a session in the page; resolves to result after auth (or failure).
async function connect(page, opts) {
  return page.evaluate(async (o) => {
    window.rd = await window.rdConnect(o);
    try {
      await Promise.race([window.rd.authDone, new Promise((_, r) => setTimeout(() => r(new Error('auth timeout')), 25000))]);
      // host-info follows auth-ok immediately
      for (let i = 0; i < 40 && !window.rd.result.hostInfo; i++) await new Promise((r) => setTimeout(r, 50));
      return { ok: true, ...window.rd.result };
    } catch (e) {
      return { ok: false, error: e.message, ...window.rd.result };
    }
  }, opts);
}

async function waitVideo(page, minFrames = 20) {
  return page.evaluate(async (min) => {
    await window.rd.videoReady;
    for (let i = 0; i < 100; i++) {
      const s = await window.rd.inboundVideo();
      if (s && s.framesDecoded >= min) return { ...s, ...window.rd.videoSize() };
      await new Promise((r) => setTimeout(r, 200));
    }
    return { timeout: true, ...(await window.rd.inboundVideo()) };
  }, minFrames);
}

const send = (page, msg) => page.evaluate((m) => window.rd.send(m), msg);
const inputs = (host, from) => host.since(from).filter((e) => e.evt === 'input');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function lanScenario(browser) {
  console.log('\n=== LAN scenario ===');
  const host = startHost(47911);
  const ready = await host.waitFor((e) => e.evt === 'ready', 30000, 'ready');
  const page = await newPage(browser);

  // 1. first connection: pairing with SAS
  const r1 = await connect(page, { url: 'ws://127.0.0.1:47911/ws', mode: 'lan' });
  check('LAN: first connection authenticates after approval', r1.ok, r1.error);
  check('LAN: new device required confirmation (auth-pending)', r1.authPending);
  const pairing = host.events.find((e) => e.evt === 'pairing');
  check('LAN: host dialog SAS equals phone SAS', pairing && pairing.Sas === r1.sas, `${pairing && pairing.Sas} vs ${r1.sas}`);
  check('LAN: host identity matches advertised key', r1.hostKey === ready.hostKey && r1.hostId === ready.hostId);
  check('LAN: host-info lists monitors', r1.hostInfo && r1.hostInfo.monitors.length === 2);

  // 2. video
  const v = await waitVideo(page);
  check('LAN: H.264 video decoded in Chromium', !v.timeout && v.framesDecoded >= 20, JSON.stringify(v));
  check('LAN: stream resolution 1280x720', v.w === 1280 && v.h === 720, `${v.w}x${v.h}`);
  check('LAN: negotiated codec is H.264', (v.codec || '').toLowerCase() === 'video/h264', v.codec);

  // 3. input
  let mark = host.events.length;
  await send(page, { type: 'mouse-move', x: 0.5, y: 0.5 });
  await send(page, { type: 'click', button: 'left', count: 2 });
  await send(page, { type: 'mouse-rel', dx: 10.6, dy: -3.2 });
  await send(page, { type: 'wheel', dx: 0, dy: -240 });
  await send(page, { type: 'key', usage: 0x00070004, down: true });
  await send(page, { type: 'key', usage: 0x00070004, down: false });
  await send(page, { type: 'text', text: 'Hi Привет' });
  await send(page, { type: 'shortcut', usages: [0x000700e0, 0x000700e1, 0x00070029] });
  await send(page, { type: 'key', usage: 0x000700e3, down: true }); // Win held down …
  await sleep(1200);
  let got = inputs(host, mark);
  const abs = got.find((e) => e.kind === 'abs');
  check('Input: absolute move maps to monitor pixels', abs && abs.x === 640 && abs.y === 360, JSON.stringify(abs));
  check('Input: double click = 2×(down,up)', got.filter((e) => e.kind === 'button' && e.button === 'Left').length === 4);
  const rel = got.find((e) => e.kind === 'rel');
  check('Input: relative move', rel && rel.dx === 10 && rel.dy === -3, JSON.stringify(rel));
  check('Input: wheel', got.some((e) => e.kind === 'wheel' && e.dy === -240));
  check('Input: HID A → scan code 0x1E down/up', got.filter((e) => e.kind === 'key' && e.sc === 0x1e).length === 2);
  const typed = got.filter((e) => e.kind === 'unicode' && e.down).map((e) => e.ch).join('');
  check('Input: Unicode text (Cyrillic) typed', typed === 'Hi Привет', typed);
  const sc = got.filter((e) => e.kind === 'key').map((e) => `${e.sc}${e.down ? 'd' : 'u'}`);
  check('Input: Ctrl+Shift+Esc pressed in order, released in reverse', sc.join(',').includes('29d,42d,1d,1u,42u,29u'), sc.join(','));

  // 4. replay protection: re-send an old sequence number
  mark = host.events.length;
  const last = await page.evaluate(() => window.rd.lastSeq());
  await page.evaluate((s) => window.rd.sendRaw({ type: 'mouse-move', x: 0, y: 0, seq: s }), last);
  await page.evaluate((s) => window.rd.sendRaw({ type: 'mouse-move', x: 0, y: 0, seq: s - 5 }), last);
  await sleep(800);
  check('Security: replayed/duplicate sequence numbers are dropped', inputs(host, mark).length === 0);

  // 5. stats
  check('Stats: host-stats received with encoder + fps', r1 && (await page.evaluate(() => window.rd.result.hostStats.length)) > 0);
  const hs = await page.evaluate(() => window.rd.result.hostStats.at(-1));
  check('Stats: host reports libx264 and resolution', hs && hs.encoder === 'libx264' && hs.width === 1280, JSON.stringify(hs));

  // 6. disconnect releases held keys (Win was left down)
  mark = host.events.length;
  await page.evaluate(() => window.rd.close());
  await sleep(1500);
  check('Safety: held key released when the session ends', inputs(host, mark).some((e) => e.kind === 'key' && e.sc === 0x5b && !e.down));

  // 7. trusted reconnect: no confirmation
  const pairingsBefore = host.events.filter((e) => e.evt === 'pairing').length;
  const r2 = await connect(page, { url: 'ws://127.0.0.1:47911/ws', mode: 'lan', expectedHostKey: ready.hostKey });
  check('LAN: trusted device reconnects without confirmation', r2.ok && !r2.authPending, r2.error);
  check('LAN: no second pairing dialog', host.events.filter((e) => e.evt === 'pairing').length === pairingsBefore);
  const v2 = await waitVideo(page, 10);
  check('LAN: video after reconnect', !v2.timeout && v2.framesDecoded >= 10);

  // 8. revoke while connected
  host.send('revoke-all');
  await sleep(1500);
  const ended = await page.evaluate(() => window.rd.result.ended);
  check('Security: revoking access ends the live session', ended === 'access revoked', String(ended));
  await page.evaluate(() => window.rd.close());

  // 9. signature over tampered fingerprints is rejected
  const r3 = await connect(page, { url: 'ws://127.0.0.1:47911/ws', mode: 'lan', tamper: true });
  check('Security: client signature over altered DTLS fingerprint is rejected', !r3.ok && r3.denied === 'bad-signature', r3.denied || r3.error);
  await page.evaluate(() => window.rd.close());

  // 10. wrong pinned host key is detected by the client
  const r4 = await connect(page, { url: 'ws://127.0.0.1:47911/ws', mode: 'lan', expectedHostKey: 'AAAA' + ready.hostKey.slice(4) });
  check('Security: client refuses a host whose key does not match the pinned key', !r4.ok && /mismatch/.test(r4.error), r4.error);
  await page.evaluate(() => window.rd.close());

  await page.context().close();
  host.kill();
}

async function denyScenario(browser) {
  console.log('\n=== Pairing denied scenario ===');
  const host = startHost(47912, ['--approve', 'no']);
  await host.waitFor((e) => e.evt === 'ready', 30000, 'ready');
  const page = await newPage(browser);
  const r = await connect(page, { url: 'ws://127.0.0.1:47912/ws', mode: 'lan' });
  check('Pairing: denied device gets auth-denied', !r.ok && r.denied === 'denied', r.denied || r.error);
  await sleep(500);
  const v = await page.evaluate(async () => (await window.rd.inboundVideo()) || {});
  check('Pairing: denied device received no video frames', !v.framesDecoded, JSON.stringify(v));
  await page.evaluate(() => window.rd.close());
  const r2 = await connect(page, { url: 'ws://127.0.0.1:47912/ws', mode: 'lan' });
  check('Pairing: immediate retry after denial is blocked (cool-down)', !r2.ok && r2.denied === 'rate-limited', r2.denied || r2.error);
  await page.evaluate(() => window.rd.close());
  await page.context().close();
  host.kill();
}

async function internetScenario(browser) {
  console.log('\n=== Internet (signaling server relay) scenario ===');
  const server = new Proc('server', 'dotnet', [serverDll, '--urls', 'http://127.0.0.1:8091',
    '--Signaling:TurnUrls:0', 'turn:turn.example.com:3478', '--Signaling:TurnSecret', 'e2e-secret']);
  await sleep(2500);
  const host = startHost(47913, ['--server', 'ws://127.0.0.1:8091/ws']);
  const ready = await host.waitFor((e) => e.evt === 'ready', 30000, 'ready');
  await host.waitFor((e) => e.evt === 'internet' && e.status === 'Online', 20000, 'internet online');
  check('Internet: host registered at the signaling server', true);
  const page = await newPage(browser);
  const r = await connect(page, { url: 'ws://127.0.0.1:8091/ws', mode: 'internet', hostId: ready.hostId });
  check('Internet: presence shows host online', r.presence && r.presence[ready.hostId] === true, JSON.stringify(r.presence));
  check('Internet: server hands out STUN + short-lived TURN credentials',
    r.iceServersFromServer && r.iceServersFromServer.some((s) => s.username && s.credential && s.urls[0].startsWith('turn:')));
  check('Internet: session authenticated through relay', r.ok && r.authPending, r.error);
  const v = await waitVideo(page);
  check('Internet: H.264 video decoded', !v.timeout && v.framesDecoded >= 20, JSON.stringify(v));
  const mark = host.events.length;
  await send(page, { type: 'mouse-move', x: 1, y: 1 });
  await sleep(700);
  const abs = inputs(host, mark).find((e) => e.kind === 'abs');
  check('Internet: input reaches host', abs && abs.x === 1279 && abs.y === 719, JSON.stringify(abs));

  // offline host
  const page2 = await newPage(browser);
  const r2 = await connect(page2, { url: 'ws://127.0.0.1:8091/ws', mode: 'internet', hostId: '000000001' });
  check('Internet: unknown/offline host reported as offline', !r2.ok && r2.denied === 'server:host-offline', r2.denied);
  await page2.context().close();

  await page.evaluate(() => window.rd.close());
  await page.context().close();
  host.kill();
  server.kill();
}

(async () => {
  if (!process.env.E2E_SKIP_BUILD) build();
  const browser = await chromium.launch({
    args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    await lanScenario(browser);
    await denyScenario(browser);
    await internetScenario(browser);
  } catch (e) {
    check('Unexpected error', false, e.stack);
  } finally {
    await browser.close();
    pageServer.close();
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed`);
  fs.writeFileSync(path.join(here, 'e2e-results.json'), JSON.stringify(results, null, 2));
  setTimeout(() => process.exit(failures ? 1 : 0), 2000);
})();
