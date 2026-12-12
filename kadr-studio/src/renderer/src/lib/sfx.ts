/**
 * Original sound library synthesised with the Web Audio API (no third-party
 * samples). Sounds are rendered offline to WAV files on first use and then
 * imported like any other audio file.
 */

export interface SoundDef {
  id: string
  name: string
  category: 'Transitions' | 'UI' | 'Impacts' | 'Music beds' | 'Ambience'
  duration: number
  render: (ctx: OfflineAudioContext) => void
}

function noiseBuffer(ctx: BaseAudioContext, dur: number, seed = 7): AudioBuffer {
  const b = ctx.createBuffer(1, Math.ceil(dur * ctx.sampleRate), ctx.sampleRate)
  const d = b.getChannelData(0)
  let s = seed
  for (let i = 0; i < d.length; i++) {
    s = (s * 16807) % 2147483647
    d[i] = (s / 2147483647) * 2 - 1
  }
  return b
}

function env(g: GainNode, t0: number, a: number, peak: number, dcy: number, end = 0.0001) {
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(peak, t0 + a)
  g.gain.exponentialRampToValueAtTime(end, t0 + a + dcy)
}

function tone(ctx: OfflineAudioContext, type: OscillatorType, f0: number, f1: number, t0: number, dur: number, peak: number, attack = 0.005, out: AudioNode = ctx.destination) {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(f0, t0)
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur)
  const g = ctx.createGain()
  env(g, t0, attack, peak, dur - attack)
  o.connect(g).connect(out)
  o.start(t0)
  o.stop(t0 + dur + 0.05)
}

function noise(ctx: OfflineAudioContext, t0: number, dur: number, filterType: BiquadFilterType, f0: number, f1: number, peak: number, attack: number, q = 1, out: AudioNode = ctx.destination) {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx, dur + 0.1)
  const f = ctx.createBiquadFilter()
  f.type = filterType
  f.Q.value = q
  f.frequency.setValueAtTime(f0, t0)
  f.frequency.exponentialRampToValueAtTime(f1, t0 + dur)
  const g = ctx.createGain()
  env(g, t0, attack, peak, dur - attack)
  src.connect(f).connect(g).connect(out)
  src.start(t0)
}

function kick(ctx: OfflineAudioContext, t: number, out: AudioNode, v = 0.9) {
  tone(ctx, 'sine', 140, 42, t, 0.35, v, 0.002, out)
}
function snare(ctx: OfflineAudioContext, t: number, out: AudioNode, v = 0.35) {
  noise(ctx, t, 0.18, 'highpass', 1800, 1500, v, 0.002, 0.7, out)
  tone(ctx, 'triangle', 220, 160, t, 0.12, v * 0.6, 0.002, out)
}
function hat(ctx: OfflineAudioContext, t: number, out: AudioNode, v = 0.12) {
  noise(ctx, t, 0.05, 'highpass', 8000, 9000, v, 0.001, 0.7, out)
}
function chord(ctx: OfflineAudioContext, t: number, dur: number, freqs: number[], out: AudioNode, v = 0.05, type: OscillatorType = 'sawtooth') {
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 1400
  lp.connect(out)
  for (const f of freqs) {
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = f
      o.detune.value = det
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(v, t + Math.min(0.8, dur * 0.3))
      g.gain.setValueAtTime(v, t + dur * 0.7)
      g.gain.linearRampToValueAtTime(0.0001, t + dur)
      o.connect(g).connect(lp)
      o.start(t)
      o.stop(t + dur + 0.05)
    }
  }
}

const N = (n: number) => 440 * Math.pow(2, (n - 69) / 12)

