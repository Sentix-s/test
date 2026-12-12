import { createRoot } from 'react-dom/client'
import { App } from './App'
import { recovery } from './components/dialogs/Dialogs'
import * as A from './lib/actions'
import { confirmDiscard, openProject } from './lib/actions'
import * as AI from './ai/tools'
import * as ops from '@shared/timeline/ops'
import { SPEED_PRESETS } from '@shared/speed'
import { player } from './engine/player'
import { setEditNormalizer, useProject } from './store/project'
import { mainTrack } from '@shared/timeline/query'
import { initMediaCacheEvents } from './store/media-cache'
import { usePresets } from './store/presets'
import { useUI } from './store/ui'
import './styles/fonts.css'
import './styles/app.css'

initMediaCacheEvents()

// Main track magnet: after every committed edit the main track is gap-free.
setEditNormalizer((d) => {
  if (!useUI.getState().magnetMain) return
  const main = mainTrack(d)
  if (main) ops.closeGaps(d, main.id)
})
void usePresets.getState().load()

// ---------------------------------------------------------------- window title
let lastTitle = ''
useProject.subscribe((s) => {
  const t = `${s.dirty ? '• ' : ''}${s.project.name} — Kadr Studio`
  if (t !== lastTitle) {
    lastTitle = t
    document.title = t
    void window.api.setTitle(t)
  }
})

// ---------------------------------------------------------------- autosave (crash recovery)
let lastAutosaved = -1
setInterval(() => {
  const s = useProject.getState()
  if (!s.dirty || s.version === lastAutosaved || s.gesture) return
  lastAutosaved = s.version
  void window.api.autosave(s.project, s.path).catch((e) => console.warn('autosave failed', e))
}, 20_000)

// ---------------------------------------------------------------- close handling
window.api.onCloseRequested(async () => {
  if (useUI.getState().jobs.length) {
    const r = await window.api.message({ type: 'warning', message: 'Background tasks are still running.', detail: 'Quit anyway? They will be cancelled.', buttons: ['Quit', 'Cancel'], cancelId: 1 })
    if (r !== 0) return
  }
  if (await confirmDiscard()) await window.api.confirmClose()
})

// ---------------------------------------------------------------- startup: crash recovery or open file
void (async () => {
  const rec = await window.api.beginSession()
  recovery.items = rec
  const arg = await window.api.getSetting<string | null>('__openOnStart', null)
  if (arg) {
    await window.api.setSetting('__openOnStart', null)
    await openProject(arg)
  } else if (rec.length) useUI.getState().set({ dialog: 'projects' })
})()

window.api.onOpenFile((p) => void openProject(p))

window.addEventListener('error', (e) => console.error('Uncaught', e.error))
window.addEventListener('unhandledrejection', (e) => {
  console.error('Unhandled rejection', e.reason)
  const msg = String(e.reason?.message ?? e.reason)
  if (!/cancel/i.test(msg)) useUI.getState().toast(`Error: ${msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'error')
})

// Automation / debugging handle (used by the end-to-end tests).
;(window as any).__kadr = { A, AI, ops, SPEED_PRESETS, useProject, useUI, player }

createRoot(document.getElementById('root')!).render(<App />)
