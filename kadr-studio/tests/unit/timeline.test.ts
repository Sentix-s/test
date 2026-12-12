import { describe, expect, it } from 'vitest'
import { produce } from 'immer'
import { newMediaClip, newProject, newTextClip } from '../../src/shared/project/defaults'
import {
  addTrack,
  deleteClips,
  deleteRange,
  detachAudio,
  freezeFrame,
  groupClips,
  expandGroups,
  moveClips,
  pasteClips,
  setSpeed,
  setTransition,
  splitClip,
  trimEnd,
  trimStart,
  insertClip,
  setSpeedCurve
} from '../../src/shared/timeline/ops'
import { clipsOnTrack, mainTrack, snapPoints, snapValue, projectDuration } from '../../src/shared/timeline/query'
import { sourceTime, sourceSpan, SPEED_PRESETS } from '../../src/shared/speed'
import { evalKeyframes, upsertKeyframe, param, cubicBezier } from '../../src/shared/keyframes'
import { parseProject, serializeProject } from '../../src/shared/project/migrate'
import type { MediaItem, Project } from '../../src/shared/types'

const video = (id: string, duration = 20): MediaItem => ({
  id,
  kind: 'video',
  name: id,
  path: `/tmp/${id}.mp4`,
  size: 1,
  mtimeMs: 0,
  duration,
  width: 1920,
  height: 1080,
  fps: 30,
  hasAudio: true,
  hasVideo: true,
  hasAlpha: false,
  addedAt: 0
})

function setup(): Project {
  const p = newProject('t')
  p.media.push(video('m1'), video('m2', 8))
  const main = mainTrack(p)!
  return produce(p, (d) => {
    insertClip(d, newMediaClip(d.media[0], main.id, 0, 10))
    insertClip(d, newMediaClip(d.media[1], main.id, 10, 8))
  })
}

