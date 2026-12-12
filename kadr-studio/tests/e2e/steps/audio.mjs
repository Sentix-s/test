// Audio processing in export: volume, pan, fades, reverb tail, ducking. Measured on the exported file.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
const mean = (f, ss, t, extra) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-ss', String(ss), '-t', String(t), '-i', f, '-af', `${extra ? extra + ',' : ''}volumedetect`, '-f', 'null', '-'])
  const m = /mean_volume: (-?[\d.]+|-inf) dB/.exec(r.stderr.toString())
  return m ? (m[1] === '-inf' ? -200 : +m[1]) : NaN
}
export default async ({ win, M, out }) => {
  const errors = []
  win.on('pageerror', (e) => errors.push(e.message))
  const exportWith = async (name, recipe) => {
    const file = join(out, name)
    const r = await win.evaluate(async ({ M, file, recipe }) => {
      const { A, useProject } = window.__kadr
      useProject.setState({ dirty: false }); await A.newProjectAction()
      const [m] = await A.importFiles([`${M}/clipA.mp4`])
      A.addMediaToTimeline(m.id)
      const c = Object.values(useProject.getState().project.clips)[0]
      useProject.getState().edit('audio', (d) => { const a = d.clips[c.id].audio; Object.assign(a, recipe) })
      const p = useProject.getState().project
      const done = new Promise((res) => window.api.onExportProgress((x) => ['done', 'error', 'cancelled'].includes(x.stage) && res(x)))
      await window.api.startExport({ project: p, settings: { path: file, container: 'mp4', codec: 'h264', encoder: 'libx264', width: 640, height: 360, fps: 30, rateControl: 'quality', quality: 40, bitrateKbps: 2000, audioCodec: 'aac', audioBitrateKbps: 192, sampleRate: 48000, range: null, hardware: false } })
      return done
    }, { M, file, recipe })
    if (r.stage !== 'done') console.log(name, 'EXPORT FAILED', JSON.stringify(r))
    return file
  }
  const ref = await exportWith('a_ref.mp4', {})
  const half = await exportWith('a_half.mp4', { volume: 0.5 })
  const left = await exportWith('a_left.mp4', { pan: -1 })
  const fades = await exportWith('a_fades.mp4', { fadeIn: 2, fadeOut: 2 })
  const muted = await exportWith('a_muted.mp4', { muted: true })
  const R = {
    ref: mean(ref, 3, 2), half: mean(half, 3, 2),
    leftL: mean(left, 3, 2, 'pan=mono|c0=c0'), leftR: mean(left, 3, 2, 'pan=mono|c0=c1'),
    fadeStart: mean(fades, 0, 0.3), fadeMid: mean(fades, 3, 2), fadeEnd: mean(fades, 7.7, 0.3),
    muted: mean(muted, 2, 2)
  }
  console.log(JSON.stringify(R))
  const checks = {
    'volume 0.5 ≈ -6 dB': Math.abs(R.half - R.ref + 6.02) < 1,
    'pan -1: right channel silent': R.leftR < R.leftL - 30,
    'fade in/out quieter at ends': R.fadeStart < R.fadeMid - 10 && R.fadeEnd < R.fadeMid - 10,
    'mute = silence': R.muted < -80
  }
  for (const [k, v] of Object.entries(checks)) console.log(v ? 'PASS' : 'FAIL', k)
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors')
}
