/**
 * Preview frame source: one <video> element per visible clip (a media file
 * can be on screen several times at different times), kept in sync with the
 * master clock. Images are decoded once per media item.
 */
import { rateAt, sourceTime } from '@shared/speed'
import { clipEnd } from '@shared/timeline/query'
import type { MediaClip, MediaItem, Project } from '@shared/types'
import type { FrameData, FrameProvider } from '../compositor'
import { mediaUrl, previewPath } from '../../lib/media-url'
import { stickerBitmap } from './stickers'

interface VEntry {
  el: HTMLVideoElement
  url: string
  clipId: string
  ready: boolean
  seeking: boolean
  lastSeekTarget: number
  lastUsed: number
}

const PRELOAD_AHEAD = 2.5
const MAX_ELEMENTS = 24

export class PreviewProvider implements FrameProvider {
  private videos = new Map<string, VEntry>()
  private images = new Map<string, { img: HTMLImageElement; ok: boolean }>()
  private stickers = new Map<string, ImageBitmap>()
  private tick = 0
  useProxies = false
  /** Called whenever a new frame becomes available (re-render when paused). */
  onFrame: () => void = () => {}

  frame(clip: MediaClip, media: MediaItem, st: number): FrameData | null {
    if (media.kind === 'image') {
      let e = this.images.get(media.id)
      const url = mediaUrl(media.path)
      if (!e || e.img.dataset.url !== url) {
        const img = new Image()
        img.dataset.url = url
        img.decoding = 'async'
        img.crossOrigin = 'anonymous' // media:// is another origin; keep WebGL uploads untainted
        e = { img, ok: false }
        this.images.set(media.id, e)
        const entry = e
        img.onload = () => {
          entry.ok = true
          this.onFrame()
        }
        img.src = url
      }
      if (!e.ok) return null
      return { kind: 'element', source: e.img, width: e.img.naturalWidth, height: e.img.naturalHeight, key: e.img.dataset.url }
    }
    const v = this.videos.get(clip.id)
    if (!v || v.el.readyState < 2 || !v.el.videoWidth) return null
    v.lastUsed = this.tick
    return { kind: 'element', source: v.el, width: v.el.videoWidth, height: v.el.videoHeight }
  }

  sticker(id: string): ImageBitmap | null {
    const b = this.stickers.get(id)
    if (b) return b
    const p = stickerBitmap(id)
    p?.then((bmp) => {
      this.stickers.set(id, bmp)
      this.onFrame()
    })
    return null
  }

  private ensure(clip: MediaClip, media: MediaItem): VEntry {
    const url = mediaUrl(previewPath(media, this.useProxies))
    let v = this.videos.get(clip.id)
    if (v && v.url !== url) {
      this.drop(clip.id)
      v = undefined
    }
    if (!v) {
      const el = document.createElement('video')
      el.muted = true
      el.playsInline = true
      el.preload = 'auto'
      el.crossOrigin = 'anonymous'
      el.disablePictureInPicture = true
      const entry: VEntry = { el, url, clipId: clip.id, ready: false, seeking: false, lastSeekTarget: -1, lastUsed: this.tick }
      el.addEventListener('loadeddata', () => {
        entry.ready = true
        this.onFrame()
      })
      el.addEventListener('seeked', () => {
        entry.seeking = false
        this.onFrame()
      })
      el.addEventListener('error', () => {
        entry.ready = false
      })
      const cb = () => {
        this.onFrame()
        if (this.videos.get(clip.id) === entry) (el as any).requestVideoFrameCallback?.(cb)
      }
      ;(el as any).requestVideoFrameCallback?.(cb)
      el.src = url
      v = entry
      this.videos.set(clip.id, v)
    }
    return v
  }

  private drop(id: string) {
    const v = this.videos.get(id)
    if (!v) return
    v.el.pause()
    v.el.removeAttribute('src')
    v.el.load()
    this.videos.delete(id)
  }

  private seek(v: VEntry, t: number) {
    if (Math.abs(v.lastSeekTarget - t) < 1e-4 && v.seeking) return
    v.lastSeekTarget = t
    v.seeking = true
    const el = v.el as HTMLVideoElement & { fastSeek?: (t: number) => void }
    el.currentTime = t
  }

  /**
   * Bring elements in line with the timeline at `time`. While playing the
   * elements run freely and are only re-seeked on drift.
   */
  sync(project: Project, time: number, playing: boolean, exact: boolean) {
    this.tick++
    const media = new Map(project.media.map((m) => [m.id, m]))
    const wanted = new Set<string>()
    const fps = project.settings.fps
    for (const c of Object.values(project.clips)) {
      if (c.type !== 'media') continue
      const m = media.get(c.mediaId)
      if (!m || m.kind !== 'video' || m.missing) continue
      const track = project.tracks.find((t) => t.id === c.trackId)
      if (!track || track.kind !== 'video' || track.hidden) continue
      // active (with transition handles) or starting soon
      const handle = project.transitions.some((x) => x.fromClipId === c.id || x.toClipId === c.id) ? 2 : 0
      const active = time >= c.start - handle && time < clipEnd(c) + handle
      const soon = playing && c.start > time && c.start - time < PRELOAD_AHEAD
      if (!active && !soon) continue
      wanted.add(c.id)
      const v = this.ensure(c, m)
      if (!v.ready) continue
      const local = Math.max(-handle, time - c.start)
      let st = sourceTime(c, Math.max(0, Math.min(c.duration, local)))
      if (local > c.duration) st += (local - c.duration) * c.speed
      if (local < 0) st = Math.max(0, st + local * c.speed)
      st = Math.min(Math.max(0, st), Math.max(0, m.duration - 0.04))
      if (soon && !active) {
        if (Math.abs(v.el.currentTime - st) > 0.05 && !v.seeking) this.seek(v, st)
        if (!v.el.paused) v.el.pause()
        continue
      }
      const rate = rateAt(c, Math.max(0, local))
      if (playing && !c.freeze && rate > 0.0626 && rate <= 16) {
        if (Math.abs(v.el.playbackRate - rate) > 1e-3) v.el.playbackRate = rate
        const drift = Math.abs(v.el.currentTime - st)
        if (drift > 0.25 + 0.05 * rate && !v.seeking) this.seek(v, st)
        if (v.el.paused && !v.seeking) void v.el.play().catch(() => {})
      } else {
        if (!v.el.paused) v.el.pause()
        const tol = exact ? 0.5 / fps : 1.5 / fps
        if (Math.abs(v.el.currentTime - st) > tol) {
          if (!v.seeking || Math.abs(v.lastSeekTarget - st) > tol) this.seek(v, st)
        }
      }
    }
    // pause / evict elements no longer needed
    for (const [id, v] of this.videos) {
      if (!wanted.has(id)) {
        if (!v.el.paused) v.el.pause()
        if (this.tick - v.lastUsed > 120 || this.videos.size > MAX_ELEMENTS || !project.clips[id]) this.drop(id)
      }
    }
  }

  /** True while any wanted element is still seeking (preview may be stale). */
  get busy(): boolean {
    for (const v of this.videos.values()) if (v.seeking) return true
    return false
  }

  pauseAll() {
    for (const v of this.videos.values()) v.el.pause()
  }

  dispose() {
    for (const id of [...this.videos.keys()]) this.drop(id)
  }
}
