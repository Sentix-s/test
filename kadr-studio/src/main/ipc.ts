import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, mkdir } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type { BakeRequest, UserPresetRow, AiSettings, AppInfo, RecoveryInfo } from '../shared/ipc'
import type { Project } from '../shared/types'
import { activity, detectScenes, detectSilence } from './ffmpeg/analysis'
import { bake } from './ffmpeg/bake'
import { hwInfo } from './ffmpeg/hw'
import { clearCache, grabFrame, makeProxy, pcm, rawFrames, thumbnails, waveform, cacheRoot } from './ffmpeg/media'
import { probe } from './ffmpeg/probe'
import { ffmpeg, ffmpegPath, run } from './ffmpeg/run'
import { all, exec, getSetting, setSetting } from './db'
import { getSecret, hasSecret, setSecret } from './secrets'
import * as projects from './projects'

const jobs = new Map<string, AbortController>()

function modelsDir() {
  return join(app.getPath('userData'), 'models')
}

/** Cache file for a model URL (huggingface.co/...). */
function modelFile(url: string) {
  return join(modelsDir(), createHash('sha1').update(url).digest('hex'))
}

function job(id: string): AbortSignal {
  const c = new AbortController()
  jobs.set(id, c)
  return c.signal
}

const MEDIA_FILTERS = [
  { name: 'Media', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'wmv', 'mts', 'm2ts', 'mpg', 'mpeg', 'flv', '3gp', 'ogv', 'mxf', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wma', 'aiff', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tif', 'tiff', 'avif'] },
  { name: 'All files', extensions: ['*'] }
]

