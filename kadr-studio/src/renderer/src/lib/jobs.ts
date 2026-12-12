import { uid } from '@shared/id'
import { useUI } from '../store/ui'

let listening = false

function ensureListener() {
  if (listening) return
  listening = true
  window.api.onJobProgress((p) => useUI.getState().updateJob(p.jobId, { progress: p.progress, stage: p.stage }))
}

/** Run a background job with a progress entry in the jobs panel. */
export async function runJob<T>(label: string, fn: (jobId: string, progress: (p: number, stage?: string) => void) => Promise<T>, cancellable = true): Promise<T | null> {
  ensureListener()
  const id = uid('job')
  const ui = useUI.getState()
  ui.addJob({ id, label, progress: 0, cancellable })
  try {
    const r = await fn(id, (p, stage) => useUI.getState().updateJob(id, { progress: p, stage }))
    useUI.getState().removeJob(id)
    return r
  } catch (e: any) {
    useUI.getState().removeJob(id)
    const msg = String(e?.message ?? e)
    if (/cancel/i.test(msg)) {
      useUI.getState().toast(`${label}: cancelled`)
      return null
    }
    useUI.getState().toast(`${label} failed: ${msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'error')
    console.error(e)
    return null
  }
}

export function cancelJob(id: string) {
  void window.api.cancelJob(id)
  // AI jobs running in the renderer register their own cancel handlers
  cancelHandlers.get(id)?.()
}

export const cancelHandlers = new Map<string, () => void>()
