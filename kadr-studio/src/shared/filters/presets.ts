/**
 * Original colour presets. Every preset is a set of grading parameters
 * (the same ones exposed in the Color panel), so a filter really changes the
 * image through the GPU colour pipeline and its intensity blends the
 * parameters towards neutral.
 */
import { defaultColor } from '../project/defaults'
import type { ColorAdjust, ColorWheel, CurvePoint, HslBand } from '../types'

export type FilterCategory =
  | 'Cinematic'
  | 'Vintage'
  | 'Film'
  | 'Retro'
  | 'Warm'
  | 'Cold'
  | 'Moody'
  | 'Black & White'
  | 'Portrait'
  | 'Landscape'
  | 'Social'
  | 'Creative'

type Scalars = Omit<ColorAdjust, 'hsl' | 'curves' | 'wheels'>

export interface FilterAdjust extends Partial<Scalars> {
  hsl?: Partial<Record<number, Partial<HslBand>>>
  curves?: Partial<ColorAdjust['curves']>
  wheels?: Partial<Record<'lift' | 'gamma' | 'gain', Partial<ColorWheel>>>
}

export interface FilterPreset {
  id: string
  name: string
  category: FilterCategory
  adjust: FilterAdjust
  user?: boolean
}

const c = (...pts: [number, number][]): CurvePoint[] => pts.map(([x, y]) => ({ x, y }))
// band indices
const R = 0, O = 1, Y = 2, G = 3, A = 4, B = 5, P = 6, M = 7

