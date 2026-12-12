import type { MediaClip, SpeedPoint } from './types'

/**
 * Time remapping for media clips.
 *
 * With a constant speed s, clip-local time t maps to source time in + t*s.
 * With a speed curve (speed ramp), speed is a piecewise-linear function of the
 * normalised clip position p = t / duration; source time is its integral.
 */

export const SPEED_PRESETS: { id: string; name: string; points: SpeedPoint[] }[] = [
  { id: 'montage', name: 'Montage', points: [{ p: 0, s: 1 }, { p: 0.35, s: 1 }, { p: 0.45, s: 3 }, { p: 0.6, s: 0.4 }, { p: 0.75, s: 1 }, { p: 1, s: 1 }] },
  { id: 'hero', name: 'Hero', points: [{ p: 0, s: 1.5 }, { p: 0.4, s: 1.5 }, { p: 0.5, s: 0.25 }, { p: 0.75, s: 0.25 }, { p: 0.85, s: 1.5 }, { p: 1, s: 1.5 }] },
  { id: 'bullet', name: 'Bullet', points: [{ p: 0, s: 2 }, { p: 0.3, s: 2 }, { p: 0.4, s: 0.2 }, { p: 0.7, s: 0.2 }, { p: 0.8, s: 2 }, { p: 1, s: 2 }] },
  { id: 'jumpcut', name: 'Jump cut', points: [{ p: 0, s: 1 }, { p: 0.45, s: 1 }, { p: 0.5, s: 5 }, { p: 0.55, s: 1 }, { p: 1, s: 1 }] },
  { id: 'flashin', name: 'Flash in', points: [{ p: 0, s: 4 }, { p: 0.25, s: 1 }, { p: 1, s: 1 }] },
  { id: 'flashout', name: 'Flash out', points: [{ p: 0, s: 1 }, { p: 0.75, s: 1 }, { p: 1, s: 4 }] },
  { id: 'smooth-slow', name: 'Smooth slow', points: [{ p: 0, s: 1 }, { p: 0.3, s: 0.35 }, { p: 0.7, s: 0.35 }, { p: 1, s: 1 }] }
]

function speedAt(points: SpeedPoint[], p: number): number {
  if (p <= points[0].p) return points[0].s
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    if (p <= b.p) {
      const span = b.p - a.p
      return span <= 0 ? b.s : a.s + (b.s - a.s) * ((p - a.p) / span)
    }
  }
  return points[points.length - 1].s
}

/** Integral of the speed curve from 0 to p (in "normalised source units"). */
function integrate(points: SpeedPoint[], p: number): number {
  let acc = 0
  let prevP = 0
  let prevS = speedAt(points, 0)
  for (const pt of points) {
    if (pt.p <= 0) continue
    const end = Math.min(pt.p, p)
    if (end > prevP) {
      const sEnd = speedAt(points, end)
      acc += ((prevS + sEnd) / 2) * (end - prevP)
      prevP = end
      prevS = sEnd
    }
    if (pt.p >= p) break
  }
  if (p > prevP) {
    const sEnd = speedAt(points, p)
    acc += ((prevS + sEnd) / 2) * (p - prevP)
  }
  return acc
}

/** Average speed factor of a curve (= source length / timeline length). */
export function curveAverage(points: SpeedPoint[]): number {
  return integrate(points, 1)
}

/** Source time (s) shown at clip-local time t. */
export function sourceTime(clip: Pick<MediaClip, 'in' | 'speed' | 'speedCurve' | 'duration' | 'freeze'>, t: number): number {
  if (clip.freeze) return clip.in
  if (clip.speedCurve && clip.speedCurve.length >= 2 && clip.duration > 0) {
    const p = Math.max(0, Math.min(1, t / clip.duration))
    // The curve is scaled by clip.speed so the user can also change the overall speed.
    return clip.in + integrate(clip.speedCurve, p) * clip.duration * clip.speed
  }
  return clip.in + t * clip.speed
}

/** Instantaneous playback rate at clip-local time t. */
export function rateAt(clip: Pick<MediaClip, 'speed' | 'speedCurve' | 'duration' | 'freeze'>, t: number): number {
  if (clip.freeze) return 0
  if (clip.speedCurve && clip.speedCurve.length >= 2 && clip.duration > 0) {
    return speedAt(clip.speedCurve, Math.max(0, Math.min(1, t / clip.duration))) * clip.speed
  }
  return clip.speed
}

/** Source span consumed by the clip (s). */
export function sourceSpan(clip: Pick<MediaClip, 'in' | 'speed' | 'speedCurve' | 'duration' | 'freeze'>): number {
  return sourceTime(clip, clip.duration) - clip.in
}

/** Max instantaneous speed (used to size decoders in export). */
export function maxRate(clip: Pick<MediaClip, 'speed' | 'speedCurve' | 'freeze'>): number {
  if (clip.freeze) return 0
  if (clip.speedCurve?.length) return Math.max(...clip.speedCurve.map((p) => p.s)) * clip.speed
  return clip.speed
}

export { speedAt }
