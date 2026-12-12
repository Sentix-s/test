/**
 * Kadr Studio project model (schema v1).
 *
 * All times are in seconds (float) and are quantised to the project frame grid
 * by the timeline operations. Clip-local times (keyframes, fades) are measured
 * from the clip's start on the timeline.
 */

export const SCHEMA_VERSION = 1

export type ID = string

export type MediaKind = 'video' | 'audio' | 'image'

export interface MediaItem {
  id: ID
  kind: MediaKind
  name: string
  /** Absolute path of the original file. */
  path: string
  /** Size in bytes and mtime at import: used to detect moved/changed files. */
  size: number
  mtimeMs: number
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
  folderId?: ID | null
  /** Optional low-resolution proxy used by the preview. */
  proxyPath?: string | null
  /** True when Chromium cannot decode the original: the preview must use the proxy. */
  needsProxy?: boolean
  /** For derived media (reversed, stabilised, AI matte...), the source it came from. */
  derivedFrom?: { mediaId: ID; operation: string } | null
  /** Set when the file could not be found when the project was opened. */
  missing?: boolean
  addedAt: number
}

export interface MediaFolder {
  id: ID
  name: string
}

export type TrackKind = 'video' | 'audio' | 'text' | 'effect'

export interface Track {
  id: ID
  kind: TrackKind
  name: string
  locked: boolean
  muted: boolean
  hidden: boolean
  /** Track gain multiplier (audio). */
  volume: number
}

export type Easing =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'hold'
  | { bezier: [number, number, number, number] }

export interface Keyframe {
  id: ID
  /** Clip-local time in seconds. */
  t: number
  v: number
  /** Easing of the segment that starts at this keyframe. */
  ease: Easing
}

export type KeyframeMap = Record<string, Keyframe[]>

export interface Transform {
  x: number // offset from centre, in project pixels
  y: number
  scale: number // uniform scale, 1 = fit
  scaleX: number // extra non-uniform factor
  scaleY: number
  rotation: number // degrees
  opacity: number // 0..1
  flipH: boolean
  flipV: boolean
  /** Crop in normalised source coords (fraction removed from each side). */
  crop: { left: number; top: number; right: number; bottom: number }
}

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'add'
  | 'softLight'
  | 'hardLight'
  | 'difference'
  | 'colorDodge'
  | 'colorBurn'

export interface HslBand {
  hue: number // -180..180 (degrees shift)
  sat: number // -100..100
  lum: number // -100..100
}

export interface CurvePoint {
  x: number // 0..1
  y: number // 0..1
}

export interface ColorWheel {
  /** Hue angle in degrees and strength 0..1 of the colour push. */
  hue: number
  amount: number
  /** Luminance offset -1..1 */
  luma: number
}

export interface ColorAdjust {
  exposure: number // -100..100
  brightness: number
  contrast: number
  saturation: number
  vibrance: number
  temperature: number
  tint: number
  highlights: number
  shadows: number
  whites: number
  blacks: number
  sharpness: number // 0..100
  vignette: number // -100..100
  grain: number // 0..100
  fade: number // 0..100
  hsl: HslBand[] // 8 bands: red, orange, yellow, green, aqua, blue, purple, magenta
  curves: { master: CurvePoint[]; r: CurvePoint[]; g: CurvePoint[]; b: CurvePoint[] }
  wheels: { lift: ColorWheel; gamma: ColorWheel; gain: ColorWheel }
}

export interface FilterRef {
  presetId: string
  intensity: number // 0..1
}

export interface EffectInstance {
  id: ID
  type: string // effect registry id
  enabled: boolean
  params: Record<string, number>
}

export type MaskShape = 'none' | 'rect' | 'ellipse' | 'linear' | 'mirror' | 'heart' | 'star'

export interface Mask {
  shape: MaskShape
  /** Centre in normalised clip coords (0..1). */
  cx: number
  cy: number
  width: number // normalised
  height: number
  rotation: number // degrees
  feather: number // 0..1
  roundness: number // 0..1 (rect)
  invert: boolean
}

export interface ChromaKey {
  enabled: boolean
  color: string // #rrggbb
  similarity: number // 0..1
  smoothness: number // 0..1
  spill: number // 0..1
}

export interface EqBand {
  freq: number
  gain: number // dB
  q: number
  type: 'lowshelf' | 'peaking' | 'highshelf'
}

