export interface ParamDef {
  key: string
  label: string
  min: number
  max: number
  step: number
  default: number
  /** Optional enumerated choices (value → label). */
  options?: { value: number; label: string }[]
  /** Display unit suffix. */
  unit?: string
}

export const p = (key: string, label: string, min: number, max: number, def: number, step = 0.01, unit?: string): ParamDef => ({
  key,
  label,
  min,
  max,
  step,
  default: def,
  unit
})

export function defaultParams(defs: ParamDef[]): Record<string, number> {
  return Object.fromEntries(defs.map((d) => [d.key, d.default]))
}
