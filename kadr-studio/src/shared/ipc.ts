/** Contract between the renderer (window.api) and the main process. */
import type { ExportSettings, Encoder } from './export/presets'
import type { MediaItem, Project } from './types'

export interface ProbeResult {
  kind: MediaItem['kind']
  duration: number
  width: number
  height: number
  fps: number
  hasAudio: boolean
  hasVideo: boolean
  hasAlpha: boolean
  videoCodec?: string
  audioCodec?: string
  sampleRate?: number
  channels?: number
  rotation?: number
  size: number
  mtimeMs: number
}

export interface ThumbStrip {
  interval: number
  /** media:// URLs, one per `interval` seconds, null while not generated. */
  frames: (string | null)[]
}

export interface JobProgress {
  jobId: string
  progress: number // 0..1
  stage?: string
  etaSec?: number
}

export type BakeOp =
  | { op: 'reverse' }
  | { op: 'stabilize'; strength: number }
  | { op: 'interpolate'; fps: number }
  | { op: 'motionBlur'; frames: number }
  | { op: 'denoise'; strength: number }
  | { op: 'voiceEnhance' }
  | { op: 'upscale'; factor: 2 | 4 }

export interface BakeRequest {
  jobId: string
  mediaPath: string
  hasAudio: boolean
  hasVideo: boolean
  start: number
  duration: number
  bake: BakeOp
}

export interface SceneResult {
  cuts: number[]
}

export interface SilenceResult {
  silences: { start: number; end: number }[]
}

export interface ActivityResult {
  /** Samples per second of the curves below. */
  rate: number
  loudness: number[] // LUFS momentary
  motion: number[] // scene score 0..1
}

export interface HwInfo {
  encoders: Encoder[]
  available: Encoder[]
  vidstab: boolean
}

export interface RecentProject {
  path: string
  name: string
  updatedAt: number
  thumb?: string | null
}

export interface RecoveryInfo {
  projectId: string
  name: string
  path: string | null
  autosavePath: string
  savedAt: number
}

export interface UserPresetRow {
  id: string
  kind: 'filter' | 'text' | 'export'
  name: string
  data: string
  createdAt: number
}

export interface ExportRequest {
  project: Project
  settings: ExportSettings
}

export interface ExportProgress {
  progress: number
  stage: 'audio' | 'video' | 'finalizing' | 'done' | 'error' | 'cancelled'
  fps?: number
  etaSec?: number
  frame?: number
  totalFrames?: number
  message?: string
  outputPath?: string
}

export interface AiSettings {
  llmBaseUrl: string
  llmModel: string
  hasLlmKey: boolean
  sttProvider: 'local' | 'openai'
  hasSttKey: boolean
  sttBaseUrl: string
}

export interface AppInfo {
  version: string
  platform: string
  userData: string
  ffmpeg: string
  ffmpegVersion: string
  /** Folder with the ONNX Runtime wasm files for local AI models. */
  ortDir: string
  /** Folder where downloaded AI models are cached. */
  modelsDir: string
}
