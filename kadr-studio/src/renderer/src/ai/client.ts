/** UI-thread side of the AI worker: spawns it, proxies its disk cache, tracks jobs. */
import AiWorker from './worker?worker'

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void; onProgress?: (p: number, stage: string) => void }

let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, Pending>()
export let aiDevice: string | null = null

async function ensure(): Promise<Worker> {
  if (worker) return worker
  const info = await window.api.info()
  const w = new AiWorker()
  w.onmessage = async (e: MessageEvent<any>) => {
    const m = e.data
    if (m.type === 'cache-match') {
      const value = await window.api.modelCacheMatch(m.url).catch(() => null)
      w.postMessage({ type: 'cache-reply', rid: m.rid, value })
    } else if (m.type === 'cache-put') {
      const value = await window.api.modelCachePut(m.url, m.data).catch(() => null)
      w.postMessage({ type: 'cache-reply', rid: m.rid, value })
    } else if (m.type === 'progress') {
      pending.get(m.id)?.onProgress?.(m.progress, m.stage)
    } else if (m.type === 'result') {
      aiDevice = m.device
      pending.get(m.id)?.resolve(m.result)
      pending.delete(m.id)
    } else if (m.type === 'error') {
      pending.get(m.id)?.reject(new Error(m.message))
      pending.delete(m.id)
    }
  }
  w.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(`AI worker crashed: ${e.message}`))
    pending.clear()
    worker = null
  }
  w.postMessage({ type: 'init', ortDir: info.ortDir })
  worker = w
  return w
}

function call<T>(msg: Record<string, unknown>, transfer: Transferable[], onProgress?: (p: number, stage: string) => void): Promise<T> {
  return ensure().then(
    (w) =>
      new Promise<T>((resolve, reject) => {
        const id = ++nextId
        pending.set(id, { resolve, reject, onProgress })
        w.postMessage({ ...msg, type: 'run', id }, transfer)
      })
  )
}

/** Stop everything the worker is doing (the next call starts a fresh worker). */
export function cancelAi() {
  worker?.terminate()
  worker = null
  for (const p of pending.values()) p.reject(new Error('cancelled'))
  pending.clear()
}

export const WHISPER_MODELS = [
  { id: 'onnx-community/whisper-tiny_timestamped', label: 'Tiny (fast, ~40 MB)' },
  { id: 'onnx-community/whisper-base_timestamped', label: 'Base (balanced, ~80 MB)' },
  { id: 'onnx-community/whisper-small_timestamped', label: 'Small (accurate, ~250 MB)' }
]

export const LANGUAGES: { value: string; label: string }[] = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
  { value: 'uk', label: 'Українська' },
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt', label: 'Português' },
  { value: 'pl', label: 'Polski' },
  { value: 'tr', label: 'Türkçe' },
  { value: 'kk', label: 'Қазақша' },
  { value: 'zh', label: '中文' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'ar', label: 'العربية' },
  { value: 'hi', label: 'हिन्दी' }
]

export interface Word {
  text: string
  start: number
  end: number
}

export function transcribeLocal(audio: Float32Array, model: string, language: string | null, onProgress?: (p: number, stage: string) => void) {
  return call<Word[]>({ task: 'asr', audio, model, language }, [audio.buffer], onProgress)
}

/** Grayscale PNG matte of an image file (white = subject). */
export function matteFrame(path: string, onProgress?: (p: number, stage: string) => void) {
  return call<ArrayBuffer>({ task: 'matte', url: `media://file/${encodeURIComponent(path)}`, maxSide: 512 }, [], onProgress)
}

/** Swin2SR x2 upscale of an image file → PNG bytes. */
export function upscaleImage(path: string, onProgress?: (p: number, stage: string) => void) {
  return call<ArrayBuffer>({ task: 'upscale', url: `media://file/${encodeURIComponent(path)}` }, [], onProgress)
}
