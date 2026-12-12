import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  ActivityResult,
  AiSettings,
  AppInfo,
  BakeRequest,
  ExportProgress,
  ExportRequest,
  HwInfo,
  JobProgress,
  ProbeResult,
  RecentProject,
  RecoveryInfo,
  SceneResult,
  SilenceResult,
  UserPresetRow
} from '../shared/ipc'
import type { Project } from '../shared/types'

const inv = <T>(channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args) as Promise<T>

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const fn = (_e: unknown, payload: T) => cb(payload)
  ipcRenderer.on(channel, fn)
  return () => ipcRenderer.removeListener(channel, fn)
}

const api = {
  info: () => inv<AppInfo>('app:info'),
  confirmClose: () => inv<void>('app:confirm-close'),
  setTitle: (t: string) => inv<void>('app:set-title', t),
  onCloseRequested: (cb: () => void) => on('app:close-requested', cb),
  onOpenFile: (cb: (path: string) => void) => on('app:open-file', cb),

  openMediaDialog: () => inv<string[]>('dialog:open-media'),
  openProjectDialog: () => inv<string | null>('dialog:open-project'),
  saveProjectDialog: (name: string) => inv<string | null>('dialog:save-project', name),
  saveFileDialog: (defaultName: string, ext: string, label: string) => inv<string | null>('dialog:save-file', defaultName, ext, label),
  openFileDialog: (label: string, exts: string[]) => inv<string | null>('dialog:open-file', label, exts),
  locateFile: (name: string) => inv<string | null>('dialog:locate', name),
  message: (opts: { type?: 'none' | 'info' | 'error' | 'question' | 'warning'; title?: string; message: string; detail?: string; buttons?: string[]; cancelId?: number; defaultId?: number }) =>
    inv<number>('dialog:message', opts),
  /** Absolute path of a dropped File. */
  pathForFile: (f: File) => webUtils.getPathForFile(f),

  probe: (path: string) => inv<ProbeResult>('media:probe', path),
  thumbnails: (path: string, duration: number, isImage: boolean) => inv<{ interval: number; count: number }>('media:thumbs', path, duration, isImage),
  onThumb: (cb: (p: { path: string; index: number; file: string }) => void) => on('media:thumb', cb),
  waveform: (path: string) => inv<{ rate: number; peaks: Uint8Array }>('media:waveform', path),
  proxy: (jobId: string, path: string, duration: number, height: number) => inv<string>('media:proxy', jobId, path, duration, height),
  pcm: (path: string, start: number, duration: number, rate = 16000) => inv<Float32Array>('media:pcm', path, start, duration, rate),
  frame: (path: string, time: number, height = 180) => inv<string>('media:frame', path, time, height),
  bake: (req: BakeRequest) => inv<{ path: string; offset: number }>('media:bake', req),
  scenes: (jobId: string, path: string, threshold: number, duration: number) => inv<SceneResult>('media:scenes', jobId, path, threshold, duration),
  silence: (jobId: string, path: string, noiseDb: number, minDur: number, duration: number) => inv<SilenceResult>('media:silence', jobId, path, noiseDb, minDur, duration),
  activity: (jobId: string, path: string, hasVideo: boolean, hasAudio: boolean, duration: number) => inv<ActivityResult>('media:activity', jobId, path, hasVideo, hasAudio, duration),
  writeWav: (path: string, data: ArrayBuffer) => inv<string>('media:write-wav', path, data),
  /** Write any binary file (creates parent folders). */
  writeBinary: (path: string, data: ArrayBuffer) => inv<string>('media:write-wav', path, data),
  readBinary: (path: string) => inv<Uint8Array>('fs:read-binary', path),
  listDir: (path: string) => inv<string[]>('fs:list-dir', path),
  tempDir: (prefix: string) => inv<string>('fs:temp-dir', prefix),
  removeTemp: (path: string) => inv<boolean>('fs:remove-temp', path),
  rawFrames: (jobId: string, path: string, start: number, duration: number, fps: number, width: number, height: number, gray: boolean) =>
    inv<Uint8Array>('media:raw-frames', jobId, path, start, duration, fps, width, height, gray),
  generatedDir: () => inv<string>('media:generated-dir'),
  runFfmpeg: (jobId: string, args: string[]) => inv<boolean>('media:write-video-frames', jobId, args),
  cancelJob: (jobId: string) => inv<void>('job:cancel', jobId),
  onJobProgress: (cb: (p: JobProgress) => void) => on('job:progress', cb),
  exists: (paths: string[]) => inv<boolean[]>('fs:exists', paths),
  readText: (path: string) => inv<string>('fs:read-text', path),
  writeText: (path: string, text: string) => inv<boolean>('fs:write-text', path, text),
  clearCache: () => inv<void>('cache:clear'),
  hwInfo: () => inv<HwInfo>('hw:info'),
  showItem: (path: string) => inv<void>('shell:show-item', path),
  openExternal: (url: string) => inv<void>('shell:open-external', url),

  saveProject: (project: Project, path: string) => inv<void>('project:save', project, path),
  openProject: (path: string) => inv<Project>('project:open', path),
  autosave: (project: Project, path: string | null) => inv<void>('project:autosave', project, path),
  recentProjects: () => inv<RecentProject[]>('project:recent'),
  forgetRecent: (path: string) => inv<void>('project:forget-recent', path),
  beginSession: () => inv<RecoveryInfo[]>('project:begin-session'),
  recover: (info: RecoveryInfo) => inv<Project>('project:recover', info),
  discardAutosave: (id: string) => inv<void>('project:discard-autosave', id),
  duplicateProject: (src: string) => inv<string | null>('project:duplicate', src),

  listPresets: (kind: UserPresetRow['kind']) => inv<UserPresetRow[]>('presets:list', kind),
  savePreset: (row: UserPresetRow) => inv<void>('presets:save', row),
  deletePreset: (id: string) => inv<void>('presets:delete', id),
  getSetting: <T>(key: string, fallback: T) => inv<T>('settings:get', key, fallback),
  setSetting: (key: string, value: unknown) => inv<void>('settings:set', key, value),

  aiSettings: () => inv<AiSettings>('ai:get-settings'),
  setAiSettings: (s: Partial<AiSettings> & { llmKey?: string | null; sttKey?: string | null }) => inv<void>('ai:set-settings', s),
  modelCacheMatch: (url: string) => inv<string | null>('ai:model-cache-match', url),
  modelCachePut: (url: string, data: ArrayBuffer) => inv<string>('ai:model-cache-put', url, data),
  modelsSize: () => inv<number>('ai:models-size'),
  clearModels: () => inv<void>('ai:models-clear'),
  chat: (messages: { role: string; content: string }[], opts?: { json?: boolean }) => inv<string>('ai:chat', messages, opts),
  sttApi: (jobId: string, path: string, start: number, duration: number, language: string | null) =>
    inv<{ text: string; start: number; end: number }[]>('ai:stt-api', jobId, path, start, duration, language),

  startExport: (req: ExportRequest) => inv<boolean>('export:start', req),
  cancelExport: () => inv<boolean>('export:cancel'),
  onExportProgress: (cb: (p: ExportProgress) => void) => on('export:progress', cb)
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
