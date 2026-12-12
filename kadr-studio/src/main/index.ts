import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, Menu, shell } from 'electron'
import { openDb, flushDb, setSetting } from './db'
import { registerSchemes, handleMediaProtocol } from './protocol'
import { registerIpc } from './ipc'
import { setupExportIpc, rendererUrl } from './export'
import { endSession } from './projects'
import { ffmpegPath, ffprobePath, run } from './ffmpeg/run'

registerSchemes()

// GPU: prefer hardware acceleration; allow WebGPU where available.
app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('enable-zero-copy')
// Many simultaneous <video> elements for multitrack preview.
app.commandLine.appendSwitch('max-web-media-player-count', '64')
if (process.env.KADR_DATA_DIR) app.setPath('userData', process.env.KADR_DATA_DIR)

let mainWindow: BrowserWindow | null = null
let allowClose = false

const projectArg = (argv: string[]) => argv.slice(1).find((a) => /\.kadr$/i.test(a) && existsSync(a)) ?? null

// One running instance; opening a .kadr file in Explorer focuses it and opens the project.
if (!process.env.KADR_MULTI_INSTANCE && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
    const p = projectArg(argv)
    if (p) mainWindow.webContents.send('app:open-file', p)
  })
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1180,
    minHeight: 700,
    show: false,
    backgroundColor: '#0e0f12',
    title: 'Kadr Studio',
    ...(existsSync(join(import.meta.dirname, '../../build/icon.png')) ? { icon: join(import.meta.dirname, '../../build/icon.png') } : {}),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? undefined : { color: '#0e0f12', symbolColor: '#c9ccd3', height: 40 },
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      webSecurity: true
    }
  })
  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize()
    mainWindow?.show()
  })
  mainWindow.on('close', (e) => {
    if (allowClose) return
    e.preventDefault()
    mainWindow?.webContents.send('app:close-requested')
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.argv.includes('--smoke')) runSmoke(mainWindow)
  const target = rendererUrl('index.html')
  if (target.url) void mainWindow.loadURL(target.url)
  else void mainWindow.loadFile(target.file!)
}

/**
 * `--smoke`: start-up self check for CI and installers. Loads the UI, waits for
 * the renderer to come up, runs the bundled FFmpeg/FFprobe and exits with 0
 * (all good) or 1. `--smoke-out=<file>` also writes a JSON report.
 */
function runSmoke(win: BrowserWindow) {
  const report: Record<string, unknown> = { version: app.getVersion() }
  const out = process.argv.find((a) => a.startsWith('--smoke-out='))?.slice('--smoke-out='.length)
  const finish = (ok: boolean) => {
    report.ok = ok
    if (out) writeFileSync(out, JSON.stringify(report, null, 2))
    console.log(JSON.stringify(report))
    allowClose = true
    app.exit(ok ? 0 : 1)
  }
  setTimeout(() => {
    report.error = 'timeout'
    finish(false)
  }, 60000)
  win.webContents.once('did-finish-load', async () => {
    try {
      let ready = false
      for (let i = 0; i < 100 && !ready; i++) {
        ready = await win.webContents.executeJavaScript('!!window.__kadr && !!document.querySelector("[data-testid=tab-media]")')
        if (!ready) await new Promise((r) => setTimeout(r, 200))
      }
      report.renderer = ready
      report.webgl2 = await win.webContents.executeJavaScript('!!document.createElement("canvas").getContext("webgl2")')
      const f = await run(ffmpegPath(), ['-version'], { collectStdout: true })
      report.ffmpeg = f.stdout.toString().split('\n')[0]
      const p = await run(ffprobePath(), ['-version'], { collectStdout: true })
      report.ffprobe = p.stdout.toString().split('\n')[0]
      finish(ready && /ffmpeg version/.test(String(report.ffmpeg)) && /ffprobe version/.test(String(report.ffprobe)))
    } catch (e: any) {
      report.error = String(e?.message ?? e)
      finish(false)
    }
  })
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null)
  handleMediaProtocol()
  await openDb()
  registerIpc(() => mainWindow, () => {
    allowClose = true
    mainWindow?.close()
  })
  setupExportIpc(() => mainWindow)
  const startFile = projectArg(process.argv)
  if (startFile) setSetting('__openOnStart', startFile)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', async () => {
  await flushDb()
  await endSession()
  app.quit()
})

app.on('before-quit', () => {
  void flushDb()
})
