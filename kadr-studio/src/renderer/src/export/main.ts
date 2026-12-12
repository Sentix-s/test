/**
 * Export renderer (hidden, node-enabled window).
 *
 * 1. Audio: the timeline is mixed offline in 30 s chunks through the same
 *    processing chain as the preview and written to a temporary WAV.
 * 2. Video: every source clip is decoded by its own FFmpeg process (raw YUV
 *    frames on a pipe, scaled to the size actually needed); each output frame
 *    is composited on the GPU with the preview compositor, read back as
 *    YUV 4:2:0 and piped into the encoder FFmpeg process together with the WAV.
 *
 * Nothing is loaded whole into memory: decoders stream, audio is chunked.
 */
import { encodeArgs, type ExportSettings } from '@shared/export/presets'
import type { ExportProgress, ExportRequest } from '@shared/ipc'
import { sourceTime } from '@shared/speed'
import { clipEnd, mediaById, projectDuration } from '@shared/timeline/query'
import type { MediaClip, MediaItem, Project, StickerClip, TextClip } from '@shared/types'
import { buildChain, clipGainAt, clipHasAudio, voiceRegions } from '../engine/audio/chain'
import { Compositor, type FrameData, type FrameProvider } from '../engine/compositor'
import { stickerBitmap } from '../engine/sources/stickers'
import { toWav } from '../lib/sfx'
import '../styles/fonts.css'

const req = (window as any).require as NodeRequire
const { ipcRenderer } = req('electron')
const cp = req('node:child_process') as typeof import('node:child_process')
const fs = req('node:fs') as typeof import('node:fs')
const path = req('node:path') as typeof import('node:path')

type Job = ExportRequest & { ffmpeg: string; ffprobe: string; tmpDir: string }

let cancelled = false
const procs = new Set<import('node:child_process').ChildProcess>()

function send(p: ExportProgress) {
  ipcRenderer.send('export:progress', p)
}

ipcRenderer.on('export:cancel', () => {
  cancelled = true
  for (const p of procs) p.kill('SIGKILL')
})

class Cancelled extends Error {
  constructor() {
    super('cancelled')
  }
}
const check = () => {
  if (cancelled) throw new Cancelled()
}

// ------------------------------------------------------------------ helpers

function spawn(bin: string, args: string[]) {
  const p = cp.spawn(bin, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  procs.add(p)
  let err = ''
  p.stderr!.on('data', (d: Buffer) => {
    err = (err + d.toString()).slice(-6000)
  })
  const done = new Promise<void>((resolve, reject) => {
    p.on('error', reject)
    p.on('close', (code) => {
      procs.delete(p)
      if (code === 0 || cancelled) resolve()
      else reject(new Error(`FFmpeg exited with code ${code}:\n${err.split('\n').slice(-12).join('\n')}`))
    })
  })
  return { p, done, stderr: () => err }
}

/** Reads fixed-size frames from a child's stdout with backpressure. */
class FrameReader {
  private chunks: Buffer[] = []
  private size = 0
  private ended = false
  private waiter: (() => void) | null = null
  constructor(
    private stream: NodeJS.ReadableStream,
    private frameBytes: number
  ) {
    stream.on('data', (d: Buffer) => {
      this.chunks.push(d)
      this.size += d.length
      if (this.size > frameBytes * 4) stream.pause()
      this.waiter?.()
    })
    stream.on('end', () => {
      this.ended = true
      this.waiter?.()
    })
  }
  async next(): Promise<Buffer | null> {
    while (this.size < this.frameBytes) {
      if (this.ended) return null
      this.stream.resume()
      await new Promise<void>((r) => (this.waiter = r))
      this.waiter = null
    }
    const out = Buffer.allocUnsafe(this.frameBytes)
    let off = 0
    while (off < this.frameBytes) {
      const c = this.chunks[0]
      const take = Math.min(c.length, this.frameBytes - off)
      c.copy(out, off, 0, take)
      off += take
      if (take === c.length) this.chunks.shift()
      else this.chunks[0] = c.subarray(take)
    }
    this.size -= this.frameBytes
    if (this.size < this.frameBytes * 2) this.stream.resume()
    return out
  }
}

/** Write to a stream honouring backpressure. */
function write(stream: NodeJS.WritableStream, data: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = stream.write(data, (err) => err && reject(err))
    if (ok) resolve()
    else stream.once('drain', resolve)
  })
}

// ------------------------------------------------------------------ audio

