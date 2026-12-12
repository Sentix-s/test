/**
 * "Baked" processing: operations that are done offline by FFmpeg and produce
 * a new media file which then replaces the clip's source (like CapCut does
 * for reverse / stabilisation / smooth slow motion).
 */
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile, rename } from 'node:fs/promises'
import { join, basename, extname } from 'node:path'
import type { BakeOp, BakeRequest } from '../../shared/ipc'
import { cacheRoot } from './media'
import { ffmpeg, ffmpegPath, run } from './run'

let filterCache: string | null = null
export async function hasFilter(name: string): Promise<boolean> {
  if (filterCache === null) {
    try {
      const r = await run(ffmpegPath(), ['-hide_banner', '-filters'], { collectStdout: true })
      filterCache = r.stdout.toString()
    } catch {
      filterCache = ''
    }
  }
  return new RegExp(`\\s${name}\\s`).test(filterCache)
}

function stamp() {
  return Date.now().toString(36)
}

async function outDir(): Promise<string> {
  const d = join(cacheRoot(), 'derived')
  await mkdir(d, { recursive: true })
  return d
}

function slug(path: string) {
  return basename(path, extname(path)).replace(/[^\w-]+/g, '_').slice(0, 40)
}

const VIDEO_OUT = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-g', '15']
const AUDIO_OUT = ['-c:a', 'aac', '-b:a', '256k']

export interface BakeResult {
  path: string
  /** Offset inside the new file that corresponds to the requested start. */
  offset: number
}

const VOICE_CHAIN = 'highpass=f=80,lowpass=f=14000,afftdn=nr=12:nf=-40,equalizer=f=200:t=q:w=1:g=-2,equalizer=f=3000:t=q:w=1.2:g=3,equalizer=f=6500:t=q:w=1.5:g=1.5,acompressor=threshold=-20dB:ratio=3:attack=10:release=120:makeup=3,alimiter=limit=0.95'

