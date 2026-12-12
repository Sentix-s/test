/** Thumbnails and waveforms per media path, loaded lazily from the main process. */
import { create } from 'zustand'
import { mediaUrl } from '../lib/media-url'

interface Strip {
  interval: number
  frames: (string | null)[]
}

interface CacheState {
  strips: Record<string, Strip>
  waves: Record<string, { rate: number; peaks: Uint8Array }>
  requestStrip: (path: string, duration: number, isImage: boolean) => void
  requestWave: (path: string) => void
}

const pendingStrip = new Set<string>()
const pendingWave = new Set<string>()

export const useMediaCache = create<CacheState>((set, get) => ({
  strips: {},
  waves: {},
  requestStrip: (path, duration, isImage) => {
    if (pendingStrip.has(path) || get().strips[path]) return
    pendingStrip.add(path)
    const interval = isImage ? 1 : Math.max(1, Math.ceil(duration / 240))
    const count = isImage ? 1 : Math.max(1, Math.ceil(duration / interval))
    set((s) => ({ strips: { ...s.strips, [path]: { interval, frames: new Array(count).fill(null) } } }))
    void window.api.thumbnails(path, duration, isImage).catch(() => {})
  },
  requestWave: (path) => {
    if (pendingWave.has(path) || get().waves[path]) return
    pendingWave.add(path)
    window.api
      .waveform(path)
      .then((w) => set((s) => ({ waves: { ...s.waves, [path]: w } })))
      .catch(() => pendingWave.delete(path))
  }
}))

let pending: { path: string; index: number; file: string }[] = []
let flushScheduled = false

export function initMediaCacheEvents() {
  window.api.onThumb((t) => {
    pending.push(t)
    if (flushScheduled) return
    flushScheduled = true
    setTimeout(() => {
      flushScheduled = false
      const batch = pending
      pending = []
      useMediaCache.setState((s) => {
        const strips = { ...s.strips }
        for (const { path, index, file } of batch) {
          const st = strips[path]
          if (!st) continue
          const frames = st.frames === s.strips[path]?.frames ? [...st.frames] : st.frames
          frames[index] = mediaUrl(file)
          strips[path] = { ...st, frames }
        }
        return { strips }
      })
    }, 120)
  })
}
