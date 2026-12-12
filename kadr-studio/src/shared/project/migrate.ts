/**
 * Project file format (.kadr): JSON with a schema version. `loadProject`
 * migrates older versions forward and fills any missing fields with defaults
 * so projects keep opening as the model grows.
 */
import { SCHEMA_VERSION, type Clip, type Project } from '../types'
import { defaultAudio, defaultChroma, defaultColor, defaultMask, defaultTextStyle, defaultTransform, DEFAULT_SETTINGS } from './defaults'

export const PROJECT_EXTENSION = 'kadr'
export const FILE_MAGIC = 'kadr-studio-project'

export interface ProjectFile {
  magic: typeof FILE_MAGIC
  schemaVersion: number
  savedAt: number
  app: string
  project: Project
}

type Migration = (p: any) => any

/** Migrations from version N to N+1, indexed by N. */
const MIGRATIONS: Record<number, Migration> = {
  // 0 → 1: pre-release files stored tracks bottom→top and had no transitions array.
  0: (p) => ({ ...p, tracks: [...(p.tracks ?? [])].reverse(), transitions: p.transitions ?? [], schemaVersion: 1 })
}

function deepFill<T>(value: any, defaults: T): T {
  if (value === undefined || value === null) return structuredClone(defaults)
  if (typeof defaults !== 'object' || defaults === null || Array.isArray(defaults)) return value
  const out: any = { ...value }
  for (const [k, dv] of Object.entries(defaults as any)) {
    if (out[k] === undefined) out[k] = structuredClone(dv)
    else if (dv && typeof dv === 'object' && !Array.isArray(dv)) out[k] = deepFill(out[k], dv)
  }
  return out
}

function normalizeClip(c: any): Clip {
  c.keyframes ??= {}
  c.animation = deepFill(c.animation, { in: null, out: null, loop: null })
  c.groupId ??= null
  if (c.type !== 'adjustment') {
    c.transform = deepFill(c.transform, defaultTransform())
    c.blend ??= 'normal'
    c.mask = deepFill(c.mask, defaultMask())
    c.chroma = deepFill(c.chroma, defaultChroma())
  }
  c.color = deepFill(c.color, defaultColor())
  if (!Array.isArray(c.color.hsl) || c.color.hsl.length !== 8) c.color.hsl = defaultColor().hsl
  c.filter ??= null
  c.effects ??= []
  if (c.type === 'media') {
    c.audio = deepFill(c.audio, defaultAudio())
    c.speed ??= 1
    c.speedCurve ??= null
    c.freeze ??= false
    c.in ??= 0
  }
  if (c.type === 'text') {
    c.style = deepFill(c.style, defaultTextStyle())
    c.words ??= null
    c.wordAnimation ??= 'none'
  }
  return c as Clip
}

export function migrateProject(raw: any): Project {
  let p = raw
  let v = typeof p.schemaVersion === 'number' ? p.schemaVersion : 0
  if (v > SCHEMA_VERSION) throw new Error(`This project was saved by a newer version of Kadr Studio (schema ${v}).`)
  while (v < SCHEMA_VERSION) {
    const m = MIGRATIONS[v]
    if (!m) throw new Error(`No migration from schema ${v}`)
    p = m(p)
    v = p.schemaVersion
  }
  p.settings = deepFill(p.settings, DEFAULT_SETTINGS)
  p.media ??= []
  p.folders ??= []
  p.tracks ??= []
  p.clips ??= {}
  p.transitions ??= []
  p.markers ??= []
  for (const t of p.tracks) {
    t.locked ??= false
    t.muted ??= false
    t.hidden ??= false
    t.volume ??= 1
  }
  const trackIds = new Set(p.tracks.map((t: any) => t.id))
  for (const [id, c] of Object.entries<any>(p.clips)) {
    if (!trackIds.has(c.trackId)) {
      delete p.clips[id]
      continue
    }
    p.clips[id] = normalizeClip(c)
  }
  p.transitions = p.transitions.filter((t: any) => p.clips[t.fromClipId] && p.clips[t.toClipId])
  return p as Project
}

export function serializeProject(project: Project, appVersion: string): string {
  const file: ProjectFile = { magic: FILE_MAGIC, schemaVersion: SCHEMA_VERSION, savedAt: Date.now(), app: `Kadr Studio ${appVersion}`, project }
  return JSON.stringify(file, null, 1)
}

export function parseProject(text: string): Project {
  const data = JSON.parse(text)
  if (data?.magic === FILE_MAGIC && data.project) return migrateProject(data.project)
  if (data?.tracks && data?.clips) return migrateProject(data) // bare project (autosave)
  throw new Error('Not a Kadr Studio project file')
}
