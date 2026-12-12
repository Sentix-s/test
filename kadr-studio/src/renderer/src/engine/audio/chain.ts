/**
 * Audio processing chain shared by the live preview (AudioContext) and the
 * offline export render (OfflineAudioContext), so what you hear is what
 * gets exported: gain → EQ → compressor (+makeup) → reverb → pan.
 */
import { param } from '@shared/keyframes'
import { clipEnd, trackById } from '@shared/timeline/query'
import type { AudioSettings, MediaClip, Project } from '@shared/types'

export interface ClipChain {
  input: AudioNode
  gain: GainNode
  output: AudioNode
  nodes: AudioNode[]
}

const impulseCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>()

/** Deterministic synthetic reverb impulse (seeded noise with exponential decay). */
function impulse(ctx: BaseAudioContext, decay: number, preDelay: number): AudioBuffer {
  let cache = impulseCache.get(ctx)
  if (!cache) impulseCache.set(ctx, (cache = new Map()))
  const key = `${decay.toFixed(2)}|${preDelay.toFixed(3)}`
  const hit = cache.get(key)
  if (hit) return hit
  const rate = ctx.sampleRate
  const len = Math.max(1, Math.floor(rate * (decay + preDelay)))
  const buf = ctx.createBuffer(2, len, rate)
  let seed = 1234567
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const pre = Math.floor(preDelay * rate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / rate
      d[i] = (rnd() * 2 - 1) * Math.pow(1 - t / decay, 2) * Math.exp(-t * 3 / decay)
    }
  }
  cache.set(key, buf)
  return buf
}

export function buildChain(ctx: BaseAudioContext, a: AudioSettings): ClipChain {
  const nodes: AudioNode[] = []
  const gain = ctx.createGain()
  nodes.push(gain)
  let last: AudioNode = gain
  if (a.eq.enabled) {
    for (const b of a.eq.bands) {
      const f = ctx.createBiquadFilter()
      f.type = b.type
      f.frequency.value = b.freq
      f.gain.value = b.gain
      f.Q.value = b.q
      last.connect(f)
      last = f
      nodes.push(f)
    }
  }
  if (a.compressor.enabled) {
    const c = ctx.createDynamicsCompressor()
    c.threshold.value = a.compressor.threshold
    c.ratio.value = a.compressor.ratio
    c.attack.value = a.compressor.attack
    c.release.value = a.compressor.release
    c.knee.value = a.compressor.knee
    const mk = ctx.createGain()
    mk.gain.value = Math.pow(10, a.compressor.makeup / 20)
    last.connect(c)
    c.connect(mk)
    last = mk
    nodes.push(c, mk)
  }
  if (a.reverb.enabled && a.reverb.mix > 0) {
    const conv = ctx.createConvolver()
    conv.buffer = impulse(ctx, Math.max(0.1, a.reverb.decay), Math.max(0, a.reverb.preDelay))
    const wet = ctx.createGain()
    wet.gain.value = a.reverb.mix
    const dry = ctx.createGain()
    dry.gain.value = 1 - a.reverb.mix * 0.5
    const sum = ctx.createGain()
    last.connect(dry)
    last.connect(conv)
    conv.connect(wet)
    dry.connect(sum)
    wet.connect(sum)
    last = sum
    nodes.push(conv, wet, dry, sum)
  }
  const pan = ctx.createStereoPanner()
  pan.pan.value = a.pan
  last.connect(pan)
  nodes.push(pan)
  return { input: gain, gain, output: pan, nodes }
}

export function chainKey(a: AudioSettings): string {
  return JSON.stringify([a.eq, a.compressor, a.reverb, a.pan])
}

const DUCK_GAIN = 0.25
const DUCK_RAMP = 0.35

/** Voice-activity regions (timeline) for ducking. */
export function voiceRegions(project: Project): [number, number][] {
  const out: [number, number][] = []
  for (const c of Object.values(project.clips)) {
    if (c.type !== 'media' || c.audio.duckRole !== 'voice' || c.audio.muted) continue
    const tr = trackById(project, c.trackId)
    if (tr?.muted) continue
    out.push([c.start, clipEnd(c)])
  }
  return out.sort((a, b) => a[0] - b[0])
}

function duckFactor(regions: [number, number][], t: number): number {
  let k = 1
  for (const [s, e] of regions) {
    if (t >= s && t <= e) return DUCK_GAIN
    const d = t < s ? s - t : t - e
    if (d < DUCK_RAMP) k = Math.min(k, DUCK_GAIN + (1 - DUCK_GAIN) * (d / DUCK_RAMP))
  }
  return k
}

/**
 * Linear gain of a clip at clip-local time t: volume keyframes × fades ×
 * ducking × track volume × mute.
 */
export function clipGainAt(project: Project, clip: MediaClip, t: number, regions?: [number, number][]): number {
  const tr = trackById(project, clip.trackId)
  if (clip.audio.muted || tr?.muted) return 0
  let g = param(clip, 'audio.volume', t) * (tr?.volume ?? 1)
  const a = clip.audio
  if (a.fadeIn > 0 && t < a.fadeIn) g *= Math.max(0, t / a.fadeIn)
  if (a.fadeOut > 0 && t > clip.duration - a.fadeOut) g *= Math.max(0, (clip.duration - t) / a.fadeOut)
  if (a.duckRole === 'music' && regions?.length) g *= duckFactor(regions, clip.start + t)
  return Math.max(0, g)
}

/** Does this clip produce sound in the mix? */
export function clipHasAudio(project: Project, clip: MediaClip): boolean {
  const m = project.media.find((x) => x.id === clip.mediaId)
  if (!m || !m.hasAudio || clip.freeze) return false
  const tr = trackById(project, clip.trackId)
  if (!tr || (tr.kind !== 'video' && tr.kind !== 'audio')) return false
  return true
}