export function registerIpc(getWin: () => BrowserWindow | null, confirmClose: () => void) {
  const send = (channel: string, payload: unknown) => getWin()?.webContents.send(channel, payload)
  const progress = (jobId: string) => (p: number, stage?: string) => send('job:progress', { jobId, progress: p, stage })

  ipcMain.handle('app:info', async (): Promise<AppInfo> => {
    let ver = ''
    try {
      ver = (await run(ffmpegPath(), ['-version'], { collectStdout: true })).stdout.toString().split('\n')[0]
    } catch {
      ver = 'not found'
    }
    const builtOrt = join(import.meta.dirname, '../renderer/ort')
    const ortDir = existsSync(builtOrt) ? builtOrt : join(app.getAppPath(), 'src/renderer/public/ort')
    return { version: app.getVersion(), platform: process.platform, userData: app.getPath('userData'), ffmpeg: ffmpegPath(), ffmpegVersion: ver, ortDir, modelsDir: modelsDir() }
  })
  ipcMain.handle('app:confirm-close', () => confirmClose())
  ipcMain.handle('app:set-title', (_e, title: string) => getWin()?.setTitle(title))

  // ------------------------------------------------------------ dialogs
  ipcMain.handle('dialog:open-media', async () => {
    const r = await dialog.showOpenDialog(getWin()!, { properties: ['openFile', 'multiSelections'], filters: MEDIA_FILTERS })
    return r.canceled ? [] : r.filePaths
  })
  ipcMain.handle('dialog:open-project', async () => {
    const r = await dialog.showOpenDialog(getWin()!, { properties: ['openFile'], filters: [{ name: 'Kadr Studio project', extensions: ['kadr'] }] })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('dialog:save-project', async (_e, name: string) => {
    const dir = projects.defaultProjectDir()
    await mkdir(dir, { recursive: true })
    const r = await dialog.showSaveDialog(getWin()!, { defaultPath: join(dir, projects.suggestedName(name)), filters: [{ name: 'Kadr Studio project', extensions: ['kadr'] }] })
    return r.canceled ? null : r.filePath
  })
  ipcMain.handle('dialog:save-file', async (_e, defaultName: string, ext: string, label: string) => {
    const r = await dialog.showSaveDialog(getWin()!, { defaultPath: join(app.getPath('videos'), defaultName), filters: [{ name: label, extensions: [ext] }] })
    return r.canceled ? null : r.filePath
  })
  ipcMain.handle('dialog:open-file', async (_e, label: string, exts: string[]) => {
    const r = await dialog.showOpenDialog(getWin()!, { properties: ['openFile'], filters: [{ name: label, extensions: exts }] })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('dialog:locate', async (_e, name: string) => {
    const ext = extname(name).slice(1)
    const r = await dialog.showOpenDialog(getWin()!, { title: `Locate ${name}`, properties: ['openFile'], filters: ext ? [{ name, extensions: [ext] }, ...MEDIA_FILTERS] : MEDIA_FILTERS })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('dialog:message', async (_e, opts: Electron.MessageBoxOptions) => (await dialog.showMessageBox(getWin()!, opts)).response)

  // ------------------------------------------------------------ media
  ipcMain.handle('media:probe', (_e, path: string) => probe(path))
  ipcMain.handle('media:thumbs', async (_e, path: string, duration: number, isImage: boolean) =>
    thumbnails(path, duration, isImage, (index, file) => send('media:thumb', { path, index, file }))
  )
  ipcMain.handle('media:waveform', (_e, path: string) => waveform(path))
  ipcMain.handle('media:proxy', async (_e, jobId: string, path: string, duration: number, height: number) => {
    try {
      return await makeProxy(path, duration, height, (p) => progress(jobId)(p, 'Creating proxy'), job(jobId))
    } finally {
      jobs.delete(jobId)
    }
  })
  ipcMain.handle('media:pcm', (_e, path: string, start: number, duration: number, rate: number) => pcm(path, start, duration, rate))
  ipcMain.handle('media:frame', (_e, path: string, time: number, height: number) => grabFrame(path, time, height))
  ipcMain.handle('media:bake', async (_e, req: BakeRequest) => {
    try {
      return await bake(req, progress(req.jobId), job(req.jobId))
    } finally {
      jobs.delete(req.jobId)
    }
  })
  ipcMain.handle('media:scenes', async (_e, jobId: string, path: string, threshold: number, duration: number) => {
    try {
      return await detectScenes(path, threshold, duration, progress(jobId), job(jobId))
    } finally {
      jobs.delete(jobId)
    }
  })
  ipcMain.handle('media:silence', async (_e, jobId: string, path: string, noiseDb: number, minDur: number, duration: number) => {
    try {
      return await detectSilence(path, noiseDb, minDur, duration, progress(jobId), job(jobId))
    } finally {
      jobs.delete(jobId)
    }
  })
  ipcMain.handle('media:activity', async (_e, jobId: string, path: string, hasVideo: boolean, hasAudio: boolean, duration: number) => {
    try {
      return await activity(path, hasVideo, hasAudio, duration, progress(jobId), job(jobId))
    } finally {
      jobs.delete(jobId)
    }
  })
  ipcMain.handle('media:write-wav', async (_e, path: string, data: ArrayBuffer) => {
    const { writeFile } = await import('node:fs/promises')
    await mkdir(join(path, '..'), { recursive: true })
    await writeFile(path, Buffer.from(data))
    return path
  })
  ipcMain.handle('media:raw-frames', async (_e, jobId: string, path: string, start: number, duration: number, fps: number, width: number, height: number, gray: boolean) => {
    try {
      return await rawFrames(path, start, duration, fps, width, height, gray, job(jobId), progress(jobId))
    } finally {
      jobs.delete(jobId)
    }
  })
  ipcMain.handle('fs:temp-dir', async (_e, prefix: string) => {
    const { mkdtemp } = await import('node:fs/promises')
    await mkdir(join(cacheRoot(), 'tmp'), { recursive: true })
    return mkdtemp(join(cacheRoot(), 'tmp', `${prefix.replace(/[^a-z0-9_-]/gi, '')}-`))
  })
  ipcMain.handle('fs:remove-temp', async (_e, path: string) => {
    const { rm } = await import('node:fs/promises')
    // only ever delete inside the app's own temp area
    if (!path.startsWith(join(cacheRoot(), 'tmp'))) return false
    await rm(path, { recursive: true, force: true })
    return true
  })
  ipcMain.handle('fs:read-binary', async (_e, path: string) => {
    const b = await readFile(path)
    return new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
  })
  ipcMain.handle('fs:list-dir', async (_e, path: string) => {
    const { readdir } = await import('node:fs/promises')
    return (await readdir(path)).sort()
  })
  ipcMain.handle('media:generated-dir', async () => {
    const d = join(cacheRoot(), 'generated')
    await mkdir(d, { recursive: true })
    return d
  })
  ipcMain.handle('media:write-video-frames', async (_e, jobId: string, args: string[]) => {
    try {
      await ffmpeg(args, { signal: job(jobId) })
      return true
    } finally {
      jobs.delete(jobId)
    }
  })
  ipcMain.handle('job:cancel', (_e, jobId: string) => {
    jobs.get(jobId)?.abort()
    jobs.delete(jobId)
  })
  ipcMain.handle('fs:exists', (_e, paths: string[]) => paths.map((p) => existsSync(p)))
  ipcMain.handle('fs:read-text', (_e, path: string) => readFile(path, 'utf8'))
  ipcMain.handle('fs:write-text', async (_e, path: string, text: string) => {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(path, text, 'utf8')
    return true
  })
  ipcMain.handle('cache:clear', () => clearCache())
  ipcMain.handle('hw:info', () => hwInfo())
  ipcMain.handle('shell:show-item', (_e, path: string) => shell.showItemInFolder(path))
  ipcMain.handle('shell:open-external', (_e, url: string) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
  })

  // ------------------------------------------------------------ projects
  ipcMain.handle('project:save', (_e, project: Project, path: string) => projects.saveProject(project, path))
  ipcMain.handle('project:open', (_e, path: string) => projects.openProject(path))
  ipcMain.handle('project:autosave', (_e, project: Project, path: string | null) => projects.autosave(project, path))
  ipcMain.handle('project:recent', () => projects.recentProjects())
  ipcMain.handle('project:forget-recent', (_e, path: string) => projects.forgetRecent(path))
  ipcMain.handle('project:begin-session', () => projects.beginSession())
  ipcMain.handle('project:recover', (_e, info: RecoveryInfo) => projects.recover(info))
  ipcMain.handle('project:discard-autosave', (_e, id: string) => projects.discardAutosave(id))
  ipcMain.handle('project:duplicate', async (_e, src: string) => {
    const r = await dialog.showSaveDialog(getWin()!, { defaultPath: src.replace(/\.kadr$/, ' copy.kadr'), filters: [{ name: 'Kadr Studio project', extensions: ['kadr'] }] })
    if (r.canceled || !r.filePath) return null
    await projects.duplicateProject(src, r.filePath)
    return r.filePath
  })

  // ------------------------------------------------------------ presets & settings
  ipcMain.handle('presets:list', (_e, kind: string) =>
    all<any>('SELECT id, kind, name, data, created_at FROM presets WHERE kind = ? ORDER BY created_at', [kind]).map(
      (r): UserPresetRow => ({ id: r.id, kind: r.kind, name: r.name, data: r.data, createdAt: r.created_at })
    )
  )
  ipcMain.handle('presets:save', (_e, row: UserPresetRow) => exec('INSERT OR REPLACE INTO presets(id, kind, name, data, created_at) VALUES (?,?,?,?,?)', [row.id, row.kind, row.name, row.data, row.createdAt]))
  ipcMain.handle('presets:delete', (_e, id: string) => exec('DELETE FROM presets WHERE id = ?', [id]))
  ipcMain.handle('settings:get', (_e, key: string, fallback: unknown) => getSetting(key, fallback))
  ipcMain.handle('settings:set', (_e, key: string, value: unknown) => setSetting(key, value))

  // ------------------------------------------------------------ AI connectors (keys never leave the main process)
  ipcMain.handle('ai:get-settings', (): AiSettings => {
    const s = getSetting('ai', { llmBaseUrl: 'http://localhost:11434/v1', llmModel: 'qwen3:8b', sttProvider: 'local', sttBaseUrl: 'https://api.openai.com/v1' })
    return { ...s, hasLlmKey: hasSecret('llmKey'), hasSttKey: hasSecret('sttKey') } as AiSettings
  })
  ipcMain.handle('ai:set-settings', (_e, s: Partial<AiSettings> & { llmKey?: string | null; sttKey?: string | null }) => {
    const cur = getSetting('ai', { llmBaseUrl: 'http://localhost:11434/v1', llmModel: 'qwen3:8b', sttProvider: 'local', sttBaseUrl: 'https://api.openai.com/v1' })
    const { llmKey, sttKey, hasLlmKey: _a, hasSttKey: _b, ...rest } = s as any
    setSetting('ai', { ...cur, ...rest })
    if (llmKey !== undefined) setSecret('llmKey', llmKey)
    if (sttKey !== undefined) setSecret('sttKey', sttKey)
  })
  ipcMain.handle('ai:model-cache-match', (_e, url: string) => {
    const f = modelFile(url)
    return existsSync(f) ? f : null
  })
  ipcMain.handle('ai:model-cache-put', async (_e, url: string, data: ArrayBuffer) => {
    const { writeFile, rename } = await import('node:fs/promises')
    await mkdir(modelsDir(), { recursive: true })
    const f = modelFile(url)
    await writeFile(`${f}.part`, Buffer.from(data))
    await rename(`${f}.part`, f)
    return f
  })
  ipcMain.handle('ai:models-size', async () => {
    const { readdir, stat } = await import('node:fs/promises')
    if (!existsSync(modelsDir())) return 0
    let total = 0
    for (const f of await readdir(modelsDir())) total += (await stat(join(modelsDir(), f))).size
    return total
  })
  ipcMain.handle('ai:models-clear', async () => {
    const { rm } = await import('node:fs/promises')
    await rm(modelsDir(), { recursive: true, force: true })
  })
  ipcMain.handle('ai:chat', async (_e, messages: { role: string; content: string }[], opts: { json?: boolean } = {}) => {
    const s = getSetting('ai', { llmBaseUrl: 'http://localhost:11434/v1', llmModel: 'qwen3:8b' }) as any
    const key = getSecret('llmKey')
    const url = `${String(s.llmBaseUrl).replace(/\/+$/, '')}/chat/completions`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model: s.llmModel, messages, temperature: 0.7, ...(opts.json ? { response_format: { type: 'json_object' } } : {}) }),
      signal: AbortSignal.timeout(180_000)
    })
    if (!res.ok) throw new Error(`LLM request failed: ${res.status} ${(await res.text()).slice(0, 300)}`)
    const data: any = await res.json()
    return String(data.choices?.[0]?.message?.content ?? '')
  })
  ipcMain.handle('ai:stt-api', async (_e, jobId: string, path: string, start: number, duration: number, language: string | null) => {
    const s = getSetting('ai', { sttBaseUrl: 'https://api.openai.com/v1' }) as any
    const key = getSecret('sttKey')
    if (!key) throw new Error('No speech-to-text API key configured (AI settings).')
    const signal = job(jobId)
    const words: { text: string; start: number; end: number }[] = []
    const CHUNK = 600
    try {
      for (let off = 0; off < duration; off += CHUNK) {
        const len = Math.min(CHUNK, duration - off)
        const r = await ffmpeg(['-ss', String(start + off), '-t', String(len), '-i', path, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', '-f', 'mp3', 'pipe:1'], { collectStdout: true, signal })
        const form = new FormData()
        form.append('file', new Blob([new Uint8Array(r.stdout)], { type: 'audio/mpeg' }), 'audio.mp3')
        form.append('model', 'whisper-1')
        form.append('response_format', 'verbose_json')
        form.append('timestamp_granularities[]', 'word')
        if (language) form.append('language', language)
        const res = await fetch(`${String(s.sttBaseUrl).replace(/\/+$/, '')}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal })
        if (!res.ok) throw new Error(`Transcription failed: ${res.status} ${(await res.text()).slice(0, 300)}`)
        const data: any = await res.json()
        for (const w of data.words ?? []) words.push({ text: String(w.word).trim(), start: off + Number(w.start), end: off + Number(w.end) })
        progress(jobId)(Math.min(1, (off + len) / duration), 'Transcribing')
      }
      return words
    } finally {
      jobs.delete(jobId)
    }
  })

  ipcMain.handle('path:basename', (_e, p: string) => basename(p))
}
