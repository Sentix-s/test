/**
 * AI and analysis tools. Each one does real processing:
 *  - captions: Whisper (local, transformers.js) or an OpenAI-compatible API
 *  - scene detection / silence removal / highlights: FFmpeg analysis filters
 *  - smart reframe and motion tracking: pixel analysis of decoded frames
 *  - background removal: MODNet matting → VP9 video with alpha
 *  - upscaling: Swin2SR (images, AI) or Lanczos (video, not AI)
 *  - titles/description: an LLM endpoint configured by the user
 */
import { uid } from '@shared/id'
import { newMediaClip, newProject, newTextClip } from '@shared/project/defaults'
import { sourceSpan, sourceTime } from '@shared/speed'
import { templateStyle, TEXT_TEMPLATES } from '@shared/text/presets'
import * as ops from '@shared/timeline/ops'
import { clipEnd, clipsAt, clipsOnTrack, mainTrack, mediaById, trackById } from '@shared/timeline/query'
import type { Clip, MediaClip, MediaItem, Project, TextClip, WordTiming } from '@shared/types'
import { bakeClip, confirmDiscard, derivedMedia } from '../lib/actions'
import { cancelHandlers, runJob } from '../lib/jobs'
import { edit, getProject, useProject } from '../store/project'
import { useUI } from '../store/ui'
import { groupWords, parseSrt, toSrt } from '@shared/text/srt'
import { cancelAi, matteFrame, transcribeLocal, upscaleImage, type Word } from './client'

const ui = () => useUI.getState()

// ------------------------------------------------------------------ helpers

/** Timeline time at which `clip` shows source time `src` (inverse of the speed mapping). */
export function timelineOf(clip: MediaClip, src: number): number {
  if (clip.freeze) return clip.start
  if (!clip.speedCurve) return clip.start + (src - clip.in) / clip.speed
  let lo = 0
  let hi = clip.duration
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (sourceTime(clip, mid) < src) lo = mid
    else hi = mid
  }
  return clip.start + (lo + hi) / 2
}

export function selectedMediaClips(kind?: 'video' | 'audio'): MediaClip[] {
  const p = getProject()
  return ui()
    .selection.map((id) => p.clips[id])
    .filter((c): c is MediaClip => !!c && c.type === 'media')
    .filter((c) => {
      const m = mediaById(p, c.mediaId)
      if (!m) return false
      if (kind === 'video') return m.hasVideo
      if (kind === 'audio') return m.hasAudio
      return true
    })
}

function requireOne(kind?: 'video' | 'audio'): { clip: MediaClip; media: MediaItem } | null {
  const c = selectedMediaClips(kind)[0]
  if (!c) {
    ui().toast(`Select a ${kind ?? 'media'} clip on the timeline first.`)
    return null
  }
  return { clip: c, media: mediaById(getProject(), c.mediaId)! }
}

/** Runs an AI job whose work happens in the renderer; cancelling terminates the worker. */
function aiJob<T>(label: string, fn: (jobId: string, progress: (p: number, stage?: string) => void, signal: { cancelled: boolean }) => Promise<T>) {
  return runJob(label, async (jobId, progress) => {
    const signal = { cancelled: false }
    cancelHandlers.set(jobId, () => {
      signal.cancelled = true
      cancelAi()
    })
    try {
      return await fn(jobId, progress, signal)
    } finally {
      cancelHandlers.delete(jobId)
    }
  })
}

// ------------------------------------------------------------------ captions

export interface CaptionOptions {
  language: string // 'auto' or ISO code
  model: string
  provider: 'local' | 'api'
  templateId: string
  maxChars: number
  /** Only clips in the selection (else every audible clip on the timeline). */
  selectionOnly: boolean
}

