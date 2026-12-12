/**
 * Project manager: save/open .kadr files, autosave, crash recovery,
 * recent projects and duplication.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile, copyFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { app } from 'electron'
import { parseProject, serializeProject } from '../shared/project/migrate'
import type { RecentProject, RecoveryInfo } from '../shared/ipc'
import type { Project } from '../shared/types'
import { uid } from '../shared/id'
import { all, exec } from './db'

function dataDir() {
  return process.env.KADR_DATA_DIR || app.getPath('userData')
}
const autosaveDir = () => join(dataDir(), 'autosave')
const lockFile = () => join(dataDir(), 'session.lock')

/** Write atomically: temp file + rename, keeping one backup. */
async function atomicWrite(path: string, data: string) {
  await mkdir(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  await writeFile(tmp, data, 'utf8')
  if (existsSync(path)) await copyFile(path, `${path}.bak`).catch(() => {})
  await rename(tmp, path)
}

export async function saveProject(project: Project, path: string): Promise<void> {
  await atomicWrite(path, serializeProject(project, app.getVersion()))
  touchRecent(path, project.name)
  // a successful manual save supersedes the autosave
  await rm(join(autosaveDir(), `${project.id}.json`), { force: true })
  await rm(join(autosaveDir(), `${project.id}.meta.json`), { force: true })
}

export async function openProject(path: string): Promise<Project> {
  const text = await readFile(path, 'utf8')
  const project = parseProject(text)
  // Flag media that has moved or been deleted.
  for (const m of project.media) m.missing = !existsSync(m.path)
  touchRecent(path, project.name)
  return project
}

export async function autosave(project: Project, path: string | null): Promise<void> {
  const d = autosaveDir()
  await mkdir(d, { recursive: true })
  await atomicWrite(join(d, `${project.id}.json`), serializeProject(project, app.getVersion()))
  await writeFile(join(d, `${project.id}.meta.json`), JSON.stringify({ path, name: project.name, savedAt: Date.now() }))
}

export function touchRecent(path: string, name: string) {
  exec('INSERT OR REPLACE INTO recent_projects(path, name, updated_at, thumb) VALUES (?, ?, ?, NULL)', [path, name, Date.now()])
}

export function recentProjects(): RecentProject[] {
  return all<{ path: string; name: string; updated_at: number }>('SELECT path, name, updated_at FROM recent_projects ORDER BY updated_at DESC LIMIT 30')
    .filter((r) => existsSync(r.path))
    .map((r) => ({ path: r.path, name: r.name, updatedAt: r.updated_at }))
}

export function forgetRecent(path: string) {
  exec('DELETE FROM recent_projects WHERE path = ?', [path])
}

/** Start of a session: returns autosaves left behind by a crash. */
export async function beginSession(): Promise<RecoveryInfo[]> {
  const crashed = existsSync(lockFile())
  await mkdir(dataDir(), { recursive: true })
  await writeFile(lockFile(), String(process.pid))
  if (!crashed) return []
  return listAutosaves()
}

export async function listAutosaves(): Promise<RecoveryInfo[]> {
  const d = autosaveDir()
  if (!existsSync(d)) return []
  const out: RecoveryInfo[] = []
  for (const f of await readdir(d)) {
    if (!f.endsWith('.meta.json')) continue
    try {
      const meta = JSON.parse(await readFile(join(d, f), 'utf8'))
      const id = f.replace('.meta.json', '')
      const autosavePath = join(d, `${id}.json`)
      if (!existsSync(autosavePath)) continue
      // only offer if newer than the saved file
      if (meta.path && existsSync(meta.path)) {
        const st = await stat(meta.path)
        if (st.mtimeMs >= meta.savedAt) continue
      }
      out.push({ projectId: id, name: meta.name, path: meta.path, autosavePath, savedAt: meta.savedAt })
    } catch {
      /* skip corrupt meta */
    }
  }
  return out.sort((a, b) => b.savedAt - a.savedAt)
}

export async function recover(info: RecoveryInfo): Promise<Project> {
  const project = parseProject(await readFile(info.autosavePath, 'utf8'))
  for (const m of project.media) m.missing = !existsSync(m.path)
  return project
}

export async function discardAutosave(projectId: string) {
  await rm(join(autosaveDir(), `${projectId}.json`), { force: true })
  await rm(join(autosaveDir(), `${projectId}.meta.json`), { force: true })
}

export async function endSession() {
  await rm(lockFile(), { force: true })
}

export async function duplicateProject(srcPath: string, destPath: string): Promise<Project> {
  const project = parseProject(await readFile(srcPath, 'utf8'))
  project.id = uid('p')
  project.name = `${project.name} copy`
  project.createdAt = Date.now()
  await saveProject(project, destPath)
  return project
}

export function defaultProjectDir(): string {
  return join(app.getPath('documents'), 'Kadr Studio')
}

export function suggestedName(name: string) {
  return `${basename(name).replace(/[<>:"/\\|?*]+/g, '_') || 'Untitled'}.kadr`
}