export const FILTER_PRESETS: FilterPreset[] = [
  // Cinematic
  { id: 'cin-teal-orange', name: 'Teal & Amber', category: 'Cinematic', adjust: { contrast: 18, saturation: 8, highlights: -10, wheels: { lift: { hue: 190, amount: 0.35 }, gain: { hue: 35, amount: 0.3 } }, curves: { master: c([0, 0.03], [0.25, 0.22], [0.75, 0.8], [1, 0.97]) } } },
  { id: 'cin-blockbuster', name: 'Blockbuster', category: 'Cinematic', adjust: { contrast: 28, saturation: -6, vibrance: 15, shadows: -12, wheels: { lift: { hue: 200, amount: 0.4, luma: -0.03 }, gain: { hue: 40, amount: 0.25 } }, vignette: 25 } },
  { id: 'cin-noir-teal', name: 'Night Drive', category: 'Cinematic', adjust: { exposure: -8, contrast: 22, saturation: -20, temperature: -18, wheels: { lift: { hue: 180, amount: 0.45 } }, hsl: { [O]: { sat: 15 } }, vignette: 35 } },
  { id: 'cin-desert', name: 'Dune', category: 'Cinematic', adjust: { temperature: 28, tint: 6, contrast: 14, saturation: -12, fade: 10, wheels: { gamma: { hue: 35, amount: 0.25 } }, hsl: { [B]: { sat: -40, lum: -10 } } } },
  { id: 'cin-bleach', name: 'Bleach Bypass', category: 'Cinematic', adjust: { contrast: 38, saturation: -45, highlights: -15, sharpness: 15, curves: { master: c([0, 0], [0.3, 0.24], [0.7, 0.8], [1, 1]) } } },
  { id: 'cin-epic', name: 'Epic Grade', category: 'Cinematic', adjust: { contrast: 24, vibrance: 20, blacks: -12, whites: 8, wheels: { lift: { hue: 215, amount: 0.3 }, gain: { hue: 45, amount: 0.15 } } } },
  // Vintage
  { id: 'vin-70s', name: '1970s', category: 'Vintage', adjust: { temperature: 25, fade: 30, saturation: -10, contrast: -8, wheels: { lift: { hue: 30, amount: 0.3, luma: 0.04 }, gain: { hue: 50, amount: 0.2 } }, grain: 25 } },
  { id: 'vin-polaroid', name: 'Instant Print', category: 'Vintage', adjust: { fade: 22, contrast: -12, temperature: 12, tint: 8, highlights: -18, curves: { b: c([0, 0.1], [1, 0.9]) }, vignette: 20 } },
  { id: 'vin-sepia', name: 'Sepia Memory', category: 'Vintage', adjust: { saturation: -85, temperature: 45, fade: 15, wheels: { gamma: { hue: 35, amount: 0.45 } }, grain: 30, vignette: 30 } },
  { id: 'vin-faded', name: 'Faded Diary', category: 'Vintage', adjust: { fade: 40, saturation: -25, contrast: -15, wheels: { lift: { hue: 160, amount: 0.15 } } } },
  { id: 'vin-postcard', name: 'Postcard', category: 'Vintage', adjust: { vibrance: 20, temperature: 14, fade: 18, hsl: { [B]: { hue: -10, sat: 10 }, [G]: { hue: -15 } } } },
  // Film
  { id: 'film-portra', name: 'Portrait 160', category: 'Film', adjust: { contrast: -6, saturation: -8, temperature: 8, fade: 8, hsl: { [O]: { sat: -10, lum: 8 }, [G]: { hue: 12, sat: -25 } }, curves: { master: c([0, 0.04], [0.5, 0.52], [1, 0.97]) }, grain: 15 } },
  { id: 'film-gold', name: 'Golden 200', category: 'Film', adjust: { temperature: 22, saturation: 12, contrast: 10, hsl: { [Y]: { sat: 20 }, [B]: { sat: -15 } }, grain: 20, wheels: { gain: { hue: 45, amount: 0.2 } } } },
  { id: 'film-velvia', name: 'Vivid Slide', category: 'Film', adjust: { saturation: 32, contrast: 22, blacks: -10, hsl: { [G]: { sat: 15 }, [B]: { sat: 20, lum: -8 } }, grain: 10 } },
  { id: 'film-cine800', name: 'Tungsten 800', category: 'Film', adjust: { temperature: -20, tint: -6, contrast: 12, wheels: { gain: { hue: 15, amount: 0.25 }, lift: { hue: 190, amount: 0.2 } }, grain: 30, highlights: -20 } },
  { id: 'film-expired', name: 'Expired Stock', category: 'Film', adjust: { tint: 14, fade: 24, temperature: 10, saturation: -15, wheels: { lift: { hue: 300, amount: 0.25 } }, grain: 40 } },
  { id: 'film-matte', name: 'Matte Print', category: 'Film', adjust: { fade: 26, contrast: 8, curves: { master: c([0, 0.12], [0.25, 0.27], [0.75, 0.76], [1, 0.94]) } } },
  // Retro
  { id: 'ret-80s', name: 'Synthwave', category: 'Retro', adjust: { saturation: 25, tint: 25, contrast: 15, wheels: { lift: { hue: 270, amount: 0.4 }, gain: { hue: 320, amount: 0.25 } }, vignette: 25 } },
  { id: 'ret-90s', name: 'Camcorder 90s', category: 'Retro', adjust: { saturation: 15, sharpness: 25, contrast: 10, temperature: -6, fade: 12, grain: 18 } },
  { id: 'ret-y2k', name: 'Y2K Digital', category: 'Retro', adjust: { exposure: 10, saturation: 18, temperature: -14, highlights: 20, tint: -6, sharpness: 30 } },
  { id: 'ret-arcade', name: 'Arcade', category: 'Retro', adjust: { saturation: 45, contrast: 28, hsl: { [R]: { sat: 20 }, [B]: { hue: 10, sat: 20 }, [M]: { sat: 25 } } } },
  { id: 'ret-lofi', name: 'Lo-Fi', category: 'Retro', adjust: { fade: 30, saturation: -20, temperature: 10, contrast: -10, grain: 35, vignette: 30 } },
  // Warm
  { id: 'warm-sunset', name: 'Sunset Glow', category: 'Warm', adjust: { temperature: 40, tint: 10, vibrance: 18, highlights: -10, wheels: { gain: { hue: 30, amount: 0.3 } } } },
  { id: 'warm-honey', name: 'Honey', category: 'Warm', adjust: { temperature: 28, saturation: 6, exposure: 5, hsl: { [O]: { lum: 6 }, [Y]: { sat: 15 } } } },
  { id: 'warm-autumn', name: 'Autumn', category: 'Warm', adjust: { temperature: 30, saturation: 10, hsl: { [G]: { hue: -40, sat: -10 }, [Y]: { hue: -10, sat: 20 }, [O]: { sat: 20 } } } },
  { id: 'warm-candle', name: 'Candlelight', category: 'Warm', adjust: { temperature: 55, exposure: -6, contrast: 12, vignette: 40, wheels: { lift: { hue: 20, amount: 0.25 } } } },
  { id: 'warm-peach', name: 'Peach', category: 'Warm', adjust: { temperature: 18, tint: 14, fade: 10, hsl: { [O]: { lum: 10, sat: -5 } } } },
  // Cold
  { id: 'cold-arctic', name: 'Arctic', category: 'Cold', adjust: { temperature: -40, saturation: -12, exposure: 6, highlights: 10, wheels: { gain: { hue: 200, amount: 0.25 } } } },
  { id: 'cold-steel', name: 'Steel', category: 'Cold', adjust: { temperature: -25, saturation: -35, contrast: 22, wheels: { lift: { hue: 210, amount: 0.3 } } } },
  { id: 'cold-mint', name: 'Mint', category: 'Cold', adjust: { temperature: -14, tint: -16, fade: 12, hsl: { [G]: { hue: 15, lum: 8 }, [A]: { sat: 15 } } } },
  { id: 'cold-moonlight', name: 'Moonlight', category: 'Cold', adjust: { exposure: -18, temperature: -45, saturation: -25, contrast: 10, vignette: 35 } },
  { id: 'cold-ocean', name: 'Deep Ocean', category: 'Cold', adjust: { temperature: -22, hsl: { [B]: { sat: 25, lum: -10 }, [A]: { sat: 20 } }, contrast: 14, wheels: { lift: { hue: 220, amount: 0.3 } } } },
  // Moody
  { id: 'moody-forest', name: 'Dark Forest', category: 'Moody', adjust: { exposure: -12, contrast: 18, saturation: -20, hsl: { [G]: { hue: 20, sat: -30, lum: -15 }, [Y]: { sat: -25 } }, vignette: 40, shadows: -10 } },
  { id: 'moody-storm', name: 'Storm', category: 'Moody', adjust: { exposure: -10, saturation: -35, contrast: 25, temperature: -10, highlights: -25, vignette: 30 } },
  { id: 'moody-cafe', name: 'Coffee Shop', category: 'Moody', adjust: { temperature: 20, saturation: -20, contrast: 16, fade: 14, wheels: { lift: { hue: 25, amount: 0.25 } }, vignette: 25 } },
  { id: 'moody-urban', name: 'Urban Grit', category: 'Moody', adjust: { contrast: 30, saturation: -30, sharpness: 35, blacks: -15 } },
  { id: 'moody-dusk', name: 'Purple Dusk', category: 'Moody', adjust: { exposure: -6, tint: 18, temperature: -8, wheels: { lift: { hue: 265, amount: 0.35 }, gain: { hue: 330, amount: 0.15 } } } },
  // Black & White
  { id: 'bw-classic', name: 'Classic Mono', category: 'Black & White', adjust: { saturation: -100, contrast: 15 } },
  { id: 'bw-high', name: 'High Contrast', category: 'Black & White', adjust: { saturation: -100, contrast: 45, blacks: -20, whites: 15, sharpness: 20 } },
  { id: 'bw-soft', name: 'Soft Silver', category: 'Black & White', adjust: { saturation: -100, contrast: -10, fade: 15, highlights: -10 } },
  { id: 'bw-noir', name: 'Noir', category: 'Black & White', adjust: { saturation: -100, contrast: 35, exposure: -10, vignette: 50, grain: 25 } },
  { id: 'bw-redfilter', name: 'Red Filter', category: 'Black & White', adjust: { saturation: -100, contrast: 20, hsl: { [R]: { lum: 35 }, [O]: { lum: 25 }, [B]: { lum: -40 }, [A]: { lum: -25 } } } },
  { id: 'bw-selenium', name: 'Selenium', category: 'Black & White', adjust: { saturation: -95, contrast: 18, wheels: { lift: { hue: 280, amount: 0.15 }, gain: { hue: 40, amount: 0.1 } } } },
  // Portrait
  { id: 'por-soft', name: 'Soft Skin', category: 'Portrait', adjust: { exposure: 6, contrast: -8, highlights: -10, hsl: { [O]: { lum: 10, sat: -8 }, [R]: { sat: -6 } }, sharpness: -10 } },
  { id: 'por-glow', name: 'Natural Glow', category: 'Portrait', adjust: { exposure: 8, temperature: 8, vibrance: 10, shadows: 12, hsl: { [O]: { lum: 8 } } } },
  { id: 'por-studio', name: 'Studio', category: 'Portrait', adjust: { contrast: 12, whites: 8, saturation: -5, sharpness: 15, vignette: 15 } },
  { id: 'por-rosy', name: 'Rosy', category: 'Portrait', adjust: { tint: 12, temperature: 6, hsl: { [R]: { sat: 8, lum: 6 }, [M]: { sat: 10 } }, fade: 8 } },
  { id: 'por-bronze', name: 'Bronze', category: 'Portrait', adjust: { temperature: 20, contrast: 14, hsl: { [O]: { sat: 15, lum: -5 } }, wheels: { gamma: { hue: 30, amount: 0.15 } } } },
  // Landscape
  { id: 'land-vivid', name: 'Vivid Nature', category: 'Landscape', adjust: { vibrance: 35, contrast: 12, hsl: { [G]: { sat: 20 }, [B]: { sat: 25, lum: -10 } }, highlights: -15, shadows: 10 } },
  { id: 'land-golden', name: 'Golden Hour', category: 'Landscape', adjust: { temperature: 30, vibrance: 20, highlights: -15, wheels: { gain: { hue: 40, amount: 0.3 } } } },
  { id: 'land-alpine', name: 'Alpine', category: 'Landscape', adjust: { temperature: -10, vibrance: 15, contrast: 10, hsl: { [B]: { sat: 20, lum: -15 }, [G]: { hue: 10 } }, sharpness: 15 } },
  { id: 'land-misty', name: 'Misty', category: 'Landscape', adjust: { fade: 30, contrast: -20, saturation: -15, exposure: 8, temperature: -6 } },
  { id: 'land-tropic', name: 'Tropical', category: 'Landscape', adjust: { vibrance: 30, hsl: { [A]: { sat: 35, hue: -10 }, [G]: { hue: 10, sat: 15 }, [B]: { sat: 15 } }, temperature: 6 } },
  // Social
  { id: 'soc-clean', name: 'Clean Feed', category: 'Social', adjust: { exposure: 8, contrast: 8, vibrance: 12, shadows: 10, sharpness: 15 } },
  { id: 'soc-pop', name: 'Pop', category: 'Social', adjust: { saturation: 22, contrast: 18, vibrance: 10, whites: 6 } },
  { id: 'soc-bright', name: 'Bright & Airy', category: 'Social', adjust: { exposure: 18, contrast: -10, highlights: -10, shadows: 18, temperature: -4, saturation: -6 } },
  { id: 'soc-creamy', name: 'Creamy', category: 'Social', adjust: { temperature: 10, fade: 16, contrast: -6, saturation: -8, hsl: { [O]: { lum: 6 } } } },
  { id: 'soc-food', name: 'Food', category: 'Social', adjust: { temperature: 12, saturation: 18, vibrance: 15, hsl: { [R]: { sat: 10 }, [O]: { sat: 15 }, [Y]: { sat: 12 } }, sharpness: 20 } },
  { id: 'soc-night', name: 'City Lights', category: 'Social', adjust: { contrast: 20, vibrance: 25, temperature: -10, hsl: { [O]: { sat: 25 }, [B]: { sat: 20 }, [M]: { sat: 20 } } } },
  // Creative
  { id: 'cre-infrared', name: 'Infrared', category: 'Creative', adjust: { hsl: { [G]: { hue: -110, lum: 40, sat: 20 }, [Y]: { hue: -40, lum: 20 }, [B]: { hue: 20, lum: -30 } }, contrast: 15 } },
  { id: 'cre-cross', name: 'Cross Process', category: 'Creative', adjust: { contrast: 20, saturation: 15, curves: { r: c([0, 0], [0.25, 0.18], [0.75, 0.85], [1, 1]), g: c([0, 0], [0.25, 0.22], [0.75, 0.82], [1, 1]), b: c([0, 0.12], [1, 0.82]) } } },
  { id: 'cre-cyber', name: 'Cyberpunk', category: 'Creative', adjust: { contrast: 25, saturation: 30, tint: 22, wheels: { lift: { hue: 190, amount: 0.45 }, gain: { hue: 320, amount: 0.35 } }, hsl: { [Y]: { hue: 40 }, [O]: { hue: 30 } } } },
  { id: 'cre-matrix', name: 'Code Green', category: 'Creative', adjust: { tint: -40, saturation: -30, contrast: 22, wheels: { gamma: { hue: 120, amount: 0.3 } } } },
  { id: 'cre-pastel', name: 'Pastel Dream', category: 'Creative', adjust: { fade: 30, exposure: 10, saturation: -10, contrast: -18, wheels: { lift: { hue: 300, amount: 0.15 }, gain: { hue: 180, amount: 0.1 } } } },
  { id: 'cre-thermal', name: 'Heatmap', category: 'Creative', adjust: { saturation: 60, contrast: 30, hsl: { [B]: { hue: 80 }, [G]: { hue: -60 }, [A]: { hue: 90 } } } }
]

