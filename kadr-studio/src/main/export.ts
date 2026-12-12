/**
 * Export manager: runs each export in a hidden, node-enabled render window
 * (src/renderer/export.html). That window renders frames with the same GPU
 * compositor as the preview and pipes them to FFmpeg, so the export matches
 * what the editor shows. Progress is forwarded to the editor window.
 */
import { join } from 'node:path'
import { BrowserWindow, ipcMain } from 'electron'
import type { ExportProgress, ExportRequest } from '../shared/ipc'
import { ffmpegPath, ffprobePath } from './ffmpeg/run'
import { cacheRoot } from './ffmpeg/media'

let worker: BrowserWindow | null = null
let owner: BrowserWindow | null = null

export function rendererUrl(page: string): { url?: string; file?: string } {
  const dev = process.env.ELECTRON_RENDERER_URL
  if (dev) return { url: `${dev}/${page}` }
  return { file: join(import.meta.dirname, '../renderer', page) }
}

export function setupExportIpc(getMain: () => BrowserWindow | null) {
  ipcMain.handle('export:start', async (_e, req: ExportRequest) => {
    if (worker) throw new Error('An export is already running')
    owner = getMain()
    const w = new BrowserWindow({
      show: !!process.env.KADR_SHOW_EXPORT,
      width: 640,
      height: 360,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false,
        sandbox: false,
        backgroundThrottling: false,
        offscreen: false
      }
    })
    worker = w
    // only this window's own close may clear the slot (a finished export's window is
    // destroyed a moment later, possibly after the next export has started)
    w.on('closed', () => {
      if (worker === w) worker = null
    })
    const target = rendererUrl('export.html')
    if (target.url) await w.loadURL(target.url)
    else await w.loadFile(target.file!)
    if (w.isDestroyed()) throw new Error('The export window closed unexpectedly')
    w.webContents.send('export:job', {
      ...req,
      ffmpeg: ffmpegPath(),
      ffprobe: ffprobePath(),
      tmpDir: join(cacheRoot(), 'export-tmp')
    })
    return true
  })

  ipcMain.on('export:progress', (e, p: ExportProgress) => {
    if (owner && !owner.isDestroyed()) owner.webContents.send('export:progress', p)
    if (p.stage === 'done' || p.stage === 'error' || p.stage === 'cancelled') {
      const w = BrowserWindow.fromWebContents(e.sender)
      if (worker === w) worker = null
      setTimeout(() => w?.destroy(), 200)
    }
  })

  ipcMain.handle('export:cancel', async () => {
    worker?.webContents.send('export:cancel')
    return true
  })
}
