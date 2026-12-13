// Голосилка — desktop shell: the same page as the web version, plus a microphone that always works,
// output to any device (VB-Cable) and a one-click install of the virtual cable.
const { app, BrowserWindow, session, ipcMain, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

const arg = (name) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : ''; };
const SMOKE = process.argv.includes('--smoke');
const SMOKE_CABLE = process.argv.includes('--smoke-cable');
const SMOKE_OUT = arg('smoke-out');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (SMOKE) app.setPath('userData', path.join(app.getPath('temp'), `golosilka-smoke-${process.pid}`));
if (!SMOKE && !app.requestSingleInstanceLock()) app.quit();

let win = null;
const errors = [];

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 900, minWidth: 420, minHeight: 520,
    title: 'Голосилка', backgroundColor: '#ffd23f', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false, // keep the voice running while the window is minimised during a call
    },
  });
  const wc = win.webContents;
  wc.on('console-message', (e) => { if (e.level === 'error') errors.push(String(e.message)); });
  wc.on('render-process-gone', (_e, d) => errors.push(`renderer gone: ${d.reason}`));
  wc.on('dom-ready', () => {
    // fonts ship with the app: no network needed
    wc.insertCSS(fs.readFileSync(path.join(__dirname, 'fonts', 'rubik.css'), 'utf8')).catch(() => {});
  });
  wc.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); });
  if (SMOKE) wc.once('did-finish-load', () => setTimeout(runSmoke, 1500));
  win.loadFile(path.join(__dirname, 'index.html'));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const ses = session.defaultSession;
  const allowed = new Set(['media', 'speaker-selection', 'clipboard-sanitized-write']);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => allowed.has(perm));
  // the page works fully offline; nothing leaves the computer
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, cb) => cb({ cancel: true }));
  createWindow();
});
app.on('window-all-closed', () => app.quit());