export async function bake(req: BakeRequest, onProgress: (p: number, stage?: string) => void, signal?: AbortSignal): Promise<BakeResult> {
  const d = await outDir()
  const base = join(d, `${slug(req.mediaPath)}_${req.bake.op}_${stamp()}`)
  const range = ['-ss', req.start.toFixed(3), '-t', req.duration.toFixed(3)]
  const dur = req.duration
  const op: BakeOp = req.bake
  switch (op.op) {
    case 'reverse':
      return { path: await reverse(req, base, onProgress, signal), offset: 0 }
    case 'stabilize': {
      const out = `${base}.mp4`
      const shake = Math.round(4 + op.strength * 6)
      if (await hasFilter('vidstabdetect')) {
        const trf = `${base}.trf`
        // vidstab wants a relative/simple path on Windows (colons in the filter arg)
        const cwd = d
        const trfName = basename(trf)
        await ffmpeg([...range, '-i', req.mediaPath, '-vf', `vidstabdetect=shakiness=${shake}:accuracy=15:result=${trfName}`, '-f', 'null', '-'], {
          duration: dur,
          onProgress: (p) => onProgress(p * 0.5, 'Analysing motion'),
          signal,
          cwd
        })
        await ffmpeg(
          [...range, '-i', req.mediaPath, '-vf', `vidstabtransform=input=${trfName}:smoothing=${Math.round(10 + op.strength * 30)}:zoom=0:optzoom=1,unsharp=5:5:0.6:3:3:0.3`, ...VIDEO_OUT, ...(req.hasAudio ? AUDIO_OUT : ['-an']), out],
          { duration: dur, onProgress: (p) => onProgress(0.5 + p * 0.5, 'Stabilising'), signal, cwd }
        )
        await rm(trf, { force: true })
      } else {
        await ffmpeg([...range, '-i', req.mediaPath, '-vf', `deshake=rx=${shake * 4}:ry=${shake * 4}`, ...VIDEO_OUT, ...(req.hasAudio ? AUDIO_OUT : ['-an']), out], {
          duration: dur,
          onProgress: (p) => onProgress(p, 'Stabilising'),
          signal
        })
      }
      return { path: out, offset: 0 }
    }
    case 'interpolate': {
      const out = `${base}.mp4`
      // pad the tail so minterpolate keeps the last frames, then cut back to the exact length
      await ffmpeg(
        [...range, '-i', req.mediaPath, '-vf', `tpad=stop_mode=clone:stop=4,minterpolate=fps=${op.fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,trim=duration=${dur.toFixed(3)}`, ...VIDEO_OUT, ...(req.hasAudio ? AUDIO_OUT : ['-an']), out],
        { duration: dur, onProgress: (p) => onProgress(p, 'Interpolating frames'), signal }
      )
      return { path: out, offset: 0 }
    }
    case 'motionBlur': {
      const out = `${base}.mp4`
      const n = Math.max(2, Math.min(9, Math.round(op.frames)))
      await ffmpeg([...range, '-i', req.mediaPath, '-vf', `tmix=frames=${n}:weights='${Array(n).fill(1).join(' ')}'`, ...VIDEO_OUT, ...(req.hasAudio ? AUDIO_OUT : ['-an']), out], {
        duration: dur,
        onProgress: (p) => onProgress(p, 'Blending frames'),
        signal
      })
      return { path: out, offset: 0 }
    }
    case 'denoise':
    case 'voiceEnhance': {
      const nr = op.op === 'denoise' ? Math.round(6 + op.strength * 30) : 12
      const af = op.op === 'denoise' ? `afftdn=nr=${nr}:nf=-35:tn=1,highpass=f=60` : VOICE_CHAIN
      const out = req.hasVideo ? `${base}.mp4` : `${base}.m4a`
      const v = req.hasVideo ? ['-c:v', 'copy'] : ['-vn']
      // Stream copy of video must start on a keyframe: re-encode to be frame exact.
      const vcodec = req.hasVideo ? VIDEO_OUT : v
      await ffmpeg([...range, '-i', req.mediaPath, '-af', af, ...vcodec, ...AUDIO_OUT, out], {
        duration: dur,
        onProgress: (p) => onProgress(p, op.op === 'denoise' ? 'Reducing noise' : 'Enhancing voice'),
        signal
      })
      return { path: out, offset: 0 }
    }
    case 'upscale': {
      const out = `${base}.mp4`
      const f = op.factor
      await ffmpeg(
        [...range, '-i', req.mediaPath, '-vf', `scale=iw*${f}:ih*${f}:flags=lanczos,unsharp=5:5:0.8:5:5:0.0`, ...VIDEO_OUT, ...(req.hasAudio ? AUDIO_OUT : ['-an']), out],
        { duration: dur, onProgress: (p) => onProgress(p, 'Upscaling'), signal }
      )
      return { path: out, offset: 0 }
    }
  }
}

/**
 * Reverse in chunks so memory stays bounded (the `reverse` filter buffers
 * the whole input): reverse each chunk, then concatenate in reverse order.
 */
async function reverse(req: BakeRequest, base: string, onProgress: (p: number, stage?: string) => void, signal?: AbortSignal): Promise<string> {
  const CHUNK = 4
  const n = Math.max(1, Math.ceil(req.duration / CHUNK))
  const parts: string[] = []
  const tmpDir = `${base}_parts`
  await mkdir(tmpDir, { recursive: true })
  try {
    for (let i = 0; i < n; i++) {
      const s = req.start + i * CHUNK
      const len = Math.min(CHUNK, req.start + req.duration - s)
      const part = join(tmpDir, `p${i}.mp4`)
      const vf = req.hasVideo ? ['-vf', 'reverse', ...VIDEO_OUT] : ['-vn']
      const af = req.hasAudio ? ['-af', 'areverse', ...AUDIO_OUT] : ['-an']
      await ffmpeg(['-ss', s.toFixed(3), '-t', len.toFixed(3), '-i', req.mediaPath, ...vf, ...af, part], {
        duration: len,
        onProgress: (p) => onProgress((i + p) / n * 0.95, 'Reversing'),
        signal
      })
      parts.push(part)
    }
    const list = join(tmpDir, 'list.txt')
    await writeFile(list, parts.reverse().map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'))
    const out = `${base}.mp4`
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', `${out}.part.mp4`], { signal })
    await rename(`${out}.part.mp4`, out)
    onProgress(1)
    return out
  } finally {
    if (existsSync(tmpDir)) await rm(tmpDir, { recursive: true, force: true })
  }
}