function decodeAudio(job: Job, m: MediaItem, srcStart: number, srcDur: number, tempo: number, preserve: boolean, rate: number): Promise<Float32Array> {
  // Speed with pitch preservation uses atempo (chained within 0.5..2), else resampling.
  const filters: string[] = []
  if (Math.abs(tempo - 1) > 1e-3) {
    if (preserve) {
      let t = tempo
      while (t > 2) {
        filters.push('atempo=2')
        t /= 2
      }
      while (t < 0.5) {
        filters.push('atempo=0.5')
        t /= 0.5
      }
      filters.push(`atempo=${t.toFixed(5)}`)
    } else filters.push(`asetrate=${Math.round(rate * tempo)}`, `aresample=${rate}`)
  }
  const args = ['-v', 'error', '-ss', Math.max(0, srcStart).toFixed(4), '-t', Math.max(0.01, srcDur).toFixed(4), '-i', m.path, '-vn', '-ac', '2', '-ar', String(rate)]
  if (filters.length) args.push('-af', filters.join(','))
  args.push('-f', 'f32le', 'pipe:1')
  return new Promise((resolve, reject) => {
    const { p, done } = spawn(job.ffmpeg, args)
    const out: Buffer[] = []
    p.stdout!.on('data', (d: Buffer) => out.push(d))
    done.then(() => {
      const b = Buffer.concat(out)
      resolve(new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4)))
    }, reject)
  })
}

/** Render the mix for [t0, t1) to a 16-bit WAV file. */
async function renderAudio(job: Job, project: Project, t0: number, t1: number, outPath: string, onProgress: (p: number) => void) {
  const rate = job.settings.sampleRate
  const CHUNK = 30
  const PRE = 4 // pre-roll for reverb tails / compressor state
  const total = Math.ceil((t1 - t0) * rate)
  const fd = fs.openSync(outPath, 'w')
  // header with placeholder sizes; patched at the end
  fs.writeSync(fd, Buffer.from(toWav({ numberOfChannels: 2, length: 0, sampleRate: rate, getChannelData: () => new Float32Array(0) } as unknown as AudioBuffer)))
  const regions = voiceRegions(project)
  const clips = Object.values(project.clips).filter((c): c is MediaClip => c.type === 'media' && clipHasAudio(project, c))
  let written = 0
  for (let cs = t0; cs < t1 - 1e-9; cs += CHUNK) {
    check()
    const ce = Math.min(t1, cs + CHUNK)
    const pre = Math.min(PRE, cs - t0 >= 0 ? cs : 0)
    const start = cs - pre
    const len = Math.ceil((ce - start) * rate)
    const ctx = new OfflineAudioContext(2, Math.max(1, len), rate)
    for (const c of clips) {
      const a = Math.max(start, c.start)
      const b = Math.min(ce, clipEnd(c))
      if (b <= a) continue
      const m = mediaById(project, c.mediaId)!
      const lt0 = a - c.start
      const lt1 = b - c.start
      // piecewise constant speed segments (speed curves are sampled)
      const segs: [number, number][] = []
      if (c.speedCurve) {
        const n = Math.max(1, Math.ceil((lt1 - lt0) / 0.25))
        for (let i = 0; i < n; i++) segs.push([lt0 + ((lt1 - lt0) * i) / n, lt0 + ((lt1 - lt0) * (i + 1)) / n])
      } else segs.push([lt0, lt1])
      const chain = buildChain(ctx, c.audio)
      chain.output.connect(ctx.destination)
      // gain automation: keyframes, fades, ducking, track volume (every 10 ms)
      const g = chain.gain.gain
      g.setValueAtTime(clipGainAt(project, c, lt0, regions), Math.max(0, a - start))
      for (let t = lt0; t <= lt1; t += 0.01) g.linearRampToValueAtTime(clipGainAt(project, c, t, regions), Math.max(0, c.start + t - start))
      for (const [s0, s1] of segs) {
        const src0 = sourceTime(c, s0)
        const src1 = sourceTime(c, s1)
        const tempo = Math.max(0.05, (src1 - src0) / Math.max(1e-6, s1 - s0))
        const pcm = await decodeAudio(job, m, src0, src1 - src0, tempo, c.audio.pitchPreserve, rate)
        check()
        const frames = Math.floor(pcm.length / 2)
        if (!frames) continue
        const buf = ctx.createBuffer(2, frames, rate)
        const L = buf.getChannelData(0)
        const R = buf.getChannelData(1)
        for (let i = 0; i < frames; i++) {
          L[i] = pcm[i * 2]
          R[i] = pcm[i * 2 + 1]
        }
        const node = ctx.createBufferSource()
        node.buffer = buf
        node.connect(chain.input)
        node.start(Math.max(0, c.start + s0 - start), 0, s1 - s0)
      }
    }
    const out = await ctx.startRendering()
    check()
    const skip = Math.round(pre * rate)
    const n = Math.min(out.length - skip, total - written)
    const L = out.getChannelData(0)
    const R = out.getChannelData(1)
    const pcm = Buffer.allocUnsafe(n * 4)
    for (let i = 0; i < n; i++) {
      pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[skip + i])) * 32767), i * 4)
      pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[skip + i])) * 32767), i * 4 + 2)
    }
    fs.writeSync(fd, pcm)
    written += n
    onProgress(written / total)
  }
  // patch RIFF sizes
  const hdr = Buffer.alloc(4)
  hdr.writeUInt32LE(36 + written * 4)
  fs.writeSync(fd, hdr, 0, 4, 4)
  hdr.writeUInt32LE(written * 4)
  fs.writeSync(fd, hdr, 0, 4, 40)
  fs.closeSync(fd)
}

