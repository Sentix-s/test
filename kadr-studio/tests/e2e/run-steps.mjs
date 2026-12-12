import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const root = join(import.meta.dirname, '..', '..')
const M = process.env.MEDIA, OUT = process.env.OUT
mkdirSync(OUT, { recursive: true })
const data = mkdtempSync(join(tmpdir(), 'kadr-'))
const app = await electron.launch({ ...(process.env.EXE ? { executablePath: process.env.EXE } : {}), args: process.env.EXE ? ['--no-sandbox'] : [root, '--no-sandbox'], cwd: root, env: { ...process.env, KADR_DATA_DIR: data, KADR_MULTI_INSTANCE: '1' } })
app.process().stderr.on('data', (d) => { const s = d.toString(); if (/Feedback|ERROR:(?!.*(dbus|vulkan|gpu_init|viz))/i.test(s)) process.stdout.write('[main] ' + s.slice(0, 300)) })
const win = await app.firstWindow()
win.on('console', (m) => console.log(`[${m.type()}] ${m.text().slice(0, 300)}`))
win.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`))
await win.waitForFunction(() => !!window.__kadr)
const shot = async (name) => { const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')); writeFileSync(join(OUT, name), Buffer.from(png, 'base64')) }
globalThis.win = win; globalThis.shot = shot; globalThis.M = M
const mod = await import(process.env.STEPS)
await mod.default({ win, shot, M, app, out: OUT })
app.process().kill('SIGKILL'); process.exit(0)
