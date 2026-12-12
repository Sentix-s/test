import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { app } from 'electron'
import ffmpegStatic from 'ffmpeg-static'
import ffprobeStatic from 'ffprobe-static'

function unpacked(p: string): string {
  return p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')
}

let ffmpegOverride: string | null = null

export function ffmpegPath(): string {
  if (ffmpegOverride) return ffmpegOverride
  const env = process.env.KADR_FFMPEG
  if (env && existsSync(env)) return env
  return unpacked(ffmpegStatic as unknown as string)
}

export function ffprobePath(): string {
  const env = process.env.KADR_FFPROBE
  if (env && existsSync(env)) return env
  return unpacked(ffprobeStatic.path)
}

export function setFfmpegOverride(p: string | null) {
  ffmpegOverride = p
}

export interface RunOptions {
  /** Total duration of the output (s), enables progress reporting. */
  duration?: number
  onProgress?: (p: number) => void
  signal?: AbortSignal
  /** Collect stdout as a Buffer (for small outputs). */
  collectStdout?: boolean
  onStdout?: (chunk: Buffer) => void
  cwd?: string
}

export interface RunResult {
  code: number
  stderr: string
  stdout: Buffer
}

const running = new Set<ChildProcess>()
app?.on?.('will-quit', () => {
  for (const p of running) p.kill('SIGKILL')
})

function parseTime(s: string): number {
  const m = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s)
  if (!m) return 0
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

/** Run a binary; resolves on exit, rejects on non-zero exit (unless aborted). */
export function run(bin: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true, cwd: opts.cwd })
    running.add(child)
    let stderr = ''
    const out: Buffer[] = []
    child.stdout.on('data', (d: Buffer) => {
      if (opts.collectStdout) out.push(d)
      opts.onStdout?.(d)
    })
    child.stderr.on('data', (d: Buffer) => {
      const s = d.toString()
      stderr += s
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000)
      if (opts.duration && opts.onProgress) {
        const m = /time=(\S+)/g
        let last: RegExpExecArray | null = null
        let mm: RegExpExecArray | null
        while ((mm = m.exec(s))) last = mm
        if (last) opts.onProgress(Math.min(1, parseTime(last[1]) / opts.duration))
      }
    })
    const onAbort = () => child.kill('SIGKILL')
    opts.signal?.addEventListener('abort', onAbort)
    child.on('error', (e) => {
      running.delete(child)
      reject(e)
    })
    child.on('close', (code) => {
      running.delete(child)
      opts.signal?.removeEventListener('abort', onAbort)
      if (opts.signal?.aborted) return reject(new Error('cancelled'))
      const res = { code: code ?? -1, stderr, stdout: Buffer.concat(out) }
      if (code === 0) resolve(res)
      else reject(Object.assign(new Error(`ffmpeg exited with ${code}: ${stderr.split('\n').slice(-6).join('\n')}`), res))
    })
  })
}

export function ffmpeg(args: string[], opts?: RunOptions) {
  return run(ffmpegPath(), ['-hide_banner', '-nostdin', '-y', ...args], opts)
}

export function ffprobe(args: string[], opts?: RunOptions) {
  return run(ffprobePath(), ['-hide_banner', ...args], { ...opts, collectStdout: true })
}

/** Simple concurrency limiter for background jobs. */
export function limiter(max: number) {
  let active = 0
  const queue: (() => void)[] = []
  const next = () => {
    if (active >= max || !queue.length) return
    active++
    queue.shift()!()
  }
  return function <T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        fn()
          .then(resolve, reject)
          .finally(() => {
            active--
            next()
          })
      })
      next()
    })
  }
}
