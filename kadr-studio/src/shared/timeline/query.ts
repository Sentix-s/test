import type { Clip, MediaClip, MediaItem, Project, Track, Transition } from '../types'

export const EPS = 1e-6

export function quantize(t: number, fps: number): number {
  return Math.round(t * fps) / fps
}

export function clipEnd(c: Clip): number {
  return c.start + c.duration
}

export function trackById(p: Project, id: string): Track | undefined {
  return p.tracks.find((t) => t.id === id)
}

export function mediaById(p: Project, id: string): MediaItem | undefined {
  return p.media.find((m) => m.id === id)
}

export function clipsOnTrack(p: Project, trackId: string): Clip[] {
  return Object.values(p.clips)
    .filter((c) => c.trackId === trackId)
    .sort((a, b) => a.start - b.start)
}

export function projectDuration(p: Project): number {
  let end = 0
  for (const c of Object.values(p.clips)) end = Math.max(end, clipEnd(c))
  return end
}

/** The main track: the bottom-most video track. */
export function mainTrack(p: Project): Track | undefined {
  for (let i = p.tracks.length - 1; i >= 0; i--) if (p.tracks[i].kind === 'video') return p.tracks[i]
  return undefined
}

/** Clips whose time range contains `time` (start inclusive, end exclusive). */
export function clipsAt(p: Project, time: number): Clip[] {
  return Object.values(p.clips).filter((c) => time >= c.start - EPS && time < clipEnd(c) - EPS)
}

export function overlaps(a: { start: number; duration: number }, b: { start: number; duration: number }): boolean {
  return a.start < b.start + b.duration - EPS && b.start < a.start + a.duration - EPS
}

export function isFree(p: Project, trackId: string, start: number, duration: number, exclude: Set<string> = new Set()): boolean {
  return !Object.values(p.clips).some((c) => c.trackId === trackId && !exclude.has(c.id) && overlaps(c, { start, duration }))
}

/** Track kinds a clip may live on. */
export function compatibleKinds(clip: Clip, p: Project): Track['kind'][] {
  switch (clip.type) {
    case 'media': {
      const m = mediaById(p, clip.mediaId)
      if (m?.kind === 'audio') return ['audio']
      if (m && !m.hasVideo) return ['audio']
      return ['video', 'audio']
    }
    case 'text':
    case 'sticker':
      return ['text', 'video']
    case 'adjustment':
      return ['effect']
  }
}

export function transitionsForClip(p: Project, clipId: string): Transition[] {
  return p.transitions.filter((t) => t.fromClipId === clipId || t.toClipId === clipId)
}

/** Max timeline duration a media clip can have given its source and in-point. */
export function maxClipDuration(p: Project, clip: MediaClip): number {
  const m = mediaById(p, clip.mediaId)
  if (!m || m.kind === 'image' || clip.freeze) return Number.POSITIVE_INFINITY
  const avail = Math.max(0, m.duration - clip.in)
  if (clip.speedCurve?.length) {
    // average speed of the curve × overall speed
    let acc = 0
    const pts = clip.speedCurve
    for (let i = 1; i < pts.length; i++) acc += ((pts[i - 1].s + pts[i].s) / 2) * (pts[i].p - pts[i - 1].p)
    return avail / Math.max(0.01, acc * clip.speed)
  }
  return avail / Math.max(0.01, clip.speed)
}

/** Snap candidates: clip edges, playhead, markers, zero. */
export function snapPoints(p: Project, exclude: Set<string>, playhead?: number): number[] {
  const pts = [0]
  for (const c of Object.values(p.clips)) {
    if (exclude.has(c.id)) continue
    pts.push(c.start, clipEnd(c))
  }
  for (const m of p.markers) pts.push(m.time)
  if (playhead !== undefined) pts.push(playhead)
  return pts
}

/** Snap a value to the closest candidate within threshold; returns [value, snappedTo|null]. */
export function snapValue(v: number, points: number[], threshold: number): [number, number | null] {
  let best: number | null = null
  let bestD = threshold
  for (const pt of points) {
    const d = Math.abs(pt - v)
    if (d <= bestD) {
      bestD = d
      best = pt
    }
  }
  return best === null ? [v, null] : [best, best]
}

/** Visual tracks in render order (bottom → top). */
export function renderOrder(p: Project): Track[] {
  return [...p.tracks].reverse().filter((t) => t.kind !== 'audio')
}
