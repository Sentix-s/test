import { uid } from '../id'
import {
  SCHEMA_VERSION,
  type AdjustmentClip,
  type AudioSettings,
  type ChromaKey,
  type ColorAdjust,
  type HslBand,
  type Mask,
  type MediaClip,
  type MediaItem,
  type Project,
  type ProjectSettings,
  type StickerClip,
  type TextClip,
  type TextStyle,
  type Track,
  type TrackKind,
  type Transform
} from '../types'

export const HSL_BANDS = ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'] as const
/** Centre hue (degrees) of each HSL band. */
export const HSL_BAND_HUES = [0, 30, 60, 120, 180, 225, 270, 315]

export function defaultTransform(): Transform {
  return {
    x: 0,
    y: 0,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    flipH: false,
    flipV: false,
    crop: { left: 0, top: 0, right: 0, bottom: 0 }
  }
}

export function defaultCurve() {
  return [
    { x: 0, y: 0 },
    { x: 1, y: 1 }
  ]
}

export function defaultColor(): ColorAdjust {
  return {
    exposure: 0,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    vibrance: 0,
    temperature: 0,
    tint: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    sharpness: 0,
    vignette: 0,
    grain: 0,
    fade: 0,
    hsl: HSL_BANDS.map((): HslBand => ({ hue: 0, sat: 0, lum: 0 })),
    curves: { master: defaultCurve(), r: defaultCurve(), g: defaultCurve(), b: defaultCurve() },
    wheels: {
      lift: { hue: 0, amount: 0, luma: 0 },
      gamma: { hue: 0, amount: 0, luma: 0 },
      gain: { hue: 0, amount: 0, luma: 0 }
    }
  }
}

export function isDefaultColor(c: ColorAdjust): boolean {
  return JSON.stringify(c) === JSON.stringify(defaultColor())
}

export function defaultMask(): Mask {
  return { shape: 'none', cx: 0.5, cy: 0.5, width: 0.6, height: 0.6, rotation: 0, feather: 0.05, roundness: 0, invert: false }
}

export function defaultChroma(): ChromaKey {
  return { enabled: false, color: '#00ff00', similarity: 0.35, smoothness: 0.1, spill: 0.5 }
}

export function defaultAudio(): AudioSettings {
  return {
    volume: 1,
    muted: false,
    fadeIn: 0,
    fadeOut: 0,
    pan: 0,
    pitchPreserve: true,
    eq: {
      enabled: false,
      bands: [
        { freq: 80, gain: 0, q: 0.7, type: 'lowshelf' },
        { freq: 250, gain: 0, q: 1, type: 'peaking' },
        { freq: 1000, gain: 0, q: 1, type: 'peaking' },
        { freq: 3500, gain: 0, q: 1, type: 'peaking' },
        { freq: 10000, gain: 0, q: 0.7, type: 'highshelf' }
      ]
    },
    compressor: { enabled: false, threshold: -24, ratio: 4, attack: 0.01, release: 0.25, knee: 6, makeup: 0 },
    reverb: { enabled: false, mix: 0.25, decay: 1.8, preDelay: 0.02 },
    duckRole: 'none'
  }
}

export function defaultTextStyle(): TextStyle {
  return {
    fontFamily: 'Inter',
    fontWeight: 700,
    italic: false,
    fontSize: 96,
    color: '#ffffff',
    align: 'center',
    letterSpacing: 0,
    lineHeight: 1.15,
    underline: false,
    uppercase: false,
    stroke: { enabled: false, color: '#000000', width: 6 },
    shadow: { enabled: true, color: '#000000', blur: 12, offsetX: 0, offsetY: 4, opacity: 0.5 },
    background: { enabled: false, color: '#000000', opacity: 0.6, padding: 18, radius: 12 },
    highlightColor: '#ffd400',
    maxWidth: 0.85
  }
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  width: 1920,
  height: 1080,
  fps: 30,
  sampleRate: 48000,
  background: '#000000',
  aspect: '16:9'
}

export const ASPECT_PRESETS: { label: string; width: number; height: number; hint: string }[] = [
  { label: '16:9', width: 1920, height: 1080, hint: 'YouTube, landscape' },
  { label: '9:16', width: 1080, height: 1920, hint: 'TikTok, Shorts, Reels' },
  { label: '1:1', width: 1080, height: 1080, hint: 'Instagram square' },
  { label: '4:5', width: 1080, height: 1350, hint: 'Instagram portrait' },
  { label: '4:3', width: 1440, height: 1080, hint: 'Classic' },
  { label: '21:9', width: 2560, height: 1080, hint: 'Cinematic wide' }
]

export function newTrack(kind: TrackKind, name?: string): Track {
  const names: Record<TrackKind, string> = { video: 'Video', audio: 'Audio', text: 'Text', effect: 'Effects' }
  return { id: uid('t'), kind, name: name ?? names[kind], locked: false, muted: false, hidden: false, volume: 1 }
}

export function newProject(name = 'Untitled project', settings: Partial<ProjectSettings> = {}): Project {
  const now = Date.now()
  const main = newTrack('video', 'Main')
  const audio = newTrack('audio', 'Audio 1')
  return {
    schemaVersion: SCHEMA_VERSION,
    id: uid('p'),
    name,
    createdAt: now,
    updatedAt: now,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    media: [],
    folders: [],
    tracks: [main, audio],
    clips: {},
    transitions: [],
    markers: []
  }
}

const visualDefaults = () => ({
  transform: defaultTransform(),
  blend: 'normal' as const,
  color: defaultColor(),
  filter: null,
  effects: [],
  mask: defaultMask(),
  chroma: defaultChroma(),
  keyframes: {},
  animation: { in: null, out: null, loop: null },
  groupId: null
})

export function newMediaClip(media: MediaItem, trackId: string, start: number, duration?: number): MediaClip {
  const dur = media.kind === 'image' ? (duration ?? 5) : Math.min(duration ?? media.duration, media.duration)
  return {
    id: uid('c'),
    type: 'media',
    trackId,
    start,
    duration: dur,
    name: media.name,
    mediaId: media.id,
    in: 0,
    speed: 1,
    speedCurve: null,
    freeze: false,
    audio: defaultAudio(),
    ...visualDefaults()
  }
}

export function newTextClip(trackId: string, start: number, text = 'Text', duration = 4, style?: Partial<TextStyle>): TextClip {
  return {
    id: uid('c'),
    type: 'text',
    trackId,
    start,
    duration,
    name: text.slice(0, 40),
    text,
    style: { ...defaultTextStyle(), ...style },
    words: null,
    wordAnimation: 'none',
    ...visualDefaults()
  }
}

export function newStickerClip(trackId: string, start: number, stickerId: string, duration = 3): StickerClip {
  const v = visualDefaults()
  v.transform.scale = 0.35
  return { id: uid('c'), type: 'sticker', trackId, start, duration, name: stickerId, stickerId, ...v }
}

export function newAdjustmentClip(trackId: string, start: number, duration = 5): AdjustmentClip {
  return {
    id: uid('c'),
    type: 'adjustment',
    trackId,
    start,
    duration,
    name: 'Adjustment',
    color: defaultColor(),
    filter: null,
    effects: [],
    keyframes: {},
    animation: { in: null, out: null, loop: null },
    groupId: null
  }
}
