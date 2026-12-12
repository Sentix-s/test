import type { Encoder } from '../../shared/export/presets'
import type { HwInfo } from '../../shared/ipc'
import { hasFilter } from './bake'
import { ffmpeg, ffmpegPath, run } from './run'

const CANDIDATES: Encoder[] = [
  'libx264',
  'libx265',
  'libvpx-vp9',
  'libsvtav1',
  'libaom-av1',
  'prores_ks',
  'h264_nvenc',
  'hevc_nvenc',
  'av1_nvenc',
  'h264_qsv',
  'hevc_qsv',
  'av1_qsv',
  'h264_amf',
  'hevc_amf',
  'av1_amf',
  'h264_videotoolbox',
  'hevc_videotoolbox'
]

let cached: Promise<HwInfo> | null = null

/** Encoders compiled into FFmpeg, and the hardware ones that actually work here. */
export function hwInfo(): Promise<HwInfo> {
  cached ??= (async () => {
    let list = ''
    try {
      list = (await run(ffmpegPath(), ['-hide_banner', '-encoders'], { collectStdout: true })).stdout.toString()
    } catch {
      /* ignore */
    }
    const encoders = CANDIDATES.filter((e) => new RegExp(`\\s${e}\\s`).test(list))
    const available: Encoder[] = []
    for (const e of encoders) {
      if (e.startsWith('lib') || e === 'prores_ks') {
        available.push(e)
        continue
      }
      // A hardware encoder is only usable if a tiny test encode succeeds.
      try {
        await ffmpeg(['-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=30', '-frames:v', '3', '-pix_fmt', e.endsWith('_qsv') ? 'nv12' : 'yuv420p', '-c:v', e, '-f', 'null', '-'])
        available.push(e)
      } catch {
        /* not usable on this machine */
      }
    }
    return { encoders, available, vidstab: await hasFilter('vidstabdetect') }
  })()
  return cached
}
