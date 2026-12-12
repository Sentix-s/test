/**
 * Live audio preview: one <audio> element per sounding clip routed through
 * the shared processing chain into a master bus with metering.
 */
import { rateAt, sourceTime } from '@shared/speed'
import { clipEnd } from '@shared/timeline/query'
import type { MediaClip, Project } from '@shared/types'
import { mediaUrl } from '../../lib/media-url'
import { buildChain, chainKey, clipGainAt, clipHasAudio, voiceRegions, type ClipChain } from './chain'

interface AEntry {
  el: HTMLAudioElement
  src: MediaElementAudioSourceNode
  chain: ClipChain
  key: string
  url: string
  seeking: boolean
}

export class AudioPreview {
  readonly ctx: AudioContext
  readonly master: GainNode
  readonly analyserL: AnalyserNode
  readonly analyserR: AnalyserNode
  private entries = new Map<string, AEntry>()

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 })
    this.master = this.ctx.createGain()
    const split = this.ctx.createChannelSplitter(2)
    this.analyserL = this.ctx.createAnalyser()
    this.analyserR = this.ctx.createAnalyser()
    this.analyserL.fftSize = 1024
    this.analyserR.fftSize = 1024
    this.master.connect(split)
    split.connect(this.analyserL, 0)
    split.connect(this.analyserR, 1)
    this.master.connect(this.ctx.destination)
  }

  setMasterVolume(v: number) {
    this.master.gain.value = v
  }

  private ensure(clip: MediaClip, path: string): AEntry {
    const url = mediaUrl(path)
    const key = chainKey(clip.audio)
    let e = this.entries.get(clip.id)
    if (e && e.url !== url) {
      this.drop(clip.id)
      e = undefined
    }
    if (!e) {
      const el = new Audio()
      el.crossOrigin = 'anonymous'
      el.preload = 'auto'
      el.src = url
      const src = this.ctx.createMediaElementSource(el)
      const chain = buildChain(this.ctx, clip.audio)
      src.connect(chain.input)
      chain.output.connect(this.master)
      const entry: AEntry = { el, src, chain, key, url, seeking: false }
      el.addEventListener('seeked', () => (entry.seeking = false))
      e = entry
      this.entries.set(clip.id, e)
    } else if (e.key !== key) {
      // rebuild the processing chain
      e.src.disconnect()
      e.chain.output.disconnect()
      for (const n of e.chain.nodes) n.disconnect()
      e.chain = buildChain(this.ctx, clip.audio)
      e.src.connect(e.chain.input)
      e.chain.output.connect(this.master)
      e.key = key
    }
    return e
  }

  private drop(id: string) {
    const e = this.entries.get(id)
    if (!e) return
    e.el.pause()
    e.src.disconnect()
    for (const n of e.chain.nodes) n.disconnect()
    e.el.removeAttribute('src')
    e.el.load()
    this.entries.delete(id)
  }

  sync(project: Project, time: number, playing: boolean) {
    if (playing && this.ctx.state === 'suspended') void this.ctx.resume()
    const media = new Map(project.media.map((m) => [m.id, m]))
    const regions = voiceRegions(project)
    const wanted = new Set<string>()
    for (const c of Object.values(project.clips)) {
      if (c.type !== 'media' || !clipHasAudio(project, c)) continue
      const m = media.get(c.mediaId)
      if (!m || m.missing) continue
      const near = time >= c.start - 1.5 && time < clipEnd(c)
      if (!near) continue
      wanted.add(c.id)
      const path = m.needsProxy && m.proxyPath ? m.proxyPath : m.path
      const e = this.ensure(c, path)
      const local = time - c.start
      const st = sourceTime(c, Math.max(0, local))
      const active = local >= 0 && local < c.duration
      const g = active ? clipGainAt(project, c, local, regions) : 0
      e.chain.gain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.015)
      if (!playing || !active) {
        if (!e.el.paused) e.el.pause()
        if (!active && local < 0 && Math.abs(e.el.currentTime - c.in) > 0.05 && !e.seeking) {
          e.seeking = true
          e.el.currentTime = c.in
        }
        continue
      }
      const rate = rateAt(c, local)
      if (rate < 0.0626 || rate > 16) {
        e.el.pause()
        continue
      }
      e.el.preservesPitch = c.audio.pitchPreserve
      if (Math.abs(e.el.playbackRate - rate) > 1e-3) e.el.playbackRate = rate
      if (Math.abs(e.el.currentTime - st) > 0.12 && !e.seeking) {
        e.seeking = true
        e.el.currentTime = st
      }
      if (e.el.paused) void e.el.play().catch(() => {})
    }
    for (const id of [...this.entries.keys()]) if (!wanted.has(id)) this.drop(id)
  }

  pauseAll() {
    for (const e of this.entries.values()) e.el.pause()
  }

  /** Peak levels (0..1) per channel for the meter. */
  levels(): [number, number] {
    const buf = new Float32Array(1024)
    const peak = (a: AnalyserNode) => {
      a.getFloatTimeDomainData(buf)
      let m = 0
      for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]))
      return m
    }
    return [peak(this.analyserL), peak(this.analyserR)]
  }

  dispose() {
    for (const id of [...this.entries.keys()]) this.drop(id)
    void this.ctx.close()
  }
}
