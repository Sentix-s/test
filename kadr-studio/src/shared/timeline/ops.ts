/**
 * Timeline engine: pure editing operations. Every function mutates the given
 * project draft (call them inside an immer `produce`) and keeps the model
 * consistent: no overlaps on a track, transitions only between adjacent clips,
 * keyframes / word timings / speed curves split correctly.
 */
import { current, isDraft } from 'immer'
import { uid } from '../id'
import { evalKeyframes, shiftKeyframes } from '../keyframes'
import { newTrack } from '../project/defaults'
import { sourceTime } from '../speed'
import type { Clip, Keyframe, MediaClip, Project, SpeedPoint, TextClip, Track, TrackKind, Transition } from '../types'
import {
  EPS,
  clipEnd,
  clipsOnTrack,
  compatibleKinds,
  isFree,
  mainTrack,
  maxClipDuration,
  mediaById,
  overlaps,
  quantize,
  trackById
} from './query'

const MIN_DUR = 1 / 120

/** Deep copy that also works on immer drafts. */
export function clone<T>(x: T): T {
  return structuredClone(isDraft(x) ? current(x as any) : x) as T
}

function q(p: Project, t: number) {
  return quantize(t, p.settings.fps)
}

// ---------------------------------------------------------------- tracks

export function addTrack(p: Project, kind: TrackKind, index?: number, name?: string): Track {
  const count = p.tracks.filter((t) => t.kind === kind).length
  const label = { video: 'Video', audio: 'Audio', text: 'Text', effect: 'Effects' }[kind]
  const t = newTrack(kind, name ?? `${label} ${count + 1}`)
  if (index === undefined) {
    // Visual tracks go above existing visual tracks, audio tracks at the bottom.
    if (kind === 'audio') p.tracks.push(t)
    else p.tracks.unshift(t)
  } else p.tracks.splice(index, 0, t)
  return t
}

export function removeTrack(p: Project, trackId: string): void {
  for (const c of Object.values(p.clips)) if (c.trackId === trackId) deleteClipRaw(p, c.id)
  p.tracks = p.tracks.filter((t) => t.id !== trackId)
}

export function moveTrack(p: Project, trackId: string, toIndex: number): void {
  const i = p.tracks.findIndex((t) => t.id === trackId)
  if (i < 0) return
  const [t] = p.tracks.splice(i, 1)
  p.tracks.splice(Math.max(0, Math.min(p.tracks.length, toIndex)), 0, t)
}

/** Remove tracks that hold no clips (keeps at least one video and one audio track). */
export function pruneEmptyTracks(p: Project): void {
  const used = new Set(Object.values(p.clips).map((c) => c.trackId))
  const main = mainTrack(p)
  p.tracks = p.tracks.filter((t) => {
    if (used.has(t.id) || t.id === main?.id) return true
    if (t.kind === 'audio' && p.tracks.filter((x) => x.kind === 'audio').length === 1) return true
    return false
  })
}

/** Find a track of `kind` where [start, start+dur) is free, creating one if needed. */
export function findFreeTrack(p: Project, kind: TrackKind, start: number, duration: number, exclude: Set<string> = new Set(), preferId?: string): Track {
  if (preferId) {
    const pref = trackById(p, preferId)
    if (pref && pref.kind === kind && !pref.locked && isFree(p, pref.id, start, duration, exclude)) return pref
  }
  const candidates = p.tracks.filter((t) => t.kind === kind && !t.locked)
  // For visual tracks prefer the lowest one (bottom of list) – it is closest to the main track.
  const ordered = kind === 'audio' ? candidates : [...candidates].reverse()
  for (const t of ordered) if (isFree(p, t.id, start, duration, exclude)) return t
  return addTrack(p, kind)
}

// ---------------------------------------------------------------- clips

export function insertClip(p: Project, clip: Clip, opts: { ripple?: boolean } = {}): Clip {
  clip.start = Math.max(0, q(p, clip.start))
  clip.duration = Math.max(MIN_DUR, q(p, clip.duration))
  const track = trackById(p, clip.trackId)
  if (!track || track.locked || !compatibleKinds(clip, p).includes(track.kind)) {
    const kind = compatibleKinds(clip, p)[0]
    clip.trackId = findFreeTrack(p, kind, clip.start, clip.duration).id
  } else if (!isFree(p, clip.trackId, clip.start, clip.duration)) {
    if (opts.ripple) rippleInsert(p, clip.trackId, clip.start, clip.duration)
    else clip.trackId = findFreeTrack(p, track.kind, clip.start, clip.duration).id
  }
  p.clips[clip.id] = clip
  return clip
}