/** Speech → timeline words for the chosen clips. */
async function transcribeClips(clips: MediaClip[], opts: CaptionOptions, jobId: string, progress: (p: number, s?: string) => void, signal: { cancelled: boolean }) {
  const p = getProject()
  const out: Word[] = []
  const lang = opts.language === 'auto' ? null : opts.language
  for (let i = 0; i < clips.length; i++) {
    if (signal.cancelled) throw new Error('cancelled')
    const c = clips[i]
    const m = mediaById(p, c.mediaId)!
    const span = c.freeze ? 0 : sourceSpan(c)
    if (span < 0.3) continue
    const report = (f: number, stage?: string) => progress((i + Math.min(1, f)) / clips.length, stage)
    let words: Word[] = []
    if (opts.provider === 'api') {
      words = await window.api.sttApi(jobId, m.path, c.in, span, lang)
    } else {
      // decode in 10-minute pieces to keep memory bounded
      const PIECE = 600
      for (let off = 0; off < span; off += PIECE) {
        const len = Math.min(PIECE, span - off)
        report(off / span, 'Decoding audio')
        const pcm = await window.api.pcm(m.path, c.in + off, len, 16000)
        const w = await transcribeLocal(pcm, opts.model, lang, (f, stage) => report((off + f * len) / span, stage))
        for (const x of w) words.push({ ...x, start: x.start + off, end: x.end + off })
      }
    }
    for (const w of words) {
      const s = timelineOf(c, c.in + w.start)
      const e = timelineOf(c, c.in + w.end)
      if (e <= c.start || s >= clipEnd(c)) continue
      out.push({ text: w.text, start: Math.max(c.start, s), end: Math.min(clipEnd(c), Math.max(e, s + 0.05)) })
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

export function addCaptionClips(lines: Word[][], templateId: string, trackName = 'Captions') {
  const tpl = TEXT_TEMPLATES.find((t) => t.id === templateId) ?? TEXT_TEMPLATES.find((t) => t.category === 'Captions')!
  const ids: string[] = []
  edit('Add captions', (d) => {
    const track = ops.addTrack(d, 'text', 0, trackName)
    const fps = d.settings.fps
    // captions never extend the timeline past the media they belong to
    const contentEnd = Math.max(0, ...Object.values(d.clips).filter((c) => c.type === 'media').map(clipEnd))
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const start = Math.round(line[0].start * fps) / fps
      const nextStart = lines[i + 1]?.[0].start ?? Infinity
      let end = Math.max(line[line.length - 1].end + 0.15, start + 0.4)
      end = Math.min(end, nextStart)
      if (contentEnd > start + 0.2) end = Math.min(end, contentEnd)
      const dur = Math.max(1 / fps, Math.round((end - start) * fps) / fps)
      const clip = newTextClip(track.id, start, '', dur, templateStyle(tpl))
      if (tpl.y) clip.transform.y = tpl.y * d.settings.height
      clip.isCaption = true
      clip.name = 'Caption'
      clip.wordAnimation = tpl.id === 'cap-karaoke' ? 'highlight' : tpl.id === 'cap-bold' ? 'pop' : 'none'
      const words: WordTiming[] = line.map((w) => ({ text: w.text, start: Math.max(0, w.start - start), end: Math.max(0, Math.min(dur, w.end - start)) }))
      ops.setCaptionWords(clip, words)
      d.clips[clip.id] = clip
      ids.push(clip.id)
    }
  })
  return ids
}

export async function autoCaptions(opts: CaptionOptions) {
  const p = getProject()
  let clips = opts.selectionOnly ? selectedMediaClips('audio') : []
  if (!clips.length) {
    clips = Object.values(p.clips).filter((c): c is MediaClip => {
      if (c.type !== 'media') return false
      const m = mediaById(p, c.mediaId)
      const tr = trackById(p, c.trackId)
      return !!m?.hasAudio && !tr?.muted && c.audio.volume > 0.01 && !c.audio.muted && c.audio.duckRole !== 'music'
    })
  }
  if (!clips.length) return ui().toast('There are no clips with audio to transcribe.')
  const words = await aiJob('Auto captions', (jobId, progress, signal) => transcribeClips(clips, opts, jobId, progress, signal))
  if (!words) return
  if (!words.length) return ui().toast('No speech was recognised.', 'info')
  const ids = addCaptionClips(groupWords(words, opts.maxChars), opts.templateId)
  ui().toast(`Added ${ids.length} captions (${words.length} words).`, 'success')
}

// ------------------------------------------------------------------ SRT

export { groupWords, parseSrt, toSrt }

export function captionClips(p: Project): TextClip[] {
  const all = Object.values(p.clips).filter((c): c is TextClip => c.type === 'text')
  const caps = all.filter((c) => c.isCaption)
  return (caps.length ? caps : all).sort((a, b) => a.start - b.start)
}

export async function exportSrt() {
  const caps = captionClips(getProject())
  if (!caps.length) return ui().toast('There are no captions or text clips to export.')
  const path = await window.api.saveFileDialog(`${getProject().name}.srt`, 'srt', 'SubRip subtitles')
  if (!path) return
  await window.api.writeText(path, toSrt(caps))
  ui().toast(`Exported ${caps.length} captions to SRT`, 'success')
}

export async function importSrt(templateId: string) {
  const path = await window.api.openFileDialog('SubRip subtitles', ['srt'])
  if (!path) return
  const items = parseSrt(await window.api.readText(path))
  if (!items.length) return ui().toast('No subtitles found in that file.', 'error')
  // Word timings are spread evenly inside each subtitle (SRT has none).
  const lines = items.map((it) => {
    const ws = it.text.split(/\s+/).filter(Boolean)
    const step = (it.end - it.start) / ws.length
    return ws.map((w, i) => ({ text: w, start: it.start + i * step, end: it.start + (i + 1) * step }))
  })
  const ids = addCaptionClips(lines, templateId)
  ui().toast(`Imported ${ids.length} subtitles`, 'success')
}

// ------------------------------------------------------------------ scenes

export async function detectScenesAndSplit(threshold = 0.3) {
  const sel = requireOne('video')
  if (!sel) return
  const { clip, media } = sel
  const res = await runJob('Scene detection', (jobId) => window.api.scenes(jobId, media.path, threshold, media.duration))
  if (!res) return
  const span = sourceSpan(clip)
  const cuts = res.cuts.filter((t) => t > clip.in + 0.2 && t < clip.in + span - 0.2).map((t) => timelineOf(clip, t))
  if (!cuts.length) return ui().toast('No scene changes found in this clip.', 'info')
  edit(`Split at ${cuts.length} scene changes`, (d) => {
    let id = clip.id
    for (const t of cuts) {
      const right = ops.splitClip(d, id, t)
      if (right) id = right
    }
  })
  ui().toast(`Split into ${cuts.length + 1} scenes`, 'success')
}

// ------------------------------------------------------------------ silence

export async function removeSilence(noiseDb = -35, minDur = 0.6, padding = 0.12) {
  const sel = requireOne('audio')
  if (!sel) return
  const { clip, media } = sel
  const res = await runJob('Silence detection', (jobId) => window.api.silence(jobId, media.path, noiseDb, minDur, media.duration))
  if (!res) return
  const span = sourceSpan(clip)
  const ranges = res.silences
    .map((s) => ({ start: Math.max(s.start, clip.in) + padding, end: Math.min(s.end, clip.in + span) - padding }))
    .filter((s) => s.end - s.start > 0.1)
    .map((s) => ({ start: timelineOf(clip, s.start), end: timelineOf(clip, s.end) }))
  if (!ranges.length) return ui().toast('No silent parts found.', 'info')
  let removed = 0
  edit(`Remove ${ranges.length} silences`, (d) => {
    // from the end so earlier ranges keep their positions
    for (const r of ranges.reverse()) {
      ops.deleteRange(d, r.start, r.end, [clip.trackId], true)
      removed += r.end - r.start
    }
  })
  ui().toast(`Removed ${ranges.length} pauses (${removed.toFixed(1)} s)`, 'success')
}

// ------------------------------------------------------------------ highlights / auto shorts

interface Segment {
  start: number // source time
  end: number
  score: number
}

/** Rank fixed-length windows by loudness and visual activity (z-scores). */
async function findHighlights(media: MediaItem, from: number, to: number, windowSec: number, count: number): Promise<Segment[] | null> {
  const act = await runJob('Analysing activity', (jobId) => window.api.activity(jobId, media.path, media.hasVideo, media.hasAudio, media.duration))
  if (!act) return null
  const n = Math.max(act.loudness.length, act.motion.length)
  const z = (arr: number[]) => {
    const v = arr.filter((x) => Number.isFinite(x))
    if (!v.length) return arr.map(() => 0)
    const mean = v.reduce((a, b) => a + b, 0) / v.length
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) || 1
    return arr.map((x) => (Number.isFinite(x) ? (x - mean) / sd : -2))
  }
  const L = z(act.loudness.length ? act.loudness : new Array(n).fill(0))
  const M = z(act.motion.length ? act.motion : new Array(n).fill(0))
  const score = Array.from({ length: n }, (_, i) => (L[i] ?? 0) * 0.6 + (M[i] ?? 0) * 0.4)
  const win = Math.max(1, Math.round(windowSec * act.rate))
  const segs: Segment[] = []
  const i0 = Math.floor(from * act.rate)
  const i1 = Math.min(n, Math.floor(to * act.rate))
  // prefix sums for window means
  const pre = [0]
  for (let i = 0; i < n; i++) pre.push(pre[i] + score[i])
  const cand: Segment[] = []
  for (let i = i0; i + win <= i1; i += Math.max(1, Math.round(act.rate / 2))) cand.push({ start: i / act.rate, end: (i + win) / act.rate, score: (pre[i + win] - pre[i]) / win })
  cand.sort((a, b) => b.score - a.score)
  for (const c of cand) {
    if (segs.length >= count) break
    if (segs.some((s) => c.start < s.end + 1 && c.end > s.start - 1)) continue
    segs.push(c)
  }
  return segs.sort((a, b) => a.start - b.start)
}

export async function markHighlights(windowSec = 6, count = 5) {
  const sel = requireOne()
  if (!sel) return
  const { clip, media } = sel
  const segs = await findHighlights(media, clip.in, clip.in + sourceSpan(clip), windowSec, count)
  if (!segs) return
  if (!segs.length) return ui().toast('The clip is too short for highlight detection.')
  const ranked = [...segs].sort((a, b) => b.score - a.score)
  edit('Mark highlights', (d) => {
    for (const s of segs) {
      const rank = ranked.indexOf(s) + 1
      d.markers.push({ id: uid('mk'), time: timelineOf(clip, s.start), label: `Highlight #${rank}`, color: '#ffb020' })
    }
  })
  ui().toast(`Marked ${segs.length} highlights on the ruler`, 'success')
}

/** Build a new vertical project from the best moments of the selected clip. */
export async function autoShort(targetSec = 30, segmentSec = 6, reframe = true) {
  const sel = requireOne('video')
  if (!sel) return
  const { clip, media } = sel
  const segs = await findHighlights(media, clip.in, clip.in + sourceSpan(clip), segmentSec, Math.max(1, Math.round(targetSec / segmentSec)))
  if (!segs?.length) return
  let centers: Float32Array | null = null
  if (reframe && media.hasVideo) centers = await saliencyTrack(media, 0, media.duration, 2)
  if (!(await confirmDiscard())) return
  const p = newProject(`${getProject().name} — short`, { width: 1080, height: 1920, fps: Math.min(60, Math.round(media.fps) || 30), aspect: '9:16' })
  p.media.push({ ...media })
  const main = mainTrack(p)!
  let t = 0
  for (const s of segs) {
    const c = newMediaClip(media, main.id, t, s.end - s.start)
    c.in = s.start
    if (centers) applyReframe(p, c, media, centers, 2)
    p.clips[c.id] = c
    t += c.duration
  }
  useProject.getState().load(p, null)
  ui().set({ time: 0, selection: [] })
  ui().toast(`Created a ${t.toFixed(0)} s vertical short from ${segs.length} highlights. Save it with Ctrl+S.`, 'success')
}

// ------------------------------------------------------------------ smart reframe

/**
 * Horizontal centre of interest per sample (0..1 of source width), from
 * motion energy, local contrast, skin-tone likelihood and a centre prior,
 * then temporally smoothed.
 */
async function saliencyTrack(media: MediaItem, from: number, dur: number, fps: number): Promise<Float32Array | null> {
  const W = 96
  const H = Math.max(2, Math.round((W * media.height) / Math.max(1, media.width)) & ~1)
  const raw = await runJob('Analysing framing', (jobId) => window.api.rawFrames(jobId, media.path, from, dur, fps, W, H, false))
  if (!raw) return null
  const frame = W * H * 3
  const n = Math.floor(raw.length / frame)
  const xs = new Float32Array(n)
  let prev: Uint8Array | null = null
  const colW = new Float32Array(W)
  for (let f = 0; f < n; f++) {
    const fr = raw.subarray(f * frame, (f + 1) * frame)
    colW.fill(0)
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = (y * W + x) * 3
        const r = fr[i]
        const g = fr[i + 1]
        const b = fr[i + 2]
        const lum = 0.299 * r + 0.587 * g + 0.114 * b
        const lumR = 0.299 * fr[i + 3] + 0.587 * fr[i + 4] + 0.114 * fr[i + 5]
        const lumD = 0.299 * fr[i + W * 3] + 0.587 * fr[i + W * 3 + 1] + 0.114 * fr[i + W * 3 + 2]
        const contrast = Math.abs(lum - lumR) + Math.abs(lum - lumD)
        const motion = prev ? Math.abs(r - prev[i]) + Math.abs(g - prev[i + 1]) + Math.abs(b - prev[i + 2]) : 0
        // skin: r > g > b with moderate chroma (simple RGB rule)
        const skin = r > 95 && g > 40 && b > 20 && r > g && r > b && r - Math.min(g, b) > 15 && Math.abs(r - g) > 15 ? 1 : 0
        colW[x] += contrast * 0.5 + motion * 1.2 + skin * 60
      }
    }
    let sum = 0
    let wx = 0
    for (let x = 0; x < W; x++) {
      const prior = 1 - 0.5 * Math.abs(x / W - 0.5) // mild centre bias
      const w = colW[x] * prior
      sum += w
      wx += w * (x + 0.5)
    }
    xs[f] = sum > 0 ? wx / sum / W : 0.5
    prev = fr
  }
  // smooth: two-pass exponential (forward + backward) for a steady "camera"
  const a = 0.25
  for (let i = 1; i < n; i++) xs[i] = xs[i - 1] + a * (xs[i] - xs[i - 1])
  for (let i = n - 2; i >= 0; i--) xs[i] = xs[i + 1] + a * (xs[i] - xs[i + 1])
  return xs
}