// ---------- virtual cable ----------
const REASONS = { 0: 'ok', 1: 'error', 2: 'download-failed', 3: 'error', 4: 'bad-signature', 5: 'installed-no-device' };
function installCable() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({ ok: false, reason: 'error', detail: 'кабель ставится только на Windows' });
    const script = app.isPackaged ? path.join(process.resourcesPath, 'install-cable.ps1') : path.join(__dirname, 'install-cable.ps1');
    const log = path.join(app.getPath('temp'), `golosilka-cable-${Date.now()}.log`);
    const q = (s) => `'${s.replace(/'/g, "''")}'`;
    // Elevated PowerShell runs the script; Windows shows its UAC prompt. If the user says no, Start-Process throws.
    const cmd = `$p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',${q(`"${script}"`)},'-Log',${q(`"${log}"`)}); exit $p.ExitCode`;
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')], { windowsHide: true });
    let stderr = '';
    ps.stderr.on('data', (d) => { stderr += d; });
    ps.on('error', (e) => resolve({ ok: false, reason: 'error', detail: e.message }));
    ps.on('close', (code) => {
      let text = '';
      try { text = fs.readFileSync(log, 'utf8').replace(/^﻿/, ''); } catch { /* no log: never started */ }
      if (!text) return resolve({ ok: false, reason: /cancel|отмен/i.test(stderr) || code !== 0 ? 'canceled' : 'error', detail: stderr.trim().slice(0, 300) });
      const last = (text.trim().split(/\r?\n/).filter((l) => l.includes('RESULT ')).pop() || '').replace(/^.*RESULT /, '');
      resolve({ ok: code === 0, reason: REASONS[code] || 'error', detail: last, log: text.slice(-2000) });
    });
  });
}
ipcMain.handle('cable:install', () => installCable());
ipcMain.handle('open-mic-settings', () => { if (process.platform === 'win32') shell.openExternal('ms-settings:privacy-microphone'); });
ipcMain.handle('open-external', (_e, url) => { if (typeof url === 'string' && /^https:\/\//.test(url)) shell.openExternal(url); });

// ---------- self-check for CI: UI loads, voice turns on, sound reaches the cable ----------
const SMOKE_JS = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s) => document.querySelector(s);
  const out = { title: document.title, desktop: !!(window.golosilka && window.golosilka.desktop), voices: document.querySelectorAll('.v').length, stage: 'start' };
  try {
  out.stage = 'power';
  $('#power').click(); await sleep(2500);
  out.powerOn = $('#power').getAttribute('aria-pressed'); out.statusOn = $('#status').textContent;
  $('#power').click(); await sleep(300);
  out.stage = 'devices';
  const devs = await navigator.mediaDevices.enumerateDevices();
  out.outputs = devs.filter((d) => d.kind === 'audiooutput').map((d) => d.label);
  out.inputs = devs.filter((d) => d.kind === 'audioinput').map((d) => d.label);
  out.cableButtonVisible = !$('#cableBtn').hidden;
  out.selectedOutput = $('#outDev').selectedOptions[0] ? $('#outDev').selectedOptions[0].textContent : '';
  const opt = [...$('#outDev').options].find((o) => /CABLE Input/i.test(o.textContent));
  if (opt) {
    if ($('#outDev').value !== opt.value) { $('#outDev').value = opt.value; $('#outDev').dispatchEvent(new Event('change')); await sleep(1500); }
    out.selectedOutput = $('#outDev').selectedOptions[0].textContent;
    const cap = devs.find((d) => d.kind === 'audioinput' && /CABLE Output/i.test(d.label) && d.deviceId !== 'default' && d.deviceId !== 'communications');
    out.stage = 'capture';
    if (cap) {
      const st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: cap.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ac = new AudioContext(); await ac.resume();
      const an = ac.createAnalyser(); an.fftSize = 2048; ac.createMediaStreamSource(st).connect(an);
      const buf = new Float32Array(2048); let quiet = 0, loud = 0;
      for (let i = 0; i < 10; i++) { await sleep(50); an.getFloatTimeDomainData(buf); for (const v of buf) quiet = Math.max(quiet, Math.abs(v)); }
      $('#fx button').click();
      for (let i = 0; i < 40; i++) { await sleep(50); an.getFloatTimeDomainData(buf); for (const v of buf) loud = Math.max(loud, Math.abs(v)); }
      out.stage = 'measured';
      out.cableQuietPeak = quiet; out.cableLoudPeak = loud;
      st.getTracks().forEach((t) => t.stop()); ac.close();
    }
  }
  out.stage = 'done';
  } catch (e) { out.error = (e && (e.name + ': ' + e.message)) || String(e); }
  out.statusEnd = $('#status').textContent;
  return out;
})()`;

async function runSmoke() {
  let result = {};
  try {
    result = await Promise.race([
      win.webContents.executeJavaScript(SMOKE_JS, true),
      new Promise((_r, rej) => setTimeout(() => rej(new Error('smoke timeout')), 60000)),
    ]);
  } catch (e) { errors.push(`smoke: ${e && e.message ? e.message : String(e)}`); }
  if (result && result.error) errors.push(`smoke ${result.stage}: ${result.error}`);
  const checks = {
    title: /Голосилка/.test(result.title || ''),
    desktop: result.desktop === true,
    voices: (result.voices || 0) >= 18,
    noErrors: errors.length === 0,
  };
  if (SMOKE_CABLE) {
    checks.cableListed = (result.outputs || []).some((l) => /CABLE Input/i.test(l));
    checks.cableSelected = /CABLE Input/i.test(result.selectedOutput || '');
    checks.soundThroughCable = (result.cableLoudPeak || 0) > 0.02;
  }
  const ok = Object.values(checks).every(Boolean);
  const report = JSON.stringify({ ok, checks, result, errors }, null, 2);
  if (SMOKE_OUT) fs.writeFileSync(SMOKE_OUT, report); else console.log(report);
  app.exit(ok ? 0 : 1);
}
