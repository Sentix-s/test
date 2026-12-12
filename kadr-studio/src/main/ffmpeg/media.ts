/**
 * Media preprocessing: filmstrip thumbnails, waveform peaks, preview proxies,
 * raw PCM extraction (for AI) and single-frame grabs. Results are cached on
 * disk keyed by file path + size + mtime.
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { ffmpeg, limiter } from './run'

export function cacheRoot(): string {
  return process.env.KADR_CACHE_DIR || join(app.getPath('userData'), 'cache')
}

export async function cacheKey(path: string): Promise<string> {
  const st = await stat(path)
  return createHash('sha1').update(`${path}|${st.size}|${st.mtimeMs}`).digest('hex').slice(0, 20)
}

async function dir(...parts: string[]): Promise<string> {
  const d = join(cacheRoot(), ...parts)
  await mkdir(d, { recursive: true })
  return d
}

const thumbLimit = limiter(3)

export function thumbInterval(duration: number): number {
  if (duration <= 0) return 1
  return Math.max(1, Math.ceil(duration / 240))
}

/**
 * Generate filmstrip thumbnails. Calls `onFrame(index, path)` as frames
 * become available (cached ones immediately). Uses fast input seeking so long
 * files are never fully decoded.
 */
export async function thumbnails(
  path: string,
  duration: number,
  isImage: boolean,
  onFrame: (index: number, file: string) => void,
  signal?: AbortSignal
): Promise<{ interval: number; count: number }> {
  const key = await cacheKey(path)
  const d = await dir('thumbs', key)
  if (isImage) {
    const f = join(d, '0.jpg')
    if (!existsSync(f)) await ffmpeg(['-i', path, '-frames:v', '1', '-vf', 'scale=-2:96', '-q:v', '4', f], { signal })
    onFrame(0, f)
    return { interval: 1, count: 1 }
  }
  const interval = thumbInterval(duration)
  const count = Math.max(1, Math.ceil(duration / interval))
  // order: first, then a coarse pass, then fill — so the strip appears quickly
  const order: number[] = []
  const seen = new Set<number>()
  for (const step of [16, 4, 1]) {
    for (let i = 0; i < count; i += step) if (!seen.has(i)) {
      seen.add(i)
      order.push(i)
    }
  }
  await Promise.all(
    order.map((i) =>
      thumbLimit(async () => {
        if (signal?.aborted) return
        const f = join(d, `${i}.jpg`)
        if (!existsSync(f)) {
          const t = Math.min(Math.max(0, duration - 0.05), i * interval + Math.min(interval / 2, 0.5))
          try {
            await ffmpeg(['-ss', t.toFixed(3), '-i', path, '-frames:v', '1', '-an', '-vf', 'scale=-2:96', '-q:v', '5', f], { signal })
          } catch {
            return
          }
        }
        if (existsSync(f)) onFrame(i, f)
      })
    )
  )
  return { interval, count }
}

const PEAK_RATE = 100 // peaks per second

/** Waveform peaks (0..255 abs max per 10 ms), cached as a binary file. */
export async function waveform(path: string, signal?: AbortSignal): Promise<{ rate: number; peaks: Uint8Array }> {
  const key = await cacheKey(path)
  const d = await dir('waves')
  const f = join(d, `${key}.bin`)
  if (existsSync(f)) return { rate: PEAK_RATE, peaks: new Uint8Array(await readFile(f)) }
  const SR = 8000
  const per = SR / PEAK_RATE
  const peaks: number[] = []
  let acc = 0
  let n = 0
  let carry: Buffer | null = null
  await ffmpeg(['-i', path, '-vn', '-ac', '1', '-ar', String(SR), '-f', 's16le', 'pipe:1'], {
    signal,
    onStdout: (chunk) => {
      let buf = chunk
      if (carry) {
        buf = Buffer.concat([carry, chunk])
        carry = null
      }
      const len = buf.length - (buf.length % 2)
      if (len < buf.length) carry = buf.subarray(len)
      for (let i = 0; i < len; i += 2) {
        const v = Math.abs(buf.readInt16LE(i))
        if (v > acc) acc = v
        if (++n >= per) {
          peaks.push(Math.min(255, Math.round(Math.sqrt(acc / 32768) * 255)))
          acc = 0
          n = 0
        }
      }
    }
  })
  if (n > 0) peaks.push(Math.min(255, Math.round(Math.sqrt(acc / 32768) * 255)))
  const out = Uint8Array.from(peaks)
  await writeFile(f, out)
  return { rate: PEAK_RATE, peaks: out }
}

/** Create a low-resolution, short-GOP proxy for smooth preview of heavy media. */
export async function makeProxy(
  path: string,
  duration: number,
  height: number,
  onProgress: (p: number) => void,
  signal?: AbortSignal
): Promise<string> {
  const key = await cacheKey(path)
  const d = await dir('proxies')
  const out = join(d, `${key}_${height}.mp4`)
  if (existsSync(out)) return out
  const tmp = `${out}.part.mp4`
  await ffmpeg(
    [
      '-i', path,
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', `scale=-2:'min(${height},ih)':flags=bilinear,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-g', '12', '-bf', '0',
      '-c:a', 'aac', '-b:a', '160k', '-ac', '2',
      '-movflags', '+faststart', tmp
    ],
    { duration, onProgress, signal }
  )
  await rename(tmp, out)
  return out
}

/** Decode a range of audio to mono float32 PCM at `rate` Hz (AI transcription). */
export async function pcm(path: string, start: number, duration: number, rate = 16000, signal?: AbortSignal): Promise<Float32Array> {
  const res = await ffmpeg(
    ['-ss', start.toFixed(3), '-t', duration.toFixed(3), '-i', path, '-vn', '-ac', '1', '-ar', String(rate), '-f', 'f32le', 'pipe:1'],
    { collectStdout: true, signal }
  )
  const b = res.stdout
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.byteLength - (b.byteLength % 4))))
}

/**
 * Decode a range of a video as raw frames at a small size (gray or RGB) in
 * one FFmpeg run. Used by analysis tools (reframe, motion tracking); it never
 * holds more than width*height*frames bytes, which callers keep small.
 */
export async function rawFrames(
  path: string,
  start: number,
  duration: number,
  fps: number,
  width: number,
  height: number,
  gray: boolean,
  signal?: AbortSignal,
  onProgress?: (p: number) => void
): Promise<Uint8Array> {
  const res = await ffmpeg(
    ['-ss', start.toFixed(3), '-t', duration.toFixed(3), '-i', path, '-an', '-vf', `fps=${fps},scale=${width}:${height}:flags=area`, '-pix_fmt', gray ? 'gray' : 'rgb24', '-f', 'rawvideo', 'pipe:1'],
    { collectStdout: true, signal, duration, onProgress }
  )
  return new Uint8Array(res.stdout.buffer, res.stdout.byteOffset, res.stdout.byteLength)
}

/** Grab one frame as JPEG (used for filter thumbnails and poster frames). */
export async function grabFrame(path: string, time: number, height = 180): Promise<string> {
  const key = await cacheKey(path)
  const d = await dir('frames')
  const f = join(d, `${key}_${Math.round(time * 1000)}_${height}.jpg`)
  if (!existsSync(f)) await ffmpeg(['-ss', Math.max(0, time).toFixed(3), '-i', path, '-frames:v', '1', '-an', '-vf', `scale=-2:${height}`, '-q:v', '3', f])
  return f
}

export async function clearCache(): Promise<void> {
  await rm(cacheRoot(), { recursive: true, force: true })
}