/** Fill the frame (cover) and pan with keyframes on transform.x so the subject stays centred. */
function applyReframe(p: Project, c: MediaClip, media: MediaItem, centers: Float32Array, fps: number) {
  const W = p.settings.width
  const H = p.settings.height
  const contain = Math.min(W / media.width, H / media.height)
  const cover = Math.max(W / media.width, H / media.height)
  c.transform.scale = cover / contain
  const dispW = media.width * cover
  const maxX = Math.max(0, (dispW - W) / 2)
  c.keyframes['transform.x'] = []
  const step = 1 / fps
  let lastV = Infinity
  for (let t = 0; t <= c.duration + 1e-6; t += step) {
    const src = sourceTime(c, Math.min(t, c.duration))
    const i = Math.max(0, Math.min(centers.length - 1, Math.round(src * fps)))
    const x = Math.max(-maxX, Math.min(maxX, -(centers[i] - 0.5) * dispW))
    if (Math.abs(x - lastV) < 2 && t > 0 && t < c.duration - step) continue // skip redundant keys
    c.keyframes['transform.x'].push({ id: uid('k'), t: Math.round(t * 1000) / 1000, v: Math.round(x), ease: 'easeInOut' })
    lastV = x
  }
  c.transform.x = c.keyframes['transform.x'][0]?.v ?? 0
}

