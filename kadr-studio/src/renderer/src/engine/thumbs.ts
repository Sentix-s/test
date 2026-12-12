/**
 * Filter / effect preview thumbnails rendered with a small offscreen
 * compositor so every thumbnail shows the real GPU result.
 */
import { newMediaClip, newProject } from '@shared/project/defaults'
import type { EffectInstance, MediaItem, Project } from '@shared/types'
import { Compositor, type FrameProvider } from './compositor'

let comp: Compositor | null = null
let sample: ImageBitmap | null = null
let sampleKey = ''

function sampleImage(): ImageBitmap | Promise<ImageBitmap> {
  if (sample) return sample
  const c = new OffscreenCanvas(320, 180)
  const g = c.getContext('2d')!
  // sky
  const sky = g.createLinearGradient(0, 0, 0, 110)
  sky.addColorStop(0, '#3f7fd1')
  sky.addColorStop(1, '#f2b38a')
  g.fillStyle = sky
  g.fillRect(0, 0, 320, 180)
  // sun
  g.fillStyle = '#ffe9a8'
  g.beginPath()
  g.arc(235, 82, 22, 0, Math.PI * 2)
  g.fill()
  // hills
  g.fillStyle = '#3d6b3a'
  g.beginPath()
  g.moveTo(0, 120)
  g.quadraticCurveTo(80, 80, 170, 118)
  g.quadraticCurveTo(250, 140, 320, 105)
  g.lineTo(320, 180)
  g.lineTo(0, 180)
  g.fill()
  g.fillStyle = '#25472a'
  g.beginPath()
  g.moveTo(0, 150)
  g.quadraticCurveTo(120, 120, 320, 160)
  g.lineTo(320, 180)
  g.lineTo(0, 180)
  g.fill()
  // a skin-tone figure
  g.fillStyle = '#e0a27a'
  g.beginPath()
  g.arc(70, 120, 13, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#c0392b'
  g.fillRect(56, 133, 28, 40)
  return createImageBitmap(c).then((b) => (sample = b))
}

export async function setThumbSource(bitmap: ImageBitmap | null, key: string) {
  if (key === sampleKey) return
  sampleKey = key
  sample = bitmap
}

export async function renderThumb(opts: { filter?: string; effect?: EffectInstance; width?: number }): Promise<string> {
  const W = opts.width ?? 160
  const H = Math.round((W * 9) / 16)
  const img = await sampleImage()
  if (!comp) comp = new Compositor(new OffscreenCanvas(W, H))
  const media: MediaItem = {
    id: 'sample',
    kind: 'image',
    name: 'sample',
    path: '',
    size: 0,
    mtimeMs: 0,
    duration: 0,
    width: img.width,
    height: img.height,
    fps: 30,
    hasAudio: false,
    hasVideo: true,
    hasAlpha: false,
    addedAt: 0
  }
  const p: Project = newProject('thumb', { width: W, height: H, background: '#000000' })
  p.media.push(media)
  const clip = newMediaClip(media, p.tracks[0].id, 0, 1)
  clip.transform.scale = Math.max(W / img.width, H / img.height) / Math.min(W / img.width, H / img.height)
  if (opts.filter) clip.filter = { presetId: opts.filter, intensity: 1 }
  if (opts.effect) clip.effects = [opts.effect]
  p.clips[clip.id] = clip
  const provider: FrameProvider = {
    frame: () => ({ kind: 'element', source: img, width: img.width, height: img.height, key: sampleKey || 'sample' }),
    sticker: () => null
  }
  const target = comp.render(p, 0.5, provider, { scale: 1 })
  const rgba = comp.readRgba(target)
  const c = new OffscreenCanvas(W, H)
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), W, H), 0, 0)
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.82 })
  return URL.createObjectURL(blob)
}

// ------------------------------------------------------------------ queued, cached thumbnails

const thumbCache = new Map<string, string>()
const listeners = new Map<string, Set<(url: string) => void>>()
const queue: { key: string; opts: Parameters<typeof renderThumb>[0] }[] = []
let running = false

async function pump() {
  if (running) return
  running = true
  while (queue.length) {
    const job = queue.shift()!
    if (thumbCache.has(job.key)) continue
    try {
      const url = await renderThumb(job.opts)
      thumbCache.set(job.key, url)
      for (const l of listeners.get(job.key) ?? []) l(url)
    } catch (e) {
      console.warn('thumbnail failed', job.key, e)
      thumbCache.set(job.key, '')
    }
    // yield to the UI between thumbnails
    await new Promise((r) => setTimeout(r, 0))
  }
  running = false
}

/** Request a thumbnail; `cb` is called when it is ready (immediately if cached). */
export function requestThumb(key: string, opts: Parameters<typeof renderThumb>[0], cb: (url: string) => void): () => void {
  const hit = thumbCache.get(key)
  if (hit !== undefined) {
    cb(hit)
    return () => {}
  }
  let set = listeners.get(key)
  if (!set) listeners.set(key, (set = new Set()))
  set.add(cb)
  if (!queue.some((q) => q.key === key)) queue.push({ key, opts })
  void pump()
  return () => set!.delete(cb)
}

/** Forget cached thumbnails (e.g. after a user preset changed). */
export function invalidateThumb(key: string) {
  const u = thumbCache.get(key)
  if (u) URL.revokeObjectURL(u)
  thumbCache.delete(key)
}
