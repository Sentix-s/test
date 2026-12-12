/** CPU side of colour grading: filter merge, curve LUTs, wheel vectors. */
import { FILTER_PRESETS, resolveFilter, SCALAR_KEYS, type FilterPreset } from '@shared/filters/presets'
import { defaultColor } from '@shared/project/defaults'
import { param } from '@shared/keyframes'
import type { Clip, ColorAdjust, ColorWheel, CurvePoint, FilterRef } from '@shared/types'

let userFilters: FilterPreset[] = []
export function setUserFilters(list: FilterPreset[]) {
  userFilters = list
}
export function findFilter(id: string): FilterPreset | undefined {
  return FILTER_PRESETS.find((f) => f.id === id) ?? userFilters.find((f) => f.id === id)
}

export interface EffectiveColor {
  scalars: Record<string, number>
  hsl: Float32Array // 8 × vec3
  lift: [number, number, number]
  gamma: [number, number, number]
  gain: [number, number, number]
  curveSets: ColorAdjust['curves'][]
  lutKey: string
  isNeutral: boolean
}

function wheelVec(w: ColorWheel, scale: number): [number, number, number] {
  const h = (w.hue / 360) % 1
  const rgb = [0, 4, 2].map((o) => Math.min(1, Math.max(0, Math.abs(((h * 6 + o) % 6) - 3) - 1)))
  const mean = (rgb[0] + rgb[1] + rgb[2]) / 3
  return [0, 1, 2].map((i) => ((rgb[i] - mean) * w.amount + w.luma) * scale) as [number, number, number]
}

function isIdentityCurve(c: CurvePoint[]) {
  return c.length === 2 && c[0].x === 0 && c[0].y === 0 && c[1].x === 1 && c[1].y === 1
}

/** Combine the clip's own grading (with keyframes at t) and its filter preset. */
export function effectiveColor(clip: Clip, t: number): EffectiveColor {
  const c = (clip as any).color as ColorAdjust
  const filter = (clip as any).filter as FilterRef | null
  let f: ColorAdjust | null = null
  if (filter) {
    const preset = findFilter(filter.presetId)
    const intensity = param(clip, 'filter.intensity', t)
    if (preset) f = resolveFilter(preset, intensity)
  }
  const scalars: Record<string, number> = {}
  let neutral = true
  for (const key of SCALAR_KEYS) {
    const v = param(clip, `color.${key}`, t) + (f ? (f as any)[key] : 0)
    scalars[key] = v
    if (v !== 0) neutral = false
  }
  const hsl = new Float32Array(24)
  for (let i = 0; i < 8; i++) {
    hsl[i * 3] = c.hsl[i].hue + (f?.hsl[i].hue ?? 0)
    hsl[i * 3 + 1] = c.hsl[i].sat + (f?.hsl[i].sat ?? 0)
    hsl[i * 3 + 2] = c.hsl[i].lum + (f?.hsl[i].lum ?? 0)
    if (hsl[i * 3] || hsl[i * 3 + 1] || hsl[i * 3 + 2]) neutral = false
  }
  const sum = (a: [number, number, number], b: [number, number, number]): [number, number, number] => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  const zero: [number, number, number] = [0, 0, 0]
  const lift = sum(wheelVec(c.wheels.lift, 0.25), f ? wheelVec(f.wheels.lift, 0.25) : zero)
  const gamma = sum(wheelVec(c.wheels.gamma, 0.5), f ? wheelVec(f.wheels.gamma, 0.5) : zero)
  const gain = sum(wheelVec(c.wheels.gain, 0.5), f ? wheelVec(f.wheels.gain, 0.5) : zero)
  if ([...lift, ...gamma, ...gain].some((v) => v !== 0)) neutral = false
  const curveSets: ColorAdjust['curves'][] = []
  for (const set of [f?.curves, c.curves]) {
    if (!set) continue
    if (isIdentityCurve(set.master) && isIdentityCurve(set.r) && isIdentityCurve(set.g) && isIdentityCurve(set.b)) continue
    curveSets.push(set)
  }
  if (curveSets.length) neutral = false
  return { scalars, hsl, lift, gamma, gain, curveSets, lutKey: JSON.stringify(curveSets), isNeutral: neutral }
}

/** Monotone cubic (Fritsch–Carlson) interpolation through curve points. */
export function curveFn(points: CurvePoint[]): (x: number) => number {
  const pts = [...points].sort((a, b) => a.x - b.x)
  const n = pts.length
  if (n < 2) return (x) => x
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const d: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]))
  m.push(d[0])
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2)
  m.push(d[n - 2])
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * d[i]
      m[i + 1] = t * b * d[i]
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0]
    if (x >= xs[n - 1]) return ys[n - 1]
    let i = 0
    while (i < n - 2 && x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = (x - xs[i]) / h
    const t2 = t * t
    const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
  }
}

/** 256×1 RGBA LUT: each channel = channel curve ∘ master curve, sets applied in order. */
export function buildLut(sets: ColorAdjust['curves'][]): Uint8Array {
  const out = new Uint8Array(256 * 4)
  const fns = sets.map((s) => ({ m: curveFn(s.master), r: curveFn(s.r), g: curveFn(s.g), b: curveFn(s.b) }))
  for (let i = 0; i < 256; i++) {
    let r = i / 255
    let g = r
    let b = r
    for (const f of fns) {
      r = f.r(f.m(r))
      g = f.g(f.m(g))
      b = f.b(f.m(b))
    }
    out[i * 4] = Math.round(Math.min(1, Math.max(0, r)) * 255)
    out[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255)
    out[i * 4 + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255)
    out[i * 4 + 3] = 255
  }
  return out
}

export const NEUTRAL = defaultColor()

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.padEnd(6, '0')
  return [parseInt(v.slice(0, 2), 16) / 255, parseInt(v.slice(2, 4), 16) / 255, parseInt(v.slice(4, 6), 16) / 255]
}