export async function smartReframe() {
  const sel = requireOne('video')
  if (!sel) return
  const { clip, media } = sel
  const p = getProject()
  const projAspect = p.settings.width / p.settings.height
  const srcAspect = media.width / Math.max(1, media.height)
  if (srcAspect <= projAspect + 0.01) return ui().toast('Smart reframe pans horizontally: set a narrower project aspect (e.g. 9:16 in Project settings) than the clip.')
  const span = sourceSpan(clip)
  const centers = await saliencyTrack(media, 0, Math.min(media.duration, clip.in + span + 1), 4)
  if (!centers) return
  edit('Smart reframe', (d) => applyReframe(d, d.clips[clip.id] as MediaClip, media, centers, 4))
  ui().toast('Reframed: the clip now pans to follow the subject (keyframes on Position X).', 'success')
}

// ------------------------------------------------------------------ motion tracking

/**
 * Attach the selected text/sticker to a point in the video under it by
 * block matching (SAD) on grayscale frames; writes position keyframes.
 */
export async function trackMotion() {
  const p = getProject()
  const overlay = ui()
    .selection.map((id) => p.clips[id])
    .find((c): c is Exclude<Clip, MediaClip> => !!c && (c.type === 'text' || c.type === 'sticker'))
  if (!overlay || overlay.type === 'adjustment') return ui().toast('Select a text or sticker clip placed over a video to track.')
  const video = clipsAt(p, overlay.start + 0.01).find((c): c is MediaClip => c.type === 'media' && !!mediaById(p, c.mediaId)?.hasVideo && c.trackId !== overlay.trackId)
  if (!video) return ui().toast('There is no video under the selected clip to track.')
  const media = mediaById(p, video.mediaId)!
  const t0 = Math.max(overlay.start, video.start)
  const t1 = Math.min(clipEnd(overlay), clipEnd(video))
  if (t1 - t0 < 0.2) return ui().toast('The overlay and the video overlap too briefly to track.')
  const FPS = 15
  const AW = 320
  const AH = Math.max(2, Math.round((AW * media.height) / Math.max(1, media.width)) & ~1)
  const srcFrom = sourceTime(video, t0 - video.start)
  const srcTo = sourceTime(video, t1 - video.start)
  const raw = await runJob('Motion tracking', (jobId) => window.api.rawFrames(jobId, media.path, srcFrom, Math.max(0.1, srcTo - srcFrom), FPS, AW, AH, true))
  if (!raw) return
  const n = Math.floor(raw.length / (AW * AH))
  if (n < 2) return ui().toast('Not enough frames to track.')

  // comp position of the overlay → source pixel coordinates of the video
  const W = p.settings.width
  const H = p.settings.height
  const vt = video.transform
  const fit = Math.min(W / media.width, H / media.height) * vt.scale
  const rot = (vt.rotation * Math.PI) / 180
  const toSrc = (cx: number, cy: number) => {
    const dx = cx - (W / 2 + vt.x)
    const dy = cy - (H / 2 + vt.y)
    const lx = (Math.cos(-rot) * dx - Math.sin(-rot) * dy) / (fit * vt.scaleX)
    const ly = (Math.sin(-rot) * dx + Math.cos(-rot) * dy) / (fit * vt.scaleY)
    return [lx + media.width / 2, ly + media.height / 2]
  }
  const ox = overlay.transform.x
  const oy = overlay.transform.y
  const [sx, sy] = toSrc(W / 2 + ox, H / 2 + oy)
  const k = AW / media.width
  let px = sx * k
  let py = sy * k
  if (px < 0 || py < 0 || px >= AW || py >= AH) return ui().toast('Move the overlay onto the object you want to follow, then track again.')

  const R = 12 // template half-size
  const S = 14 // search radius per frame
  const frame = (f: number) => raw.subarray(f * AW * AH, (f + 1) * AW * AH)
  const tpl = new Float32Array((2 * R + 1) ** 2)
  const grab = (img: Uint8Array, cx: number, cy: number, out: Float32Array) => {
    let i = 0
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const xx = Math.max(0, Math.min(AW - 1, Math.round(cx + x)))
        const yy = Math.max(0, Math.min(AH - 1, Math.round(cy + y)))
        out[i++] = img[yy * AW + xx]
      }
  }
  grab(frame(0), px, py, tpl)
  const pts: [number, number][] = [[px, py]]
  const cur = new Float32Array(tpl.length)
  for (let f = 1; f < n; f++) {
    const img = frame(f)
    let best = Infinity
    let bx = px
    let by = py
    for (let dy = -S; dy <= S; dy++) {
      for (let dx = -S; dx <= S; dx++) {
        const cx = Math.round(px + dx)
        const cy = Math.round(py + dy)
        if (cx - R < 0 || cy - R < 0 || cx + R >= AW || cy + R >= AH) continue
        let sad = 0
        let i = 0
        for (let y = -R; y <= R && sad < best; y++) {
          const row = (cy + y) * AW
          for (let x = -R; x <= R; x++) sad += Math.abs(img[row + cx + x] - tpl[i++])
        }
        if (sad < best) {
          best = sad
          bx = cx
          by = cy
        }
      }
    }
    px = bx
    py = by
    pts.push([px, py])
    // adapt the template slowly to handle gradual appearance changes
    grab(img, px, py, cur)
    for (let i = 0; i < tpl.length; i++) tpl[i] = tpl[i] * 0.85 + cur[i] * 0.15
  }
  // source-pixel deltas → comp-space deltas
  edit('Track motion', (d) => {
    const c = d.clips[overlay.id] as TextClip
    c.keyframes['transform.x'] = []
    c.keyframes['transform.y'] = []
    for (let f = 0; f < pts.length; f++) {
      const ddx = (pts[f][0] - pts[0][0]) / k
      const ddy = (pts[f][1] - pts[0][1]) / k
      const cx = (Math.cos(rot) * ddx * vt.scaleX - Math.sin(rot) * ddy * vt.scaleY) * fit
      const cy = (Math.sin(rot) * ddx * vt.scaleX + Math.cos(rot) * ddy * vt.scaleY) * fit
      // frame f is at source time srcFrom + f/FPS → timeline
      const tl = timelineOf(video, srcFrom + f / FPS) - c.start
      if (tl < 0 || tl > c.duration) continue
      const t = Math.round(tl * 1000) / 1000
      c.keyframes['transform.x'].push({ id: uid('k'), t, v: ox + cx, ease: 'linear' })
      c.keyframes['transform.y'].push({ id: uid('k'), t, v: oy + cy, ease: 'linear' })
    }
  })
  ui().toast(`Tracked ${pts.length} frames — position keyframes added to "${overlay.name}".`, 'success')
}

