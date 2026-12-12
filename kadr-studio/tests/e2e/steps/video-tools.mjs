// Background FFmpeg tools (reverse / stabilise / interpolate / motion blur / denoise / voice),
// freeze frame, speed ramp, mask + chroma key render, ranged WebM + MOV export, save → reopen.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
export default async ({ win, shot, M, out }) => {
  const errors = []
  win.on('pageerror', (e) => errors.push(e.message))
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const probe = (f) => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt:format=duration', '-of', 'compact', f]).toString().trim()
  const FILES = ['clipA.mp4', 'moving.mp4', 'green.png', 'speech.mp4']
  const bake = async (mediaIdx, op, label) => {
    const r = await win.evaluate(async ({ file, op, label }) => {
      const { A, useProject, useUI } = window.__kadr
      useProject.setState({ dirty: false }); await A.newProjectAction(); useUI.setState({ toasts: [] })
      const [m0] = await A.importFiles([file])
      A.addMediaToTimeline(m0.id)
      const c = Object.values(useProject.getState().project.clips)[0]
      await A.bakeClip(c.id, op, label)
      const p = useProject.getState().project
      const nc = Object.values(p.clips)[0]
      const m = p.media.find((x) => x.id === nc.mediaId)
      return { media: m.name, path: m.path, dur: m.duration, fps: m.fps, clip: [nc.in, nc.duration], toasts: useUI.getState().toasts.map((t) => t.text ?? t.message) }
    }, { file: `${M}/${FILES[mediaIdx]}`, op, label })
    console.log(`== ${label}`, JSON.stringify({ ...r, path: undefined }), '\n   ', r.path ? probe(r.path) : 'no file')
    return r
  }
  const t0 = Date.now()
  await bake(0, { op: 'reverse' }, 'Reverse')
  await bake(1, { op: 'stabilize', strength: 0.6 }, 'Stabilize')
  await bake(1, { op: 'interpolate', fps: 60 }, 'Interpolate 60 fps')
  await bake(1, { op: 'motionBlur', frames: 4 }, 'Motion blur')
  await bake(3, { op: 'denoise', strength: 0.5 }, 'Reduce noise')
  await bake(3, { op: 'voiceEnhance' }, 'Enhance voice')
  console.log('bakes took', ((Date.now() - t0) / 1000).toFixed(1), 's')

  // composite project: freeze, speed ramp, mask, chroma key
  const st = await win.evaluate(async (files) => {
    const { A, ops, SPEED_PRESETS, useProject, useUI } = window.__kadr
    useProject.setState({ dirty: false }); await A.newProjectAction()
    const ids = (await A.importFiles(files)).map((m) => m.id)
    A.addMediaToTimeline(ids[0]) // clipA 8 s on main
    const p0 = useProject.getState().project
    const a = Object.values(p0.clips)[0]
    useProject.getState().edit('ramp', (d) => ops.setSpeedCurve(d, a.id, SPEED_PRESETS.find((s) => s.id === 'montage' || true).points))
    useUI.getState().setTime(1); useUI.getState().select([a.id]); A.freezeFrame()
    // overlay: moving.mp4 with circle mask on a second video track at 0
    const used = new Set(useProject.getState().project.tracks.map((t) => t.id))
    useProject.getState().edit('track', (d) => ops.addTrack(d, 'video'))
    const t2 = useProject.getState().project.tracks.find((t) => !used.has(t.id))
    used.add(t2.id)
    A.addMediaToTimeline(ids[1], 0, t2.id)
    const ov = Object.values(useProject.getState().project.clips).find((c) => c.mediaId === ids[1])
    useProject.getState().edit('mask', (d) => { const c = d.clips[ov.id]; c.mask.shape = 'ellipse'; c.mask.width = 0.5; c.mask.height = 0.7; c.mask.feather = 0.2; c.transform.scale = 0.5; c.transform.x = -300 })
    useProject.getState().edit('track', (d) => ops.addTrack(d, 'video'))
    const t3 = useProject.getState().project.tracks.find((t) => !used.has(t.id))
    A.addMediaToTimeline(ids[2], 0, t3.id)
    const g = Object.values(useProject.getState().project.clips).find((c) => c.mediaId === ids[2])
    useProject.getState().edit('chroma', (d) => { const c = d.clips[g.id]; c.chroma = { enabled: true, color: '#008000', similarity: 0.3, smoothness: 0.1, spill: 0.3 }; c.transform.scale = 0.5; c.transform.x = 300 })
    const p = useProject.getState().project
    return { tracks: p.tracks.map((t) => t.kind), clips: Object.values(p.clips).map((c) => [c.name, +c.start.toFixed(2), +c.duration.toFixed(2), c.freeze ? 'freeze' : '', c.speedCurve ? 'curve' : '']) }
  }, FILES.map((f) => `${M}/${f}`))
  console.log('composite', JSON.stringify(st))
  await win.evaluate(() => window.__kadr.useUI.getState().setTime(0.5)); await win.waitForTimeout(2000); await shot('composite.png')

  const exp = async (name, settings) => {
    const file = join(out, name)
    const r = await win.evaluate(async ({ file, settings }) => {
      const p = window.__kadr.useProject.getState().project
      const done = new Promise((res) => { const off = window.api.onExportProgress((x) => { if (['done', 'error', 'cancelled'].includes(x.stage)) { off?.(); res(x) } }) })
      await window.api.startExport({ project: p, settings: { path: file, width: 1280, height: 720, fps: 30, rateControl: 'quality', quality: 70, bitrateKbps: 8000, audioBitrateKbps: 192, sampleRate: 48000, hardware: false, ...settings } })
      return done
    }, { file, settings })
    console.log(`== export ${name}`, JSON.stringify(r), '\n   ', r.stage === 'done' ? probe(file) : '')
    return file
  }
  await exp('ranged.webm', { container: 'webm', codec: 'vp9', encoder: 'libvpx-vp9', audioCodec: 'opus', range: { start: 0, end: 3 } })
  await exp('master.mov', { container: 'mov', codec: 'prores', encoder: 'prores_ks', audioCodec: 'pcm', range: { start: 0, end: 2 } })
  const full = await exp('composite.mp4', { container: 'mp4', codec: 'h264', encoder: 'libx264', audioCodec: 'aac', range: null })
  for (const t of [0.5, 1.5, 3]) execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', full, '-frames:v', '1', join(out, `comp_${t}.png`)])

  // save → reopen
  const rt = await win.evaluate(async (file) => {
    const { A, useProject } = window.__kadr
    const before = JSON.stringify(Object.values(useProject.getState().project.clips).map((c) => [c.type, c.start, c.duration]).sort())
    await window.api.saveProject(useProject.getState().project, file)
    useProject.getState().markSaved(file)
    await A.newProjectAction()
    await A.openProject(file)
    const after = JSON.stringify(Object.values(useProject.getState().project.clips).map((c) => [c.type, c.start, c.duration]).sort())
    return { same: before === after, n: Object.keys(useProject.getState().project.clips).length, name: useProject.getState().project.name }
  }, join(out, 'roundtrip.kadr'))
  console.log('== save/reopen', JSON.stringify(rt))
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors')
}
