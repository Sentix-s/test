export type Container = 'mp4' | 'mov' | 'mkv' | 'webm'
export type VideoCodec = 'h264' | 'hevc' | 'vp9' | 'av1' | 'prores'
export type Encoder =
  | 'libx264'
  | 'libx265'
  | 'libvpx-vp9'
  | 'libsvtav1'
  | 'libaom-av1'
  | 'prores_ks'
  | 'h264_nvenc'
  | 'hevc_nvenc'
  | 'av1_nvenc'
  | 'h264_qsv'
  | 'hevc_qsv'
  | 'av1_qsv'
  | 'h264_amf'
  | 'hevc_amf'
  | 'av1_amf'
  | 'h264_videotoolbox'
  | 'hevc_videotoolbox'

export interface ExportSettings {
  path: string
  container: Container
  codec: VideoCodec
  encoder: Encoder
  width: number
  height: number
  fps: number
  /** 'crf' quality mode or 'cbr'/'vbr' target bitrate (kbps). */
  rateControl: 'quality' | 'bitrate'
  quality: number // 0..100 (mapped to CRF/CQ)
  bitrateKbps: number
  audioCodec: 'aac' | 'opus' | 'pcm' | 'none'
  audioBitrateKbps: number
  sampleRate: number
  /** Export only this range (seconds), or the whole timeline when null. */
  range: { start: number; end: number } | null
  /** Use the GPU encoder when available. */
  hardware: boolean
}

export const RESOLUTION_PRESETS = [
  { label: '720p', short: 720 },
  { label: '1080p', short: 1080 },
  { label: '1440p', short: 1440 },
  { label: '4K', short: 2160 }
]

export const QUALITY_PRESETS = [
  { id: 'draft', label: 'Draft (fast)', quality: 45 },
  { id: 'good', label: 'Good', quality: 70 },
  { id: 'high', label: 'High', quality: 82 },
  { id: 'master', label: 'Master', quality: 94 }
]

export const PLATFORM_PRESETS = [
  { id: 'youtube', label: 'YouTube (16:9)', aspect: [16, 9], container: 'mp4', codec: 'h264', fps: 30, bitrateKbps: 12000 },
  { id: 'tiktok', label: 'TikTok (9:16)', aspect: [9, 16], container: 'mp4', codec: 'h264', fps: 30, bitrateKbps: 10000 },
  { id: 'shorts', label: 'YouTube Shorts (9:16)', aspect: [9, 16], container: 'mp4', codec: 'h264', fps: 30, bitrateKbps: 10000 },
  { id: 'reels', label: 'Instagram Reels (9:16)', aspect: [9, 16], container: 'mp4', codec: 'h264', fps: 30, bitrateKbps: 8000 },
  { id: 'square', label: 'Instagram Feed (1:1)', aspect: [1, 1], container: 'mp4', codec: 'h264', fps: 30, bitrateKbps: 8000 },
  { id: 'master', label: 'Master (ProRes)', aspect: null, container: 'mov', codec: 'prores', fps: 0, bitrateKbps: 0 }
] as const

export const CONTAINER_CODECS: Record<Container, VideoCodec[]> = {
  mp4: ['h264', 'hevc', 'av1'],
  mov: ['h264', 'hevc', 'prores'],
  mkv: ['h264', 'hevc', 'vp9', 'av1'],
  webm: ['vp9', 'av1']
}

export const SOFTWARE_ENCODER: Record<VideoCodec, Encoder> = {
  h264: 'libx264',
  hevc: 'libx265',
  vp9: 'libvpx-vp9',
  av1: 'libsvtav1',
  prores: 'prores_ks'
}

export const HARDWARE_ENCODERS: Record<VideoCodec, Encoder[]> = {
  h264: ['h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_videotoolbox'],
  hevc: ['hevc_nvenc', 'hevc_qsv', 'hevc_amf', 'hevc_videotoolbox'],
  av1: ['av1_nvenc', 'av1_qsv', 'av1_amf'],
  vp9: [],
  prores: []
}