export const FILTER_CATEGORIES: FilterCategory[] = [
  'Cinematic',
  'Vintage',
  'Film',
  'Retro',
  'Warm',
  'Cold',
  'Moody',
  'Black & White',
  'Portrait',
  'Landscape',
  'Social',
  'Creative'
]

const SCALAR_KEYS: (keyof Scalars)[] = [
  'exposure',
  'brightness',
  'contrast',
  'saturation',
  'vibrance',
  'temperature',
  'tint',
  'highlights',
  'shadows',
  'whites',
  'blacks',
  'sharpness',
  'vignette',
  'grain',
  'fade'
]

function lerpCurve(curve: CurvePoint[], k: number): CurvePoint[] {
  return curve.map((pt) => ({ x: pt.x, y: pt.x + (pt.y - pt.x) * k }))
}

/** Resolve a preset at an intensity into a full ColorAdjust (relative to neutral). */
export function resolveFilter(preset: FilterPreset, intensity: number): ColorAdjust {
  const out = defaultColor()
  const a = preset.adjust
  const k = Math.max(0, Math.min(1, intensity))
  for (const key of SCALAR_KEYS) {
    const v = (a as any)[key]
    if (typeof v === 'number') (out as any)[key] = v * k
  }
  if (a.hsl) {
    for (const [i, band] of Object.entries(a.hsl)) {
      const idx = Number(i)
      out.hsl[idx] = { hue: (band?.hue ?? 0) * k, sat: (band?.sat ?? 0) * k, lum: (band?.lum ?? 0) * k }
    }
  }
  if (a.curves) {
    for (const ch of ['master', 'r', 'g', 'b'] as const) {
      const cv = a.curves[ch]
      if (cv) out.curves[ch] = lerpCurve(cv, k)
    }
  }
  if (a.wheels) {
    for (const w of ['lift', 'gamma', 'gain'] as const) {
      const wh = a.wheels[w]
      if (wh) out.wheels[w] = { hue: wh.hue ?? 0, amount: (wh.amount ?? 0) * k, luma: (wh.luma ?? 0) * k }
    }
  }
  return out
}

/** Turn a full ColorAdjust into a (user) preset definition. */
export function presetFromColor(id: string, name: string, color: ColorAdjust): FilterPreset {
  const adjust: FilterAdjust = {}
  for (const key of SCALAR_KEYS) if (color[key] !== 0) (adjust as any)[key] = color[key]
  adjust.hsl = Object.fromEntries(color.hsl.map((b, i) => [i, b]))
  adjust.curves = color.curves
  adjust.wheels = color.wheels
  return { id, name, category: 'Creative', adjust, user: true }
}

export { SCALAR_KEYS }
