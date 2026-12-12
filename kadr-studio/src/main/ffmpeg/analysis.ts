/**
 * Signal analysis with FFmpeg: scene cuts, silence, loudness and motion
 * curves. These power the AI-tools panel (scene detection, highlight
 * finder, auto-cut silence, auto shorts) with deterministic, real measurements.
 */
import type { ActivityResult, SceneResult, SilenceResult } from '../../shared/ipc'
import { ffmpeg } from './run'

export async function detectScenes(path: string, threshold: number, duration: number, onProgress: (p: number) => void, signal?: AbortSignal): Promise<SceneResult> {
  const r = await ffmpeg(
    ['-i', path, '-an', '-vf', `scale=320:-2,select='gt(scene,${threshold})',metadata=print`, '-f', 'null', '-'],
    { duration, onProgress, signal }
  )
  const cuts: number[] = []
  const re = /pts_time:([\d.]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(r.stderr))) cuts.push(Number(m[1]))
  return { cuts: [...new Set(cuts.map((c) => Math.round(c * 1000) / 1000))].sort((a, b) => a - b) }
}

export async function detectSilence(path: string, noiseDb: number, minDur: number, duration: number, onProgress: (p: number) => void, signal?: AbortSignal): Promise<SilenceResult> {
  const r = await ffmpeg(['-i', path, '-vn', '-af', `silencedetect=noise=${noiseDb}dB:d=${minDur}`, '-f', 'null', '-'], { duration, onProgress, signal })
  const silences: { start: number; end: number }[] = []
  let cur: number | null = null
  for (const line of r.stderr.split('\n')) {
    const s = /silence_start: (-?[\d.]+)/.exec(line)
    if (s) cur = Math.max(0, Number(s[1]))
    const e = /silence_end: ([\d.]+)/.exec(line)
    if (e && cur !== null) {
      silences.push({ start: cur, end: Number(e[1]) })
      cur = null
    }
  }
  if (cur !== null) silences.push({ start: cur, end: duration })
  return { silences }
}

/** Loudness (LUFS momentary) and motion (scene score) curves at `rate` Hz. */
export async function activity(path: string, hasVideo: boolean, hasAudio: boolean, duration: number, onProgress: (p: number) => void, signal?: AbortSignal): Promise<ActivityResult> {
  const rate = 2
  const n = Math.max(1, Math.ceil(duration * rate))
  const loudness = new Array(n).fill(-70)
  const motion = new Array(n).fill(0)
  if (hasAudio) {
    const r = await ffmpeg(['-i', path, '-vn', '-af', 'ebur128=metadata=1,ametadata=print:key=lavfi.r128.M', '-f', 'null', '-'], {
      duration,
      onProgress: (p) => onProgress(hasVideo ? p * 0.5 : p),
      signal
    })
    let t = 0
    for (const line of r.stderr.split('\n')) {
      const pt = /pts_time:([\d.]+)/.exec(line)
      if (pt) t = Number(pt[1])
      const mm = /lavfi\.r128\.M=(-?[\d.]+|-inf)/.exec(line)
      if (mm) {
        const i = Math.min(n - 1, Math.floor(t * rate))
        const v = mm[1] === '-inf' ? -70 : Math.max(-70, Number(mm[1]))
        loudness[i] = Math.max(loudness[i] === -70 ? -70 : loudness[i], v)
      }
    }
  }
  if (hasVideo) {
    const r = await ffmpeg(['-i', path, '-an', '-vf', `fps=${rate * 2},scale=160:-2,select='gte(scene,0)',metadata=print`, '-f', 'null', '-'], {
      duration,
      onProgress: (p) => onProgress(hasAudio ? 0.5 + p * 0.5 : p),
      signal
    })
    let t = 0
    for (const line of r.stderr.split('\n')) {
      const pt = /pts_time:([\d.]+)/.exec(line)
      if (pt) t = Number(pt[1])
      const sc = /lavfi\.scene_score=([\d.]+)/.exec(line)
      if (sc) {
        const i = Math.min(n - 1, Math.floor(t * rate))
        motion[i] = Math.max(motion[i], Number(sc[1]))
      }
    }
  }
  return { rate, loudness, motion }
}