/** Output dimensions for a short-side resolution while keeping the project aspect. */
export function dimsFor(projectW: number, projectH: number, shortSide: number): { width: number; height: number } {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
  if (projectW >= projectH) return { width: even((projectW / projectH) * shortSide), height: even(shortSide) }
  return { width: even(shortSide), height: even((projectH / projectW) * shortSide) }
}

/** Map 0..100 quality to an encoder's quality scale. */
export function qualityArg(encoder: Encoder, quality: number): string[] {
  const qn = Math.max(0, Math.min(100, quality)) / 100
  const crf = (lo: number, hi: number) => String(Math.round(hi - (hi - lo) * qn))
  switch (encoder) {
    case 'libx264':
      return ['-crf', crf(12, 34)]
    case 'libx265':
      return ['-crf', crf(14, 36)]
    case 'libvpx-vp9':
      return ['-crf', crf(15, 45), '-b:v', '0']
    case 'libsvtav1':
      return ['-crf', crf(18, 50)]
    case 'libaom-av1':
      return ['-crf', crf(18, 50), '-b:v', '0']
    case 'prores_ks':
      return ['-profile:v', quality > 90 ? '3' : quality > 60 ? '2' : '1']
    case 'h264_nvenc':
    case 'hevc_nvenc':
    case 'av1_nvenc':
      return ['-rc', 'vbr', '-cq', crf(16, 36), '-b:v', '0']
    case 'h264_qsv':
    case 'hevc_qsv':
    case 'av1_qsv':
      return ['-global_quality', crf(16, 36)]
    case 'h264_amf':
    case 'hevc_amf':
    case 'av1_amf':
      return ['-rc', 'cqp', '-qp_i', crf(16, 36), '-qp_p', crf(18, 38)]
    case 'h264_videotoolbox':
    case 'hevc_videotoolbox':
      return ['-q:v', String(Math.round(30 + qn * 60))]
  }
}

export function encoderSpeedArgs(encoder: Encoder): string[] {
  switch (encoder) {
    case 'libx264':
    case 'libx265':
      return ['-preset', 'medium']
    case 'libvpx-vp9':
      return ['-deadline', 'good', '-cpu-used', '4', '-row-mt', '1']
    case 'libsvtav1':
      return ['-preset', '8']
    case 'libaom-av1':
      return ['-cpu-used', '6', '-row-mt', '1']
    case 'h264_nvenc':
    case 'hevc_nvenc':
    case 'av1_nvenc':
      return ['-preset', 'p5']
    default:
      return []
  }
}

/** Build the FFmpeg output arguments (video + audio) for the encode stage. */
export function encodeArgs(s: ExportSettings): string[] {
  const args: string[] = ['-c:v', s.encoder]
  if (s.rateControl === 'bitrate' && s.encoder !== 'prores_ks') {
    args.push('-b:v', `${s.bitrateKbps}k`, '-maxrate', `${Math.round(s.bitrateKbps * 1.5)}k`, '-bufsize', `${s.bitrateKbps * 2}k`)
  } else args.push(...qualityArg(s.encoder, s.quality))
  args.push(...encoderSpeedArgs(s.encoder))
  if (s.encoder === 'prores_ks') args.push('-pix_fmt', 'yuv422p10le')
  else if (s.encoder.endsWith('_qsv')) args.push('-pix_fmt', 'nv12')
  else args.push('-pix_fmt', 'yuv420p')
  if (s.codec === 'hevc' && (s.container === 'mp4' || s.container === 'mov')) args.push('-tag:v', 'hvc1')
  args.push('-g', String(Math.max(1, Math.round(s.fps * 2))))
  if (s.audioCodec === 'none') args.push('-an')
  else if (s.audioCodec === 'pcm') args.push('-c:a', 'pcm_s16le')
  else args.push('-c:a', s.audioCodec === 'opus' ? 'libopus' : 'aac', '-b:a', `${s.audioBitrateKbps}k`)
  args.push('-ar', String(s.sampleRate))
  if (s.container === 'mp4' || s.container === 'mov') args.push('-movflags', '+faststart')
  return args
}

export function defaultAudioCodec(container: Container): ExportSettings['audioCodec'] {
  return container === 'webm' ? 'opus' : container === 'mov' ? 'aac' : 'aac'
}