/** Shift clips on a track that end after `at` to make room for `duration` seconds. */
export function rippleInsert(p: Project, trackId: string, at: number, duration: number): void {
  const clips = clipsOnTrack(p, trackId)
  // If `at` falls inside a clip, split it first so the insertion is clean.
  const inside = clips.find((c) => at > c.start + EPS && at < clipEnd(c) - EPS)
  if (inside) splitClip(p, inside.id, at)
  for (const c of clipsOnTrack(p, trackId)) if (c.start >= at - EPS) c.start = q(p, c.start + duration)
}

function deleteClipRaw(p: Project, id: string): void {
  delete p.clips[id]
  p.transitions = p.transitions.filter((t) => t.fromClipId !== id && t.toClipId !== id)
}

export function deleteClips(p: Project, ids: string[], ripple = false): void {
  const removed = ids.map((id) => p.clips[id]).filter(Boolean) as Clip[]
  for (const c of removed) {
    const tr = trackById(p, c.trackId)
    if (tr?.locked) continue
    deleteClipRaw(p, c.id)
  }
  if (ripple) {
    // Close each removed gap on its own track (process right-to-left).
    for (const c of removed.sort((a, b) => b.start - a.start)) {
      const tr = trackById(p, c.trackId)
      if (!tr || tr.locked) continue
      for (const o of clipsOnTrack(p, c.trackId)) if (o.start >= c.start - EPS) o.start = q(p, o.start - c.duration)
    }
  }
}

/** Delete a time range [from, to) on the given tracks (all unlocked tracks if none), rippling. */
export function deleteRange(p: Project, from: number, to: number, trackIds?: string[], ripple = true): void {
  // splits land on frame boundaries, so the range must too
  from = q(p, from)
  to = q(p, to)
  if (to - from < EPS) return
  const tracks = (trackIds ?? p.tracks.map((t) => t.id)).filter((id) => !trackById(p, id)?.locked)
  for (const tid of tracks) {
    for (const c of clipsOnTrack(p, tid)) {
      if (c.start < to - EPS && clipEnd(c) > to + EPS) splitClip(p, c.id, to)
    }
    for (const c of clipsOnTrack(p, tid)) {
      if (c.start < from - EPS && clipEnd(c) > from + EPS) splitClip(p, c.id, from)
    }
    for (const c of clipsOnTrack(p, tid)) {
      if (c.start >= from - EPS && clipEnd(c) <= to + EPS) deleteClipRaw(p, c.id)
    }
    if (ripple) for (const c of clipsOnTrack(p, tid)) if (c.start >= to - EPS) c.start = q(p, c.start - (to - from))
  }
}

function splitKeyframes(kfs: Keyframe[], at: number): [Keyframe[], Keyframe[]] {
  const v = evalKeyframes(kfs, at)
  const left = kfs.filter((k) => k.t < at - 1e-4).map((k) => ({ ...k }))
  const right = kfs.filter((k) => k.t > at + 1e-4).map((k) => ({ ...k, id: uid('k'), t: k.t - at }))
  const ease = [...kfs].reverse().find((k) => k.t <= at)?.ease ?? 'linear'
  left.push({ id: uid('k'), t: at, v, ease })
  right.unshift({ id: uid('k'), t: 0, v, ease })
  return [left, right]
}

function splitCurve(points: SpeedPoint[], at: number): [SpeedPoint[], SpeedPoint[]] {
  const sAt = (pp: number) => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]
      const b = points[i]
      if (pp <= b.p) return a.s + (b.s - a.s) * ((pp - a.p) / Math.max(1e-9, b.p - a.p))
    }
    return points[points.length - 1].s
  }
  const left = points.filter((x) => x.p < at).map((x) => ({ p: x.p / at, s: x.s }))
  left.push({ p: 1, s: sAt(at) })
  const right = [{ p: 0, s: sAt(at) }, ...points.filter((x) => x.p > at).map((x) => ({ p: (x.p - at) / (1 - at), s: x.s }))]
  return [left, right]
}