// ------------------------------------------------------------------ background removal

export async function removeBackground() {
  const sel = requireOne('video')
  if (!sel) return
  const { clip, media } = sel
  const gen = await window.api.generatedDir()
  const base = `${media.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_')}-${uid('bg').slice(-6)}`
  if (media.kind === 'image') {
    const out = await aiJob('Remove background', async (_jobId, progress) => {
      const matte = await matteFrame(media.path, (f, s) => progress(f, s))
      return composeImageAlpha(media.path, matte, `${gen}/${base}.png`)
    })
    if (!out) return
    const item = await derivedMedia(media, out, 'no background', 'matte')
    edit('Remove background', (d) => {
      d.media.push(item)
      const c = d.clips[clip.id] as MediaClip
      c.mediaId = item.id
      c.name = item.name
    })
    return
  }
  const span = sourceSpan(clip)
  const fps = Math.min(30, Math.round(media.fps) || 30)
  const frames = Math.ceil(span * fps)
  if (frames > 30 * 120) return ui().toast('Background removal is limited to 2 minutes per clip; split the clip first.')
  const out = await aiJob('Remove background', async (jobId, progress, signal) => {
    const tmp = await window.api.tempDir('matte')
    const h = Math.min(720, media.height) & ~1
    try {
      progress(0, 'Extracting frames')
      await window.api.runFfmpeg(jobId, ['-y', '-ss', clip.in.toFixed(3), '-t', span.toFixed(3), '-i', media.path, '-an', '-vf', `fps=${fps},scale=-2:${h}`, `${tmp}/f%06d.png`])
      const files = (await window.api.listDir(tmp)).filter((f) => f.startsWith('f'))
      for (let i = 0; i < files.length; i++) {
        if (signal.cancelled) throw new Error('cancelled')
        const png = await matteFrame(`${tmp}/${files[i]}`, (f, s) => progress((i + f) / files.length, s))
        await window.api.writeBinary(`${tmp}/m${files[i].slice(1)}`, png)
        progress((i + 1) / files.length, `Matting frame ${i + 1} / ${files.length}`)
      }
      progress(1, 'Encoding video with alpha')
      const outPath = `${gen}/${base}.webm`
      await window.api.runFfmpeg(jobId, [
        '-y',
        '-ss', clip.in.toFixed(3), '-t', span.toFixed(3), '-i', media.path,
        '-framerate', String(fps), '-i', `${tmp}/m%06d.png`,
        '-filter_complex', `[0:v]fps=${fps},scale=-2:${h},format=rgba[v];[1:v]format=gray[m];[v][m]alphamerge,format=yuva420p[o]`,
        '-map', '[o]', '-map', '0:a?',
        '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '28', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-auto-alt-ref', '0',
        '-c:a', 'libopus', '-b:a', '160k', '-shortest',
        outPath
      ])
      return outPath
    } finally {
      await window.api.removeTemp(tmp)
    }
  })
  if (!out) return
  const item = await derivedMedia(media, out, 'no background', 'matte')
  item.hasAlpha = true
  edit('Remove background', (d) => {
    d.media.push(item)
    const c = d.clips[clip.id] as MediaClip
    c.mediaId = item.id
    c.in = 0
    c.name = item.name
  })
  ui().toast('Background removed — the clip now has transparency.', 'success')
}

