/**
 * Application database (SQLite via sql.js / WebAssembly — no native build).
 * Stores recent projects, user presets, settings and encrypted API keys.
 * The database file is written atomically after each change (debounced).
 */
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import initSqlJs, { type Database } from 'sql.js'

const localRequire = createRequire(import.meta.url)

let db: Database | null = null
let dbPath = ''
let saveTimer: NodeJS.Timeout | null = null

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS recent_projects (path TEXT PRIMARY KEY, name TEXT, updated_at INTEGER, thumb TEXT);
CREATE TABLE IF NOT EXISTS presets (id TEXT PRIMARY KEY, kind TEXT, name TEXT, data TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS secrets (key TEXT PRIMARY KEY, value BLOB);
`

export async function openDb(): Promise<Database> {
  if (db) return db
  const wasmPath = localRequire.resolve('sql.js/dist/sql-wasm.wasm').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')
  const SQL = await initSqlJs({ wasmBinary: readFileSync(wasmPath) as unknown as ArrayBuffer })
  dbPath = join(process.env.KADR_DATA_DIR || app.getPath('userData'), 'kadr.db')
  db = existsSync(dbPath) ? new SQL.Database(readFileSync(dbPath)) : new SQL.Database()
  db.run(SCHEMA)
  db.run(`INSERT OR REPLACE INTO meta(key, value) VALUES ('schema', '1')`)
  return db
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void flushDb(), 300)
}

export async function flushDb(): Promise<void> {
  if (!db) return
  const data = db.export()
  await mkdir(dirname(dbPath), { recursive: true })
  await writeFile(`${dbPath}.tmp`, data)
  await rename(`${dbPath}.tmp`, dbPath)
}

export function all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
  if (!db) throw new Error('db not open')
  const stmt = db.prepare(sql)
  stmt.bind(params as any)
  const rows: T[] = []
  while (stmt.step()) rows.push(stmt.getAsObject() as T)
  stmt.free()
  return rows
}

export function exec(sql: string, params: unknown[] = []): void {
  if (!db) throw new Error('db not open')
  db.run(sql, params as any)
  scheduleSave()
}

export function getSetting<T>(key: string, fallback: T): T {
  const r = all<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key])[0]
  if (!r) return fallback
  try {
    return JSON.parse(r.value) as T
  } catch {
    return fallback
  }
}

export function setSetting(key: string, value: unknown): void {
  exec('INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)', [key, JSON.stringify(value)])
}
