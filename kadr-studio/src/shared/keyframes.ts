import type { Clip, Easing, Keyframe, KeyframeMap } from './types'
import { uid } from './id'

/** Cubic-bezier timing function (CSS semantics), solved with Newton + bisection. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const derivX = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  let t = x
  for (let i = 0; i < 8; i++) {
    const err = sampleX(t) - x
    if (Math.abs(err) < 1e-6) return sampleY(t)
    const d = derivX(t)
    if (Math.abs(d) < 1e-6) break
    t -= err / d
  }
  let lo = 0
  let hi = 1
  t = x
  for (let i = 0; i < 30; i++) {
    const v = sampleX(t)
    if (Math.abs(v - x) < 1e-6) break
    if (x > v) lo = t
    else hi = t
    t = (lo + hi) / 2
  }
  return sampleY(t)
}

export const EASING_BEZIERS: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1]
}

export function applyEasing(e: Easing, x: number): number {
  if (e === 'hold') return 0
  if (e === 'linear') return x
  const b = typeof e === 'string' ? EASING_BEZIERS[e] : e.bezier
  return cubicBezier(b[0], b[1], b[2], b[3], x)
}

/** Interpolated value of a keyframe list at clip-local time t. */
export function evalKeyframes(kfs: Keyframe[], t: number): number {
  if (kfs.length === 0) return NaN
  if (t <= kfs[0].t) return kfs[0].v
  const last = kfs[kfs.length - 1]
  if (t >= last.t) return last.v
  // binary search
  let lo = 0
  let hi = kfs.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (kfs[mid].t <= t) lo = mid
    else hi = mid
  }
  const a = kfs[lo]
  const b = kfs[hi]
  const span = b.t - a.t
  if (span <= 0) return b.v
  const x = (t - a.t) / span
  return a.v + (b.v - a.v) * applyEasing(a.ease, x)
}

/** Read a (possibly nested) numeric property by dotted path. */
export function getPath(obj: unknown, path: string): unknown {
  let cur: any = obj
  for (const key of path.split('.')) {
    if (cur == null) return undefined
    cur = cur[key]
  }
  return cur
}

export function setPath(obj: any, path: string, value: unknown): void {
  const keys = path.split('.')
  let cur = obj
  for (let i = 0; i < keys.length - 1; i++) {
    if (cur[keys[i]] == null) cur[keys[i]] = {}
    cur = cur[keys[i]]
  }
  cur[keys[keys.length - 1]] = value
}

/**
 * Static value of an animatable parameter. Effect params use the path
 * `effects.<effectId>.<param>`; everything else is a direct property path.
 */
export function staticParam(clip: Clip, path: string): number {
  if (path.startsWith('effects.')) {
    const [, effId, param] = path.split('.')
    const eff = (clip as any).effects?.find((e: any) => e.id === effId)
    return eff ? (eff.params[param] ?? 0) : 0
  }
  const v = getPath(clip, path)
  return typeof v === 'number' ? v : 0
}

export function setStaticParam(clip: Clip, path: string, value: number): void {
  if (path.startsWith('effects.')) {
    const [, effId, param] = path.split('.')
    const eff = (clip as any).effects?.find((e: any) => e.id === effId)
    if (eff) eff.params[param] = value
    return
  }
  setPath(clip, path, value)
}

/** Animated value of a parameter at clip-local time t. */
export function param(clip: Clip, path: string, t: number): number {
  const kfs = clip.keyframes[path]
  if (kfs && kfs.length) return evalKeyframes(kfs, t)
  return staticParam(clip, path)
}

export function hasKeyframes(clip: Clip, path: string): boolean {
  return !!clip.keyframes[path]?.length
}

const KF_EPS = 1e-4

/** Insert or replace a keyframe at time t (mutates the map; use inside immer). */
export function upsertKeyframe(map: KeyframeMap, path: string, t: number, v: number, ease: Easing = 'easeInOut'): Keyframe {
  const list = (map[path] ??= [])
  const existing = list.find((k) => Math.abs(k.t - t) < KF_EPS)
  if (existing) {
    existing.v = v
    return existing
  }
  const kf: Keyframe = { id: uid('k'), t, v, ease }
  list.push(kf)
  list.sort((a, b) => a.t - b.t)
  return kf
}

export function removeKeyframeAt(map: KeyframeMap, path: string, t: number): void {
  const list = map[path]
  if (!list) return
  const i = list.findIndex((k) => Math.abs(k.t - t) < KF_EPS)
  if (i >= 0) list.splice(i, 1)
  if (list.length === 0) delete map[path]
}

export function keyframeAt(clip: Clip, path: string, t: number): Keyframe | undefined {
  return clip.keyframes[path]?.find((k) => Math.abs(k.t - t) < 1e-3)
}

/** Shift/trim keyframes when the clip's head is trimmed by `delta` seconds. */
export function shiftKeyframes(map: KeyframeMap, delta: number): void {
  for (const path of Object.keys(map)) {
    for (const k of map[path]) k.t -= delta
  }
}

/** All distinct keyframe times of a clip (for timeline diamonds). */
export function allKeyframeTimes(clip: Clip): number[] {
  const set = new Set<number>()
  for (const list of Object.values(clip.keyframes)) for (const k of list) set.add(Math.round(k.t * 1000) / 1000)
  return [...set].sort((a, b) => a - b)
}