export const SOUNDS: SoundDef[] = [
  { id: 'whoosh', name: 'Whoosh', category: 'Transitions', duration: 0.9, render: (c) => noise(c, 0, 0.85, 'bandpass', 300, 3500, 0.9, 0.35, 1.2) },
  { id: 'whoosh-down', name: 'Swoosh Down', category: 'Transitions', duration: 0.8, render: (c) => noise(c, 0, 0.75, 'bandpass', 4000, 250, 0.8, 0.15, 1.5) },
  { id: 'riser', name: 'Riser', category: 'Transitions', duration: 3, render: (c) => { noise(c, 0, 2.9, 'bandpass', 200, 6000, 0.5, 2.6, 2); tone(c, 'sawtooth', 110, 880, 0, 2.9, 0.12, 2.6) } },
  { id: 'glitch', name: 'Glitch', category: 'Transitions', duration: 0.6, render: (c) => { for (let i = 0; i < 8; i++) tone(c, 'square', 200 + ((i * 397) % 1800), 120 + ((i * 211) % 900), i * 0.06, 0.05, 0.25, 0.001) } },
  { id: 'pop', name: 'Pop', category: 'UI', duration: 0.25, render: (c) => tone(c, 'sine', 900, 300, 0, 0.12, 0.8, 0.002) },
  { id: 'click', name: 'Click', category: 'UI', duration: 0.1, render: (c) => noise(c, 0, 0.03, 'highpass', 3000, 3000, 0.8, 0.001, 0.7) },
  { id: 'ding', name: 'Ding', category: 'UI', duration: 1.6, render: (c) => { tone(c, 'sine', 1568, 1568, 0, 1.5, 0.5, 0.003); tone(c, 'sine', 3136, 3136, 0, 0.8, 0.12, 0.003) } },
  { id: 'notify', name: 'Notification', category: 'UI', duration: 0.6, render: (c) => { tone(c, 'triangle', N(84), N(84), 0, 0.18, 0.4); tone(c, 'triangle', N(88), N(88), 0.12, 0.4, 0.4) } },
  { id: 'shutter', name: 'Camera Shutter', category: 'UI', duration: 0.35, render: (c) => { noise(c, 0, 0.05, 'highpass', 2000, 2000, 0.9, 0.001); noise(c, 0.1, 0.07, 'highpass', 1500, 1500, 0.7, 0.001) } },
  { id: 'typing', name: 'Typing', category: 'UI', duration: 1.6, render: (c) => { for (let i = 0; i < 12; i++) noise(c, i * 0.12 + ((i * 37) % 5) * 0.01, 0.03, 'bandpass', 2500 + ((i * 113) % 1500), 2500, 0.5, 0.001, 2) } },
  { id: 'laser', name: 'Laser', category: 'UI', duration: 0.5, render: (c) => tone(c, 'sawtooth', 2400, 150, 0, 0.45, 0.35, 0.002) },
  { id: 'boom', name: 'Cinematic Boom', category: 'Impacts', duration: 3, render: (c) => { tone(c, 'sine', 90, 28, 0, 2.8, 1, 0.005); noise(c, 0, 1.2, 'lowpass', 1200, 80, 0.6, 0.003) } },
  { id: 'hit', name: 'Punch Hit', category: 'Impacts', duration: 0.6, render: (c) => { tone(c, 'sine', 160, 50, 0, 0.4, 1, 0.002); noise(c, 0, 0.15, 'lowpass', 4000, 500, 0.6, 0.001) } },
  { id: 'heartbeat', name: 'Heartbeat', category: 'Impacts', duration: 2, render: (c) => { for (const t of [0, 0.28, 1, 1.28]) tone(c, 'sine', 70, 40, t, 0.22, 0.9, 0.004) } },
  { id: 'drumroll', name: 'Drum Fill', category: 'Impacts', duration: 1.2, render: (c) => { for (let i = 0; i < 12; i++) snare(c, i * 0.075, c.destination, 0.15 + i * 0.03); kick(c, 0.95, c.destination) } },
  {
    id: 'bed-lofi',
    name: 'Lo-fi Groove (30s)',
    category: 'Music beds',
    duration: 30,
    render: (c) => {
      const bus = c.createGain()
      bus.gain.value = 0.8
      bus.connect(c.destination)
      const beat = 60 / 82
      const prog = [[N(57), N(60), N(64), N(67)], [N(53), N(57), N(60), N(64)], [N(55), N(59), N(62), N(65)], [N(52), N(55), N(59), N(62)]]
      for (let bar = 0; bar * 4 * beat < 30 - 0.1; bar++) {
        const t = bar * 4 * beat
        chord(c, t, 4 * beat, prog[bar % 4], bus, 0.03, 'triangle')
        for (let b = 0; b < 4; b++) {
          const tb = t + b * beat
          if (b % 2 === 0) kick(c, tb, bus, 0.6)
          else snare(c, tb, bus, 0.18)
          hat(c, tb + beat / 2, bus)
          hat(c, tb, bus, 0.07)
        }
      }
    }
  },
  {
    id: 'bed-ambient',
    name: 'Ambient Pad (30s)',
    category: 'Music beds',
    duration: 30,
    render: (c) => {
      const bus = c.createGain()
      bus.gain.value = 0.9
      bus.connect(c.destination)
      const prog = [[N(48), N(55), N(62), N(64)], [N(45), N(52), N(60), N(64)], [N(41), N(48), N(57), N(60)], [N(43), N(50), N(59), N(62)]]
      for (let i = 0; i < 4; i++) chord(c, i * 7.5, 8, prog[i], bus, 0.035, 'sawtooth')
    }
  },
  {
    id: 'bed-upbeat',
    name: 'Upbeat Pop (30s)',
    category: 'Music beds',
    duration: 30,
    render: (c) => {
      const bus = c.createGain()
      bus.gain.value = 0.8
      bus.connect(c.destination)
      const beat = 60 / 118
      const prog = [[N(60), N(64), N(67)], [N(55), N(59), N(62)], [N(57), N(60), N(64)], [N(53), N(57), N(60)]]
      for (let bar = 0; bar * 4 * beat < 30 - 0.1; bar++) {
        const t = bar * 4 * beat
        for (let b = 0; b < 8; b++) chord(c, t + (b * beat) / 2, beat / 2.2, prog[bar % 4], bus, 0.025, 'square')
        for (let b = 0; b < 4; b++) {
          kick(c, t + b * beat, bus, 0.7)
          if (b % 2 === 1) snare(c, t + b * beat, bus, 0.25)
          hat(c, t + b * beat + beat / 2, bus, 0.1)
        }
        tone(c, 'sine', prog[bar % 4][0] / 2, prog[bar % 4][0] / 2, t, 4 * beat * 0.95, 0.25, 0.01, bus)
      }
    }
  },
  { id: 'amb-wind', name: 'Wind', category: 'Ambience', duration: 15, render: (c) => { noise(c, 0, 14.9, 'bandpass', 400, 700, 0.35, 3, 0.6) } },
  { id: 'amb-rain', name: 'Rain', category: 'Ambience', duration: 15, render: (c) => { noise(c, 0, 14.9, 'highpass', 1500, 1700, 0.25, 1, 0.5); for (let i = 0; i < 120; i++) noise(c, (i * 0.123) % 14.5, 0.02, 'bandpass', 3000 + (i % 7) * 400, 3000, 0.12, 0.001, 3) } }
]