/** Split a clip at timeline time `time`; returns the id of the right part. */
export function splitClip(p: Project, clipId: string, time: number): string | null {
  const c = p.clips[clipId]
  if (!c) return null
  const t = q(p, time)
  const local = t - c.start
  if (local < MIN_DUR || local > c.duration - MIN_DUR) return null
  if (trackById(p, c.trackId)?.locked) return null
  const right: Clip = clone(c)
  right.id = uid('c')
  right.start = t
  right.duration = q(p, c.duration - local)

  // keyframes
  const leftKf: Record<string, Keyframe[]> = {}
  const rightKf: Record<string, Keyframe[]> = {}
  for (const [path, kfs] of Object.entries(c.keyframes)) {
    const [l, r] = splitKeyframes(kfs, local)
    leftKf[path] = l
    rightKf[path] = r
  }
  c.keyframes = leftKf
  right.keyframes = rightKf

  if (c.type === 'media' && right.type === 'media') {
    right.in = sourceTime(c, local)
    if (c.speedCurve && c.speedCurve.length >= 2) {
      const frac = local / c.duration
      const [l, r] = splitCurve(c.speedCurve, frac)
      c.speedCurve = l
      right.speedCurve = r
    }
    right.audio.fadeIn = 0
    c.audio.fadeOut = 0
  }
  if (c.type === 'text' && right.type === 'text' && c.words) {
    const words = c.words
    c.words = words.filter((w) => w.start < local)
    right.words = words.filter((w) => w.start >= local).map((w) => ({ ...w, start: w.start - local, end: w.end - local }))
  }
  // in/out animations: out stays on the right part, in stays on the left part
  right.animation = { ...right.animation, in: null }
  c.animation = { ...c.animation, out: null }
  c.duration = q(p, local)
  p.clips[right.id] = right
  // transitions on the right edge move to the new clip
  for (const tr of p.transitions) if (tr.fromClipId === c.id) tr.fromClipId = right.id
  return right.id
}

/** Split every unlocked clip under the playhead (or only the given ones). */
export function splitAt(p: Project, time: number, ids?: string[]): string[] {
  const targets = Object.values(p.clips).filter(
    (c) => (!ids || ids.includes(c.id)) && time > c.start + EPS && time < clipEnd(c) - EPS
  )
  return targets.map((c) => splitClip(p, c.id, time)).filter(Boolean) as string[]
}

/** Trim the head of a clip so it starts at `newStart` (timeline time). */
export function trimStart(p: Project, clipId: string, newStart: number): void {
  const c = p.clips[clipId]
  if (!c || trackById(p, c.trackId)?.locked) return
  const end = clipEnd(c)
  let s = q(p, Math.min(newStart, end - MIN_DUR))
  s = Math.max(0, s)
  // Don't run into the previous clip on the track.
  const prev = clipsOnTrack(p, c.trackId).filter((o) => o.id !== c.id && clipEnd(o) <= c.start + EPS)
  const prevEnd = prev.length ? Math.max(...prev.map(clipEnd)) : 0
  s = Math.max(s, prevEnd)
  let delta = s - c.start
  if (c.type === 'media' && !c.freeze) {
    const m = mediaById(p, c.mediaId)
    if (m && m.kind !== 'image') {
      const rate = c.speedCurve ? 1 : c.speed
      // Source can't go before 0.
      const minDelta = -c.in / rate
      if (delta < minDelta) delta = minDelta
      c.in = Math.max(0, sourceTime(c, delta))
    }
  }
  shiftKeyframes(c.keyframes, delta)
  if (c.type === 'text' && c.words) c.words = c.words.map((w) => ({ ...w, start: w.start - delta, end: w.end - delta })).filter((w) => w.end > 0)
  c.start = q(p, c.start + delta)
  c.duration = q(p, end - c.start)
}

/** Trim the tail of a clip so it ends at `newEnd` (timeline time). */
export function trimEnd(p: Project, clipId: string, newEnd: number): void {
  const c = p.clips[clipId]
  if (!c || trackById(p, c.trackId)?.locked) return
  let e = q(p, Math.max(newEnd, c.start + MIN_DUR))
  const next = clipsOnTrack(p, c.trackId).filter((o) => o.id !== c.id && o.start >= clipEnd(c) - EPS)
  const nextStart = next.length ? Math.min(...next.map((o) => o.start)) : Number.POSITIVE_INFINITY
  e = Math.min(e, nextStart)
  if (c.type === 'media') e = Math.min(e, c.start + maxClipDuration(p, c))
  c.duration = q(p, e - c.start)
  if (c.type === 'text' && c.words) c.words = c.words.filter((w) => w.start < c.duration)
  clampTransitions(p)
}