async function composeImageAlpha(srcPath: string, mattePng: ArrayBuffer, outPath: string) {
  const src = await createImageBitmap(await (await fetch(`media://file/${encodeURIComponent(srcPath)}`)).blob())
  const matte = await createImageBitmap(new Blob([mattePng], { type: 'image/png' }))
  const c = new OffscreenCanvas(src.width, src.height)
  const g = c.getContext('2d')!
  g.drawImage(matte, 0, 0, src.width, src.height)
  const m = g.getImageData(0, 0, src.width, src.height)
  g.clearRect(0, 0, src.width, src.height)
  g.drawImage(src, 0, 0)
  const img = g.getImageData(0, 0, src.width, src.height)
  for (let i = 0; i < img.data.length; i += 4) img.data[i + 3] = Math.round((img.data[i + 3] * m.data[i]) / 255)
  g.putImageData(img, 0, 0)
  const blob = await c.convertToBlob({ type: 'image/png' })
  await window.api.writeBinary(outPath, await blob.arrayBuffer())
  return outPath
}

// ------------------------------------------------------------------ upscaling

export async function upscaleSelected() {
  const sel = requireOne('video')
  if (!sel) return
  const { clip, media } = sel
  if (media.kind === 'image') {
    if (media.width * media.height > 1600 * 1600) return ui().toast('AI upscaling is limited to images up to 1600×1600 px.')
    const gen = await window.api.generatedDir()
    const outPath = `${gen}/${media.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_')}-x2-${uid('u').slice(-6)}.png`
    const out = await aiJob('AI upscale ×2', async (_j, progress) => {
      const png = await upscaleImage(media.path, (f, s) => progress(f, s))
      await window.api.writeBinary(outPath, png)
      return outPath
    })
    if (!out) return
    const item = await derivedMedia(media, out, 'upscaled ×2', 'upscale-ai')
    edit('AI upscale', (d) => {
      d.media.push(item)
      const c = d.clips[clip.id] as MediaClip
      c.mediaId = item.id
      c.name = item.name
    })
    ui().toast(`Upscaled to ${item.width}×${item.height} with Swin2SR`, 'success')
    return
  }
  // Video: honest non-AI upscale (Lanczos + light sharpening) via the bake pipeline.
  await bakeClip(clip.id, { op: 'upscale', factor: 2 }, 'Upscale ×2 (Lanczos)')
}