function toWav(buf: AudioBuffer): ArrayBuffer {
  const ch = buf.numberOfChannels
  const len = buf.length
  const rate = buf.sampleRate
  const out = new ArrayBuffer(44 + len * ch * 2)
  const v = new DataView(out)
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF')
  v.setUint32(4, 36 + len * ch * 2, true)
  w(8, 'WAVE')
  w(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, ch, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * ch * 2, true)
  v.setUint16(32, ch * 2, true)
  v.setUint16(34, 16, true)
  w(36, 'data')
  v.setUint32(40, len * ch * 2, true)
  const chans = Array.from({ length: ch }, (_, i) => buf.getChannelData(i))
  let o = 44
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]))
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true)
      o += 2
    }
  }
  return out
}

/** Render a sound to a WAV file (cached) and return its path. */
export async function renderSound(def: SoundDef): Promise<string> {
  const dir = await window.api.generatedDir()
  const path = `${dir}/${def.id}.wav`
  const [exists] = await window.api.exists([path])
  if (exists) return path
  const ctx = new OfflineAudioContext(2, Math.ceil(def.duration * 48000), 48000)
  // gentle limiter so synthesised layers never clip
  def.render(ctx)
  const buf = await ctx.startRendering()
  let peak = 0
  for (let c = 0; c < buf.numberOfChannels; c++) for (const s of buf.getChannelData(c)) peak = Math.max(peak, Math.abs(s))
  if (peak > 0.95) for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < d.length; i++) d[i] *= 0.95 / peak
  }
  await window.api.writeWav(path, toWav(buf))
  return path
}

export { toWav }