export interface AudioSettings {
  volume: number // linear gain 0..4 (1 = 0 dB)
  muted: boolean
  fadeIn: number // seconds
  fadeOut: number
  pan: number // -1..1
  pitchPreserve: boolean
  eq: { enabled: boolean; bands: EqBand[] }
  compressor: { enabled: boolean; threshold: number; ratio: number; attack: number; release: number; knee: number; makeup: number }
  reverb: { enabled: boolean; mix: number; decay: number; preDelay: number }
  /** Ducking role: 'voice' clips lower 'music' clips while they play. */
  duckRole: 'none' | 'voice' | 'music'
}

export interface SpeedPoint {
  /** Position within the clip 0..1 (of timeline duration). */
  p: number
  /** Speed multiplier at this point. */
  s: number
}

export interface AnimationPreset {
  in: { id: string; duration: number } | null
  out: { id: string; duration: number } | null
  loop: { id: string; period: number } | null
}

export interface ClipBase {
  id: ID
  trackId: ID
  /** Start on the timeline (s). */
  start: number
  /** Duration on the timeline (s). */
  duration: number
  name: string
  groupId?: ID | null
  keyframes: KeyframeMap
  animation: AnimationPreset
}

export interface VisualProps {
  transform: Transform
  blend: BlendMode
  color: ColorAdjust
  filter: FilterRef | null
  effects: EffectInstance[]
  mask: Mask
  chroma: ChromaKey
}

export interface MediaClip extends ClipBase, VisualProps {
  type: 'media'
  mediaId: ID
  /** Source in-point (s) — the source time at the clip's first frame. */
  in: number
  /** Constant speed multiplier (used when speedCurve is null). */
  speed: number
  speedCurve: SpeedPoint[] | null
  /** Freeze frame: the clip shows the single source frame at `in`. */
  freeze: boolean
  audio: AudioSettings
}

export interface TextStyle {
  fontFamily: string
  fontWeight: number
  italic: boolean
  fontSize: number // project px
  color: string
  align: 'left' | 'center' | 'right'
  letterSpacing: number // px
  lineHeight: number // multiplier
  underline: boolean
  uppercase: boolean
  stroke: { enabled: boolean; color: string; width: number }
  shadow: { enabled: boolean; color: string; blur: number; offsetX: number; offsetY: number; opacity: number }
  background: { enabled: boolean; color: string; opacity: number; padding: number; radius: number }
  /** Caption highlight colour for the active word (karaoke styles). */
  highlightColor: string
  /** Max text box width as a fraction of project width (wrapping). */
  maxWidth: number
}

export interface WordTiming {
  text: string
  start: number // clip-local
  end: number
}

export interface TextClip extends ClipBase, VisualProps {
  type: 'text'
  text: string
  style: TextStyle
  /** Present for captions: word timings enable word-level animation. */
  words?: WordTiming[] | null
  isCaption?: boolean
  /** Caption word animation: none | highlight | pop | reveal */
  wordAnimation?: 'none' | 'highlight' | 'pop' | 'reveal'
}

export interface StickerClip extends ClipBase, VisualProps {
  type: 'sticker'
  stickerId: string
}

/** A clip on an effect track: applies effects/filter/colour to everything below it. */
export interface AdjustmentClip extends ClipBase {
  type: 'adjustment'
  color: ColorAdjust
  filter: FilterRef | null
  effects: EffectInstance[]
}

export type Clip = MediaClip | TextClip | StickerClip | AdjustmentClip
export type VisualClip = MediaClip | TextClip | StickerClip

export interface Transition {
  id: ID
  trackId: ID
  /** The clip on the left of the cut. */
  fromClipId: ID
  /** The clip on the right of the cut (must be adjacent). */
  toClipId: ID
  type: string
  /** Total duration, centred on the cut. */
  duration: number
  params: Record<string, number>
}

export interface Marker {
  id: ID
  time: number
  label: string
  color: string
}

export interface ProjectSettings {
  width: number
  height: number
  fps: number
  sampleRate: number
  background: string
  aspect: string // label, e.g. "16:9"
}

export interface Project {
  schemaVersion: number
  id: ID
  name: string
  createdAt: number
  updatedAt: number
  settings: ProjectSettings
  media: MediaItem[]
  folders: MediaFolder[]
  /** Ordered top (highest z) to bottom. Visual tracks render bottom → top. */
  tracks: Track[]
  clips: Record<ID, Clip>
  transitions: Transition[]
  markers: Marker[]
}