// ------------------------------------------------------------------ LLM: titles & description

export interface TitleResult {
  titles: string[]
  description: string
  hashtags: string[]
}

export async function generateTitles(language: string): Promise<TitleResult | null> {
  const caps = captionClips(getProject())
  const transcript = caps.map((c) => c.text).join(' ').slice(0, 12000)
  if (!transcript.trim()) {
    ui().toast('Generate captions first (or add text clips): titles are written from the transcript.')
    return null
  }
  const lang = language === 'auto' ? 'the same language as the transcript' : language
  const res = await runJob(
    'Generating titles',
    async () =>
      window.api.chat(
        [
          {
            role: 'system',
            content:
              'You write titles and descriptions for short social videos. Reply with JSON only: {"titles": [5 strings, each under 70 characters], "description": "2-4 sentences", "hashtags": [5-8 strings without #]}.'
          },
          { role: 'user', content: `Write in ${lang}. Transcript of the video:\n\n${transcript}` }
        ],
        { json: true }
      ),
    false
  )
  if (!res) return null
  try {
    const json = JSON.parse(res.slice(res.indexOf('{'), res.lastIndexOf('}') + 1))
    return {
      titles: (json.titles ?? []).map(String).slice(0, 8),
      description: String(json.description ?? ''),
      hashtags: (json.hashtags ?? []).map((h: unknown) => String(h).replace(/^#/, ''))
    }
  } catch {
    ui().toast('The language model returned an unexpected answer; try again or use another model.', 'error')
    return null
  }
}

export { clipsOnTrack }