// ------------------------------------------------------------------ video sources

interface Decoder {
  reader: FrameReader
  w: number
  h: number
  alpha: boolean
  fps: number
  /** source time of the next frame to be read */
  nextTime: number
  current: FrameData | null
  currentTime: number
  stop: () => void
}

class ExportProvider implements FrameProvider {
  private decoders = new Map<string, Decoder>()
  private images = new Map<string, ImageBitmap>()
  private stickers = new Map<string, ImageBitmap>()
  private frozen = new Map<string, FrameData>()
  constructor(
    private job: Job,
    private outW: number,
    private outH: number
  ) {}

  async preload(project: Project) {
    for (const c of Object.values(project.clips)) {
      if (c.type === 'sticker') {
        const s = c as StickerClip
        if (!this.stickers.has(s.stickerId)) {
          const b = await stickerBitmap(s.stickerId)
          if (b) this.stickers.set(s.stickerId, b)
        }
      }
      if (c.type === 'text') {
        const st = (c as TextClip).style
        await document.fonts.load(`${st.italic ? 'italic ' : ''}${st.fontWeight} 64px "${st.fontFamily}"`).catch(() => {})
      }
      if (c.type === 'media') {
        const m = mediaById(project, c.mediaId)
        if (m?.kind === 'image' && !this.images.has(m.id)) {
          const blob = await (await fetch(`media://file/${encodeURIComponent(m.path)}`)).blob()
          this.images.set(m.id, await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
        }
      }
    }
  }

  /** Decode size: no larger than what the clip can show at the output size. */
  private decodeSize(clip: MediaClip, m: MediaItem) {
    const crop = clip.transform.crop
    const visW = m.width * (1 - crop.left - crop.right)
    const visH = m.height * (1 - crop.top - crop.bottom)
    const fit = Math.min(this.outW / visW, this.outH / visH)
    const maxOf = (p: string, v: number) => Math.max(v, ...(clip.keyframes[p] ?? []).map((k) => k.v))
    const sc = maxOf('transform.scale', clip.transform.scale) * Math.max(maxOf('transform.scaleX', clip.transform.scaleX), maxOf('transform.scaleY', clip.transform.scaleY))
    const k = Math.min(1, fit * sc * 1.05)
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
    return { w: even(m.width * k), h: even(m.height * k) }
  }

  private openDecoder(clip: MediaClip, m: MediaItem, srcTime: number): Decoder {
    const { w, h } = this.decodeSize(clip, m)
    const alpha = m.hasAlpha
    const fps = Math.min(120, m.fps > 1 ? m.fps : 30)
    const args = ['-v', 'error']
    if (alpha && m.videoCodec === 'vp9') args.push('-c:v', 'libvpx-vp9')
    else if (alpha && m.videoCodec === 'vp8') args.push('-c:v', 'libvpx')
    args.push('-ss', Math.max(0, srcTime).toFixed(4), '-i', m.path, '-an', '-sn', '-vf', `fps=${fps},scale=${w}:${h}:flags=bicubic:out_color_matrix=bt709:out_range=tv`, '-pix_fmt', alpha ? 'yuva420p' : 'yuv420p', '-f', 'rawvideo', 'pipe:1')
    const { p, done } = spawn(this.job.ffmpeg, args)
    done.catch(() => {})
    const frameBytes = w * h * 1.5 + (alpha ? w * h : 0)
    return {
      reader: new FrameReader(p.stdout!, frameBytes),
      w,
      h,
      alpha,
      fps,
      nextTime: Math.max(0, srcTime),
      current: null,
      currentTime: -1,
      stop: () => {
        p.kill('SIGKILL')
        procs.delete(p)
      }
    }
  }

  private toFrame(buf: Buffer, d: Decoder, key: string): FrameData {
    const ys = d.w * d.h
    const cs = (d.w / 2) * (d.h / 2)
    const u8 = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    return {
      kind: 'yuv',
      y: u8.subarray(0, ys),
      u: u8.subarray(ys, ys + cs),
      v: u8.subarray(ys + cs, ys + 2 * cs),
      a: d.alpha ? u8.subarray(ys + 2 * cs, ys + 2 * cs + ys) : null,
      width: d.w,
      height: d.h,
      key
    }
  }

  /** Advance the clip's decoder to source time `st` (opening/reopening as needed). */
  async prepare(clip: MediaClip, m: MediaItem, st: number) {
    if (m.kind === 'image') return
    if (clip.freeze) {
      if (!this.frozen.has(clip.id)) {
        const d = this.openDecoder(clip, m, clip.in)
        const b = await d.reader.next()
        d.stop()
        if (b) this.frozen.set(clip.id, this.toFrame(Buffer.from(b), d, `${clip.id}:freeze`))
      }
      return
    }
    let d = this.decoders.get(clip.id)
    const half = 0.5 / (d?.fps ?? 30)
    // reopen on backwards jumps or long forward jumps (cheaper to seek)
    if (d && (st < d.currentTime - half - 1e-6 || st > d.nextTime + 3)) {
      d.stop()
      this.decoders.delete(clip.id)
      d = undefined
    }
    if (!d) {
      d = this.openDecoder(clip, m, st)
      this.decoders.set(clip.id, d)
    }
    while (d.nextTime <= st + 0.5 / d.fps || !d.current) {
      const b = await d.reader.next()
      check()
      if (!b) break // end of stream: keep the last frame
      d.current = this.toFrame(b, d, `${clip.id}:${d.nextTime.toFixed(4)}`)
      d.currentTime = d.nextTime
      d.nextTime += 1 / d.fps
    }
  }

  /** Close decoders of clips that ended. */
  release(activeIds: Set<string>) {
    for (const [id, d] of this.decoders) {
      if (!activeIds.has(id)) {
        d.stop()
        this.decoders.delete(id)
      }
    }
  }

  frame(clip: MediaClip, media: MediaItem): FrameData | null {
    if (media.kind === 'image') {
      const b = this.images.get(media.id)
      return b ? { kind: 'element', source: b, width: b.width, height: b.height, key: media.id } : null
    }
    if (clip.freeze) return this.frozen.get(clip.id) ?? null
    return this.decoders.get(clip.id)?.current ?? null
  }

  sticker(id: string) {
    return this.stickers.get(id) ?? null
  }

  dispose() {
    for (const d of this.decoders.values()) d.stop()
    this.decoders.clear()
  }
}

// ------------------------------------------------------------------ main

async function run(job: Job) {
  cancelled = false
  const s: ExportSettings = job.settings
  const project = job.project
  const t0 = s.range ? Math.max(0, s.range.start) : 0
  const t1 = s.range ? Math.min(projectDuration(project), s.range.end) : projectDuration(project)
  const fps = s.fps
  const total = Math.max(1, Math.round((t1 - t0) * fps))
  fs.mkdirSync(job.tmpDir, { recursive: true })
  const wav = path.join(job.tmpDir, `audio-${Date.now()}.wav`)
  const started = performance.now()
  let provider: ExportProvider | null = null
  try {
    const W = s.width
    const H = s.height
    if (t1 - t0 <= 0) throw new Error('Nothing to export: the timeline is empty.')
    // ---- audio
    const hasAudio = s.audioCodec !== 'none' && Object.values(project.clips).some((c) => c.type === 'media' && clipHasAudio(project, c))
    const audioWeight = hasAudio ? 0.08 : 0
    if (hasAudio) {
      send({ progress: 0, stage: 'audio' })
      await renderAudio(job, project, t0, t1, wav, (p) => send({ progress: p * audioWeight, stage: 'audio' }))
    }
    check()

    // ---- video
    const canvas = document.getElementById('c') as HTMLCanvasElement
    const comp = new Compositor(canvas)
    provider = new ExportProvider(job, W, H)
    await provider.preload(project)
    const yuvOk = W % 8 === 0 && H % 2 === 0
    const inArgs = ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', yuvOk ? 'yuv420p' : 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0']
    if (hasAudio) inArgs.push('-i', wav)
    const vf = yuvOk ? [] : ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p']
    const color = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
    const enc = encodeArgs({ ...s, audioCodec: hasAudio ? s.audioCodec : 'none' })
    const args = [...inArgs, ...vf, '-map', '0:v', ...(hasAudio ? ['-map', '1:a'] : []), ...enc, ...color, '-shortest', s.path]
    const encoder = spawn(job.ffmpeg, args)
    const yuv = new Uint8Array(W * H * 1.5)
    // Render natively at the export size: the compositor scales positions,
    // text and pixel-based effect parameters by W / project width.
    const opts = { scale: W / project.settings.width, size: { width: W, height: H } }
    const proj = project
    let lastReport = 0
    for (let i = 0; i < total; i++) {
      check()
      const t = t0 + i / fps
      // advance decoders for every visible media clip
      const active = new Set<string>()
      for (const c of Object.values(proj.clips)) {
        if (c.type !== 'media' || t < c.start - 1e-6 || t >= clipEnd(c) + 1e-6) continue
        // include transition neighbours: clips are visible up to half a transition beyond their edges
        const m = mediaById(proj, c.mediaId)
        if (!m || !m.hasVideo) continue
        active.add(c.id)
        await provider.prepare(c, m, Math.min(Math.max(0, sourceTime(c, Math.max(0, t - c.start))), Math.max(0, m.duration - 0.001)))
      }
      // transitions: the outgoing/incoming clips extend into each other
      for (const tr of proj.transitions) {
        const a = proj.clips[tr.fromClipId] as MediaClip | undefined
        const b = proj.clips[tr.toClipId] as MediaClip | undefined
        if (!a || !b) continue
        const cut = clipEnd(a)
        if (t < cut - tr.duration / 2 || t >= cut + tr.duration / 2) continue
        for (const c of [a, b]) {
          if (c.type !== 'media' || active.has(c.id)) continue
          const m = mediaById(proj, c.mediaId)
          if (!m?.hasVideo) continue
          active.add(c.id)
          // same source time the compositor asks for (see Compositor.source)
          const st = Math.min(Math.max(0, sourceTime(c, Math.max(0, t - c.start))), Math.max(0, m.duration - 0.001))
          await provider.prepare(c, m, Math.min(m.duration, st))
        }
      }
      provider.release(active)
      const target = comp.render(proj, t, provider, opts)
      const frame = yuvOk ? comp.readYuv420(target, proj.settings.background, yuv) : comp.readRgba(target)
      await write(encoder.p.stdin!, frame)
      const now = performance.now()
      if (now - lastReport > 250 || i === total - 1) {
        lastReport = now
        const elapsed = (now - started) / 1000
        const done = i + 1
        const vfps = done / Math.max(0.001, elapsed)
        send({
          progress: audioWeight + (1 - audioWeight) * (done / total) * 0.99,
          stage: 'video',
          fps: vfps,
          etaSec: (total - done) / Math.max(0.01, vfps),
          frame: done,
          totalFrames: total
        })
      }
    }
    provider.dispose()
    encoder.p.stdin!.end()
    send({ progress: 0.995, stage: 'finalizing' })
    await encoder.done
    check()
    const size = fs.statSync(s.path).size
    send({ progress: 1, stage: 'done', outputPath: s.path, message: `${(size / 1e6).toFixed(1)} MB written in ${((performance.now() - started) / 1000).toFixed(1)} s` })
  } catch (e: any) {
    provider?.dispose()
    for (const p of procs) p.kill('SIGKILL')
    if (e instanceof Cancelled || cancelled) {
      try {
        fs.rmSync(s.path, { force: true })
      } catch {
        /* ignore */
      }
      send({ progress: 0, stage: 'cancelled' })
    } else {
      console.error(e)
      send({ progress: 0, stage: 'error', message: String(e?.message ?? e) })
    }
  } finally {
    try {
      fs.rmSync(wav, { force: true })
    } catch {
      /* ignore */
    }
  }
}

ipcRenderer.on('export:job', (_e: unknown, job: Job) => {
  void run(job)
})