describe('timeline ops', () => {
  it('splits a clip and maps the source in-point', () => {
    let p = setup()
    const [a] = clipsOnTrack(p, mainTrack(p)!.id)
    p = produce(p, (d) => {
      splitClip(d, a.id, 4)
    })
    const clips = clipsOnTrack(p, mainTrack(p)!.id)
    expect(clips).toHaveLength(3)
    expect(clips[0].duration).toBeCloseTo(4)
    expect(clips[1].start).toBeCloseTo(4)
    expect((clips[1] as any).in).toBeCloseTo(4)
    expect(clips[1].duration).toBeCloseTo(6)
  })

  it('split keeps keyframe values continuous', () => {
    let p = setup()
    const [a] = clipsOnTrack(p, mainTrack(p)!.id)
    p = produce(p, (d) => {
      const c = d.clips[a.id]
      upsertKeyframe(c.keyframes, 'transform.scale', 0, 1, 'linear')
      upsertKeyframe(c.keyframes, 'transform.scale', 10, 2, 'linear')
      splitClip(d, a.id, 5)
    })
    const [l, r] = clipsOnTrack(p, mainTrack(p)!.id)
    expect(param(l, 'transform.scale', 5)).toBeCloseTo(1.5)
    expect(param(r, 'transform.scale', 0)).toBeCloseTo(1.5)
    expect(param(r, 'transform.scale', 5)).toBeCloseTo(2)
  })

  it('trims within source limits', () => {
    let p = setup()
    const [a, b] = clipsOnTrack(p, mainTrack(p)!.id)
    p = produce(p, (d) => {
      trimStart(d, a.id, 2)
      trimEnd(d, b.id, 40) // source is only 8 s
    })
    const ca = p.clips[a.id] as any
    expect(ca.start).toBeCloseTo(2)
    expect(ca.in).toBeCloseTo(2)
    expect(ca.duration).toBeCloseTo(8)
    expect(p.clips[b.id].duration).toBeCloseTo(8)
    // can't trim the head before source 0
    p = produce(p, (d) => {
      trimStart(d, a.id, 0)
    })
    expect((p.clips[a.id] as any).in).toBeCloseTo(0)
  })

  it('moves with insert on the main track and new track elsewhere', () => {
    let p = setup()
    const [a, b] = clipsOnTrack(p, mainTrack(p)!.id)
    // move b onto a: inserts before a (lands in the first half)
    p = produce(p, (d) => moveClips(d, [b.id], -9))
    const clips = clipsOnTrack(p, mainTrack(p)!.id)
    expect(clips.map((c) => c.id)).toEqual([b.id, a.id])
    expect(clips[1].start).toBeCloseTo(8)
    // text clips overlapping go to another text track
    p = produce(p, (d) => {
      const t = addTrack(d, 'text')
      insertClip(d, newTextClip(t.id, 0, 'A', 4))
      insertClip(d, newTextClip(t.id, 2, 'B', 4))
    })
    expect(p.tracks.filter((t) => t.kind === 'text')).toHaveLength(2)
  })

  it('ripple delete and delete range', () => {
    let p = setup()
    const [a, b] = clipsOnTrack(p, mainTrack(p)!.id)
    p = produce(p, (d) => deleteClips(d, [a.id], true))
    expect(p.clips[b.id].start).toBeCloseTo(0)
    p = setup()
    p = produce(p, (d) => deleteRange(d, 3, 5))
    expect(projectDuration(p)).toBeCloseTo(16)
    // off-frame bounds (silence detection) still remove the whole range, no overlaps
    p = setup()
    p = produce(p, (d) => deleteRange(d, 2.12, 3.38, [mainTrack(d)!.id]))
    const cs = clipsOnTrack(p, mainTrack(p)!.id)
    for (let i = 1; i < cs.length; i++) expect(cs[i].start).toBeGreaterThanOrEqual(cs[i - 1].start + cs[i - 1].duration - 1e-6)
    expect(projectDuration(p)).toBeCloseTo(18 - (101 - 64) / 30, 4)
  })

  it('speed changes duration and source mapping', () => {
    let p = setup()
    const [a, b] = clipsOnTrack(p, mainTrack(p)!.id)
    p = produce(p, (d) => setSpeed(d, a.id, 2))
    expect(p.clips[a.id].duration).toBeCloseTo(5)
    expect(p.clips[b.id].start).toBeCloseTo(5) // rippled
    expect(sourceTime(p.clips[a.id] as any, 2.5)).toBeCloseTo(5)
    p = produce(p, (d) => setSpeedCurve(d, a.id, SPEED_PRESETS[0].points))
    const c = p.clips[a.id] as any
    expect(sourceSpan(c)).toBeCloseTo(10, 1)
  })

  it('transitions only between adjacent clips and survive split', () => {
    let p = setup()
    const [a, b] = clipsOnTrack(p, mainTrack(p)!.id)
    p = produce(p, (d) => {
      setTransition(d, a.id, 'dissolve', 1)
    })
    expect(p.transitions).toHaveLength(1)
    p = produce(p, (d) => {
      splitClip(d, a.id, 3)
    })
    const t = p.transitions[0]
    expect(t.toClipId).toBe(b.id)
    expect(p.clips[t.fromClipId].start).toBeCloseTo(3)
    // moving b away drops the transition
    p = produce(p, (d) => moveClips(d, [b.id], 5))
    expect(p.transitions).toHaveLength(0)
  })

  it('freeze frame inserts a still and ripples', () => {
    let p = setup()
    const [a, b] = clipsOnTrack(p, mainTrack(p)!.id)
    let fid: string | null = null
    p = produce(p, (d) => {
      fid = freezeFrame(d, a.id, 4, 2)
    })
    const f = p.clips[fid!] as any
    expect(f.freeze).toBe(true)
    expect(f.in).toBeCloseTo(4)
    expect(f.start).toBeCloseTo(4)
    expect(p.clips[b.id].start).toBeCloseTo(12)
  })

  it('detaches audio to an audio track', () => {
    let p = setup()
    const [a] = clipsOnTrack(p, mainTrack(p)!.id)
    let aid: string | null = null
    p = produce(p, (d) => {
      aid = detachAudio(d, a.id)
    })
    expect(aid).toBeTruthy()
    const audioTrack = p.tracks.find((t) => t.id === p.clips[aid!].trackId)
    expect(audioTrack?.kind).toBe('audio')
    expect((p.clips[a.id] as any).audio.muted).toBe(true)
  })

  it('groups, copy/paste', () => {
    let p = setup()
    const [a, b] = clipsOnTrack(p, mainTrack(p)!.id)
    p = produce(p, (d) => {
      groupClips(d, [a.id, b.id])
    })
    expect(expandGroups(p, [a.id]).sort()).toEqual([a.id, b.id].sort())
    p = produce(p, (d) => {
      pasteClips(d, [d.clips[a.id], d.clips[b.id]], 18)
    })
    expect(Object.keys(p.clips)).toHaveLength(4)
    expect(projectDuration(p)).toBeCloseTo(36)
  })

  it('snaps to clip edges', () => {
    const p = setup()
    const pts = snapPoints(p, new Set())
    expect(snapValue(10.05, pts, 0.1)[0]).toBe(10)
    expect(snapValue(12.5, pts, 0.1)[1]).toBeNull()
  })
})

describe('keyframes', () => {
  it('interpolates with easing', () => {
    const kfs = [
      { id: 'a', t: 0, v: 0, ease: 'linear' as const },
      { id: 'b', t: 1, v: 10, ease: 'easeInOut' as const },
      { id: 'c', t: 2, v: 20, ease: 'linear' as const }
    ]
    expect(evalKeyframes(kfs, 0.5)).toBeCloseTo(5)
    expect(evalKeyframes(kfs, 1.5)).toBeCloseTo(15)
    expect(evalKeyframes(kfs, 1.2)).toBeLessThan(12)
    expect(evalKeyframes(kfs, 5)).toBe(20)
    expect(cubicBezier(0.42, 0, 0.58, 1, 0.5)).toBeCloseTo(0.5)
  })
})

describe('project file', () => {
  it('round-trips and fills defaults', () => {
    const p = setup()
    const text = serializeProject(p, 'test')
    const back = parseProject(text)
    expect(back).toEqual(p)
    // older/partial clip gets defaults filled
    const raw = JSON.parse(text)
    const firstId = Object.keys(raw.project.clips)[0]
    delete raw.project.clips[firstId].color
    delete raw.project.clips[firstId].audio
    const fixed = parseProject(JSON.stringify(raw))
    expect((fixed.clips[firstId] as any).color.exposure).toBe(0)
    expect((fixed.clips[firstId] as any).audio.volume).toBe(1)
  })
})
