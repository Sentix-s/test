import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import type { ProbeResult } from '../../shared/ipc'
import { ffprobe } from './run'

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.tif', '.tiff', '.avif'])

function parseRate(r?: string): number {
  if (!r) return 0
  const [a, b] = r.split('/').map(Number)
  if (!b) return a || 0
  return a / b
}

export async function probe(path: string): Promise<ProbeResult> {
  const st = await stat(path)
  const { stdout } = await ffprobe(['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path])
  const data = JSON.parse(stdout.toString())
  const streams: any[] = data.streams ?? []
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const a = streams.find((s) => s.codec_type === 'audio')
  const ext = extname(path).toLowerCase()
  const isImage = IMAGE_EXT.has(ext) && (!v || !Number(data.format?.duration) || ext !== '.gif')
  let duration = Number(data.format?.duration) || Number(v?.duration) || Number(a?.duration) || 0
  let rotation = 0
  const sd = v?.side_data_list?.find((x: any) => x.rotation !== undefined)
  if (sd) rotation = Number(sd.rotation) || 0
  else if (v?.tags?.rotate) rotation = Number(v.tags.rotate) || 0
  let width = Number(v?.width) || 0
  let height = Number(v?.height) || 0
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width]
  const pixFmt: string = v?.pix_fmt ?? ''
  const alphaTag = v?.tags?.alpha_mode === '1' || v?.tags?.ALPHA_MODE === '1'
  const hasAlpha = /yuva|rgba|bgra|argb|abgr|gbrap|ya8|pal8/.test(pixFmt) || alphaTag
  if (isImage) duration = 0
  return {
    kind: isImage ? 'image' : v ? 'video' : 'audio',
    duration,
    width,
    height,
    fps: v ? parseRate(v.avg_frame_rate) || parseRate(v.r_frame_rate) || 30 : 0,
    hasAudio: !!a,
    hasVideo: !!v,
    hasAlpha,
    videoCodec: v?.codec_name,
    audioCodec: a?.codec_name,
    sampleRate: a ? Number(a.sample_rate) : undefined,
    channels: a ? Number(a.channels) : undefined,
    rotation,
    size: st.size,
    mtimeMs: st.mtimeMs
  }
}