/** Set duration directly (images, text, stickers, adjustment, or media within source). */
export function setDuration(p: Project, clipId: string, duration: number, ripple = true): void {
  const c = p.clips[clipId]
  if (!c) return
  let d = Math.max(MIN_DUR, q(p, duration))
  if (c.type === 'media') d = Math.min(d, maxClipDuration(p, c))
  const delta = d - c.duration
  if (ripple && delta > 0) {
    for (const o of clipsOnTrack(p, c.trackId)) if (o.id !== c.id && o.start >= clipEnd(c) - EPS) o.start = q(p, o.start + delta)
  } else if (delta > 0) {
    const next = clipsOnTrack(p, c.trackId).find((o) => o.id !== c.id && o.start >= clipEnd(c) - EPS)
    if (next) d = Math.min(d, next.start - c.start)
  } else if (ripple && delta < 0) {
    for (const o of clipsOnTrack(p, c.trackId)) if (o.id !== c.id && o.start >= clipEnd(c) - EPS) o.start = q(p, o.start + delta)
  }
  c.duration = d
  clampTransitions(p)
}

/** Change constant speed; duration follows the source span, following clips ripple. */
export function setSpeed(p: Project, clipId: string, speed: number): void {
  const c = p.clips[clipId]
  if (!c || c.type !== 'media') return
  const s = Math.max(0.05, Math.min(100, speed))
  const span = sourceTime(c, c.duration) - c.in
  c.speed = s
  c.speedCurve = null
  const newDur = span / s
  // keyframes scale with the clip
  const k = newDur / c.duration
  for (const list of Object.values(c.keyframes)) for (const kf of list) kf.t *= k
  setDuration(p, c.id, newDur, true)
}

export function setSpeedCurve(p: Project, clipId: string, curve: SpeedPoint[] | null): void {
  const c = p.clips[clipId]
  if (!c || c.type !== 'media') return
  const span = sourceTime(c, c.duration) - c.in
  c.speedCurve = curve
  if (curve) {
    let avg = 0
    for (let i = 1; i < curve.length; i++) avg += ((curve[i - 1].s + curve[i].s) / 2) * (curve[i].p - curve[i - 1].p)
    setDuration(p, c.id, span / (avg * c.speed), true)
  } else setDuration(p, c.id, span / c.speed, true)
}

/**
 * Move clips by `delta` seconds and (optionally) to another track (for the
 * clip that is dragged; the others keep their relative track offset).
 * Overlaps are resolved by inserting on the main track (ripple) or by moving
 * the clip to a free track of the same kind.
 */
export function moveClips(p: Project, ids: string[], delta: number, trackShift: { from: string; to: string } | null = null, opts: { insertOnMain?: boolean } = {}): void {
  const moving = ids.map((id) => p.clips[id]).filter((c): c is Clip => !!c && !trackById(p, c.trackId)?.locked)
  if (!moving.length) return
  const minStart = Math.min(...moving.map((c) => c.start))
  const d = Math.max(-minStart, delta)
  const exclude = new Set(moving.map((c) => c.id))

  // Track remapping by index offset within tracks of the same kind.
  let idxShift = 0
  if (trackShift && trackShift.from !== trackShift.to) {
    const fi = p.tracks.findIndex((t) => t.id === trackShift.from)
    const ti = p.tracks.findIndex((t) => t.id === trackShift.to)
    idxShift = ti - fi
  }
  const main = mainTrack(p)
  for (const c of moving) {
    c.start = q(p, c.start + d)
    if (idxShift) {
      const ci = p.tracks.findIndex((t) => t.id === c.trackId)
      const target = p.tracks[ci + idxShift]
      if (target && !target.locked && compatibleKinds(c, p).includes(target.kind)) {
        // Dropping a media clip with audio-only use onto an audio track
        c.trackId = target.id
      }
    }
  }
  // Resolve overlaps.
  for (const c of moving) {
    if (isFree(p, c.trackId, c.start, c.duration, exclude)) continue
    const tr = trackById(p, c.trackId)!
    if (opts.insertOnMain !== false && main && tr.id === main.id) {
      // Insert: find the clip we landed on; place before or after it and push the rest.
      const others = clipsOnTrack(p, tr.id).filter((o) => !exclude.has(o.id))
      const hit = others.find((o) => overlaps(o, c))
      if (hit) {
        const mid = hit.start + hit.duration / 2
        c.start = c.start < mid ? hit.start : clipEnd(hit)
        c.start = q(p, c.start)
        for (const o of others) if (o.start >= c.start - EPS) o.start = q(p, o.start + c.duration)
      }
      if (isFree(p, c.trackId, c.start, c.duration, exclude)) continue
    }
    c.trackId = findFreeTrack(p, tr.kind, c.start, c.duration, exclude).id
  }
  dropInvalidTransitions(p)
}

