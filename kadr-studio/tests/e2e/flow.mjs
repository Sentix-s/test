import { _electron as electron } from '@playwright/test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const root = join(import.meta.dirname, '..', '..')
const M = process.env.MEDIA
const OUT = process.env.OUT
mkdirSync(OUT, { recursive: true })
const data = mkdtempSync(join(tmpdir(), 'kadr-'))
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a)
const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: { ...process.env, KADR_DATA_DIR: data, KADR_MULTI_INSTANCE: '1' }, timeout: 30000 })
app.process().stderr.on('data', (d) => { const s = d.toString(); if (!/dbus|Fontconfig|vulkan|gpu_init|use-openssl|Vulkan/.test(s)) process.stdout.write('[main] ' + s) })
const win = await app.firstWindow()
const errors = []
win.on('console', (m) => { if (m.type() === 'error') errors.push(`[console] ${m.text()}`) })
win.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`))
await win.waitForFunction(() => !!window.__kadr)
const shot = async (name) => {
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
  writeFileSync(join(OUT, name), Buffer.from(png, 'base64'))
}
log('import')
const ids = await win.evaluate(async (M) => {
  const { A } = window.__kadr
  const items = await A.importFiles([`${M}/clipA.mp4`, `${M}/clipB.mp4`, `${M}/green.png`])
  return items.map((m) => [m.id, m.kind, m.duration, m.width, m.height, m.hasAudio])
}, M)
log(JSON.stringify(ids))
await win.evaluate((ids) => {
  const { A } = window.__kadr
  A.addMediaToTimeline(ids[0][0])
  A.addMediaToTimeline(ids[1][0])
}, ids)
let st = await win.evaluate(() => { const p = window.__kadr.useProject.getState().project; return { clips: Object.values(p.clips).map((c) => [c.type, c.trackId, c.start, c.duration]), settings: p.settings } })
log('after add', JSON.stringify(st))
// split first clip at 3s, add text, filter on clip B, effect on clip A, transition between
await win.evaluate(() => {
  const { A, useUI, useProject } = window.__kadr
  useUI.getState().setTime(3)
  const p = useProject.getState().project
  const first = Object.values(p.clips).sort((a, b) => a.start - b.start)[0]
  useUI.getState().select([first.id])
  A.splitAtPlayhead()
})
await win.evaluate((ids) => {
  const { A, useUI, useProject } = window.__kadr
  const p = useProject.getState().project
  const sorted = Object.values(p.clips).sort((a, b) => a.start - b.start)
  useUI.getState().select([sorted[2].id])
  A.applyFilter('cin-teal-orange')
  useUI.getState().select([sorted[0].id])
  A.addEffect('vignetteFx', { amount: 0.8, size: 0.6, softness: 0.4 }, false)
  useUI.getState().select([sorted[1].id])
  A.applyTransition('dissolve', {})
  useUI.getState().setTime(1)
  A.addText()
  useUI.getState().setTime(9)
  A.addSticker('smile')
}, ids)
await win.evaluate(async (ids) => {
  const { A, useUI } = window.__kadr
  useUI.getState().setTime(4)
  A.addMediaToTimeline(ids[2][0], 4, undefined)
}, ids)
st = await win.evaluate(() => { const p = window.__kadr.useProject.getState().project; return { clips: Object.values(p.clips).map((c) => [c.type, c.name, c.trackId.slice(-4), +c.start.toFixed(3), +c.duration.toFixed(3), c.filter?.presetId ?? '', (c.effects ?? []).map((e) => e.type).join(',')]), tracks: p.tracks.map((t) => [t.kind, t.name]), transitions: p.transitions.map((t) => [t.type, t.duration]) } })
log('edited', JSON.stringify(st, null, 0))
await win.evaluate(() => window.__kadr.useUI.getState().setTime(2.5))
await win.waitForTimeout(1500)
await shot('edit.png')
log('errors so far', errors.length ? errors.join('\n') : 'none')
// export
const outFile = join(OUT, 'export.mp4')
log('export')
await win.evaluate(async (outFile) => {
  const { useProject } = window.__kadr
  const p = useProject.getState().project
  window.__exp = []
  window.api.onExportProgress((x) => window.__exp.push(x))
  await window.api.startExport({ project: p, settings: { path: outFile, container: 'mp4', codec: 'h264', encoder: 'libx264', width: 1280, height: 720, fps: 30, rateControl: 'quality', quality: 70, bitrateKbps: 8000, audioCodec: 'aac', audioBitrateKbps: 192, sampleRate: 48000, range: null, hardware: false } })
}, outFile)
const t0 = Date.now()
let last
while (Date.now() - t0 < 240000) {
  last = await win.evaluate(() => window.__exp[window.__exp.length - 1])
  if (last && ['done', 'error', 'cancelled'].includes(last.stage)) break
  await win.waitForTimeout(500)
}
log('export result', JSON.stringify(last))
if (last?.stage === 'done') {
  log(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,duration:format=duration', '-of', 'compact', outFile]).toString())
  for (const t of [1, 2.5, 4.5, 7.6, 9.5]) execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', outFile, '-frames:v', '1', join(OUT, `frame_${t}.png`)])
}
log('errors', errors.length ? errors.join('\n') : 'none')
app.process().kill('SIGKILL')
const ok = last?.stage === 'done' && !errors.length
console.log(ok ? 'PASS' : 'FAIL')
process.exit(ok ? 0 : 1)