/** Remove gaps on a track (magnetic main track). */
export function closeGaps(p: Project, trackId: string): void {
  let t = 0
  for (const c of clipsOnTrack(p, trackId)) {
    c.start = q(p, t)
    t = clipEnd(c)
  }
}

export function duplicateClips(p: Project, ids: string[]): string[] {
  const src = ids.map((id) => p.clips[id]).filter(Boolean) as Clip[]
  if (!src.length) return []
  const end = Math.max(...src.map(clipEnd))
  return pasteClips(p, src.map((c) => clone(c)), end)
}

/** Paste clip copies so that the earliest starts at `at`. Returns new ids. */
export function pasteClips(p: Project, clips: Clip[], at: number): string[] {
  if (!clips.length) return []
  const minStart = Math.min(...clips.map((c) => c.start))
  const groupMap = new Map<string, string>()
  const out: string[] = []
  for (const orig of clips) {
    const c = clone(orig)
    c.id = uid('c')
    c.start = q(p, at + (orig.start - minStart))
    if (c.groupId) {
      if (!groupMap.has(c.groupId)) groupMap.set(c.groupId, uid('g'))
      c.groupId = groupMap.get(c.groupId)!
    }
    for (const list of Object.values(c.keyframes)) for (const k of list) k.id = uid('k')
    if ('effects' in c) for (const e of c.effects) e.id = uid('e')
    if (!trackById(p, c.trackId)) c.trackId = ''
    insertClip(p, c)
    out.push(c.id)
  }
  return out
}

export function groupClips(p: Project, ids: string[]): string | null {
  if (ids.length < 2) return null
  const g = uid('g')
  for (const id of ids) if (p.clips[id]) p.clips[id].groupId = g
  return g
}

export function ungroupClips(p: Project, ids: string[]): void {
  const groups = new Set(ids.map((id) => p.clips[id]?.groupId).filter(Boolean))
  for (const c of Object.values(p.clips)) if (c.groupId && groups.has(c.groupId)) c.groupId = null
}

/** Expand a selection to whole groups. */
export function expandGroups(p: Project, ids: string[]): string[] {
  const groups = new Set(ids.map((id) => p.clips[id]?.groupId).filter(Boolean))
  if (!groups.size) return ids
  const set = new Set(ids)
  for (const c of Object.values(p.clips)) if (c.groupId && groups.has(c.groupId)) set.add(c.id)
  return [...set]
}

/**
 * Freeze frame at `time` on a media clip: splits the clip and inserts a
 * `duration`-second still of that frame, pushing the rest of the track.
 */
export function freezeFrame(p: Project, clipId: string, time: number, duration = 3): string | null {
  const c = p.clips[clipId]
  if (!c || c.type !== 'media') return null
  const m = mediaById(p, c.mediaId)
  if (!m || m.kind !== 'video') return null
  const local = q(p, time) - c.start
  const srcT = sourceTime(c, Math.max(0, Math.min(c.duration - 1 / p.settings.fps, local)))
  let rightId: string | null = null
  if (local > MIN_DUR && local < c.duration - MIN_DUR) rightId = splitClip(p, c.id, time)
  const at = rightId ? p.clips[rightId].start : local <= MIN_DUR ? c.start : clipEnd(c)
  for (const o of clipsOnTrack(p, c.trackId)) if (o.start >= at - EPS) o.start = q(p, o.start + duration)
  const frozen: MediaClip = clone(c)
  frozen.id = uid('c')
  frozen.start = q(p, at)
  frozen.duration = duration
  frozen.in = srcT
  frozen.freeze = true
  frozen.speedCurve = null
  frozen.keyframes = {}
  frozen.animation = { in: null, out: null, loop: null }
  frozen.audio = { ...frozen.audio, muted: true }
  frozen.name = `${c.name} (freeze)`
  p.clips[frozen.id] = frozen
  // transitions spanning the cut are no longer adjacent
  dropInvalidTransitions(p)
  return frozen.id
}

/** Move the audio of a video clip to its own clip on an audio track. */
export function detachAudio(p: Project, clipId: string): string | null {
  const c = p.clips[clipId]
  if (!c || c.type !== 'media') return null
  const m = mediaById(p, c.mediaId)
  const tr = trackById(p, c.trackId)
  if (!m || !m.hasAudio || tr?.kind !== 'video' || c.audio.muted) return null
  const a: MediaClip = clone(c)
  a.id = uid('c')
  a.name = `${c.name} (audio)`
  a.groupId = null
  a.effects = []
  a.filter = null
  // keep only audio keyframes
  a.keyframes = Object.fromEntries(Object.entries(c.keyframes).filter(([k]) => k.startsWith('audio.')))
  a.trackId = findFreeTrack(p, 'audio', c.start, c.duration).id
  p.clips[a.id] = a
  c.audio.muted = true
  for (const k of Object.keys(c.keyframes)) if (k.startsWith('audio.')) delete c.keyframes[k]
  return a.id
}

// ---------------------------------------------------------------- transitions

export function adjacentPair(p: Project, clipId: string): { left?: Clip; right?: Clip } {
  const c = p.clips[clipId]
  if (!c) return {}
  const list = clipsOnTrack(p, c.trackId)
  const left = list.find((o) => Math.abs(clipEnd(o) - c.start) < 1e-3 && o.id !== c.id)
  const right = list.find((o) => Math.abs(o.start - clipEnd(c)) < 1e-3 && o.id !== c.id)
  return { left, right }
}

/** Max transition duration between two clips (half of the shorter one, each side). */
export function maxTransitionDuration(a: Clip, b: Clip): number {
  return Math.max(0.1, Math.min(a.duration, b.duration))
}

export function setTransition(p: Project, fromClipId: string, type: string, duration = 0.8, params: Record<string, number> = {}): Transition | null {
  const a = p.clips[fromClipId]
  if (!a) return null
  const { right } = adjacentPair(p, fromClipId)
  if (!right) return null
  if (a.type === 'adjustment' || right.type === 'adjustment') return null
  const existing = p.transitions.find((t) => t.fromClipId === fromClipId)
  const dur = Math.min(duration, maxTransitionDuration(a, right))
  if (existing) {
    existing.type = type
    existing.duration = dur
    existing.toClipId = right.id
    existing.params = { ...params }
    return existing
  }
  const t: Transition = { id: uid('x'), trackId: a.trackId, fromClipId, toClipId: right.id, type, duration: dur, params }
  p.transitions.push(t)
  return t
}

export function removeTransition(p: Project, id: string): void {
  p.transitions = p.transitions.filter((t) => t.id !== id)
}

/** Drop transitions whose clips are no longer adjacent on the same track. */
export function dropInvalidTransitions(p: Project): void {
  p.transitions = p.transitions.filter((t) => {
    const a = p.clips[t.fromClipId]
    const b = p.clips[t.toClipId]
    if (!a || !b || a.trackId !== b.trackId) return false
    if (Math.abs(clipEnd(a) - b.start) > 1e-3) return false
    t.trackId = a.trackId
    return true
  })
}

export function clampTransitions(p: Project): void {
  dropInvalidTransitions(p)
  for (const t of p.transitions) {
    const a = p.clips[t.fromClipId]
    const b = p.clips[t.toClipId]
    t.duration = Math.min(t.duration, maxTransitionDuration(a, b))
  }
}

// ---------------------------------------------------------------- text helpers

export function setCaptionWords(c: TextClip, words: TextClip['words']): void {
  c.words = words
  c.text = (words ?? []).map((w) => w.text).join(' ')
}
