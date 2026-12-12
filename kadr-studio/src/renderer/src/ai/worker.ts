/**
 * AI worker: runs local models with transformers.js (ONNX Runtime Web, WebGPU
 * when available, otherwise WebAssembly) off the UI thread.
 *
 * Models are downloaded from huggingface.co on first use and cached on disk
 * by the main process (userData/models); nothing is sent anywhere else.
 *
 * Tasks:
 *  - asr:     Whisper speech recognition with word timestamps
 *  - matte:   MODNet portrait matting (background removal), one frame per call
 *  - upscale: Swin2SR x2 super-resolution for still images
 */
/// <reference lib="webworker" />
import { AutoModel, AutoProcessor, env, pipeline, RawImage, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

declare const self: DedicatedWorkerGlobalScope

type Req =
  | { type: 'init'; ortDir: string }
  | { type: 'cache-reply'; rid: number; value: string | null }
  | { type: 'run'; id: number; task: 'asr'; model: string; audio: Float32Array; language: string | null }
  | { type: 'run'; id: number; task: 'matte'; url: string; maxSide: number }
  | { type: 'run'; id: number; task: 'upscale'; url: string }

const pendingRpc = new Map<number, (v: string | null) => void>()
let rid = 0
function rpc(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<string | null> {
  return new Promise((resolve) => {
    const id = ++rid
    pendingRpc.set(id, resolve)
    self.postMessage({ ...msg, rid: id }, transfer)
  })
}

const mediaUrl = (p: string) => `media://file/${encodeURIComponent(p)}`

/** Disk cache via the main process (the browser Cache API is not used). */
env.useBrowserCache = false
env.allowLocalModels = false
env.useCustomCache = true
env.customCache = {
  async match(key: string | Request) {
    const url = typeof key === 'string' ? key : key.url
    const file = await rpc({ type: 'cache-match', url })
    if (!file) return undefined
    const r = await fetch(mediaUrl(file))
    return r.ok ? r : undefined
  },
  async put(key: string | Request, response: Response) {
    const url = typeof key === 'string' ? key : key.url
    const data = await response.arrayBuffer()
    await rpc({ type: 'cache-put', url, data }, [data])
  }
} as any

let device: 'webgpu' | 'wasm' = 'wasm'
async function detectDevice() {
  try {
    const gpu = (navigator as any).gpu
    if (gpu && (await gpu.requestAdapter())) device = 'webgpu'
  } catch {
    device = 'wasm'
  }
}

let currentJob = 0
function progress(p: number, stage: string) {
  self.postMessage({ type: 'progress', id: currentJob, progress: p, stage })
}

// Download progress for model files, aggregated per model.
function downloadProgress(label: string) {
  const files = new Map<string, { loaded: number; total: number }>()
  return (e: any) => {
    if (e.status === 'progress' && e.file) {
      files.set(e.file, { loaded: e.loaded ?? 0, total: e.total ?? 0 })
      let l = 0
      let t = 0
      for (const f of files.values()) {
        l += f.loaded
        t += f.total
      }
      if (t > 0) progress(l / t, `Downloading ${label} (${(t / 1e6).toFixed(0)} MB)`)
    }
  }
}

// ------------------------------------------------------------------ Whisper

const asrCache = new Map<string, Promise<AutomaticSpeechRecognitionPipeline>>()
function asr(model: string) {
  let p = asrCache.get(model)
  if (!p) {
    const load = (dev: 'webgpu' | 'wasm') =>
      pipeline('automatic-speech-recognition', model, {
        device: dev,
        dtype: dev === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : { encoder_model: 'q8', decoder_model_merged: 'q8' },
        progress_callback: downloadProgress('speech model')
      } as any) as unknown as Promise<AutomaticSpeechRecognitionPipeline>
    p = load(device).catch((e) => {
      if (device !== 'webgpu') throw e
      device = 'wasm'
      return load('wasm')
    })
    asrCache.set(model, p)
    p.catch(() => asrCache.delete(model))
  }
  return p
}

async function runAsr(model: string, audio: Float32Array, language: string | null) {
  progress(0, 'Loading speech model')
  const pipe = await asr(model)
  progress(0, 'Recognising speech')
  const words: { text: string; start: number; end: number }[] = []
  // Process in 30 s windows ourselves so progress can be reported.
  const SR = 16000
  const WIN = 30 * SR
  for (let off = 0; off < audio.length; off += WIN) {
    const piece = audio.subarray(off, Math.min(audio.length, off + WIN))
    if (rms(piece) < 0.002) continue // silence: skip (Whisper hallucinates on silence)
    const out: any = await pipe(piece, {
      return_timestamps: 'word',
      ...(language ? { language, task: 'transcribe' } : {})
    } as any)
    const base = off / SR
    const dur = piece.length / SR
    for (const c of out.chunks ?? []) {
      const s = Number(c.timestamp?.[0] ?? 0)
      const e = Number(c.timestamp?.[1] ?? s + 0.3)
      const text = String(c.text ?? '').trim()
      if (!text) continue
      words.push({ text, start: base + Math.min(s, dur), end: base + Math.min(Math.max(e, s + 0.05), dur) })
    }
    progress(Math.min(1, (off + WIN) / audio.length), 'Recognising speech')
  }
  return words
}

function rms(a: Float32Array) {
  let s = 0
  for (let i = 0; i < a.length; i += 4) s += a[i] * a[i]
  return Math.sqrt(s / Math.max(1, a.length / 4))
}

// ------------------------------------------------------------------ MODNet

let matteModel: Promise<{ model: any; processor: any }> | null = null
function modnet() {
  if (!matteModel) {
    matteModel = (async () => {
      const cb = downloadProgress('matting model')
      const opts = { progress_callback: cb } as any
      const model = await AutoModel.from_pretrained('Xenova/modnet', { ...opts, device, dtype: 'fp32' }).catch(() =>
        AutoModel.from_pretrained('Xenova/modnet', { ...opts, device: 'wasm', dtype: 'fp32' })
      )
      const processor = await AutoProcessor.from_pretrained('Xenova/modnet', opts)
      return { model, processor }
    })()
    matteModel.catch(() => (matteModel = null))
  }
  return matteModel
}

async function loadImage(url: string): Promise<{ img: RawImage; bitmap: ImageBitmap }> {
  const blob = await (await fetch(url)).blob()
  const bitmap = await createImageBitmap(blob)
  const c = new OffscreenCanvas(bitmap.width, bitmap.height)
  const g = c.getContext('2d')!
  g.drawImage(bitmap, 0, 0)
  const data = g.getImageData(0, 0, bitmap.width, bitmap.height).data
  return { img: new RawImage(new Uint8ClampedArray(data), bitmap.width, bitmap.height, 4), bitmap }
}

async function runMatte(url: string): Promise<ArrayBuffer> {
  const { model, processor } = await modnet()
  const { img } = await loadImage(url)
  const rgb = img.rgb()
  const { pixel_values } = await processor(rgb)
  const { output } = await model({ input: pixel_values })
  const mask = await RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(img.width, img.height)
  // grayscale PNG matte
  const c = new OffscreenCanvas(img.width, img.height)
  const g = c.getContext('2d')!
  const id = g.createImageData(img.width, img.height)
  const m = mask.data
  for (let i = 0, j = 0; i < m.length; i++, j += 4) {
    id.data[j] = id.data[j + 1] = id.data[j + 2] = m[i]
    id.data[j + 3] = 255
  }
  g.putImageData(id, 0, 0)
  return (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()
}

// ------------------------------------------------------------------ Swin2SR

let upscaler: Promise<any> | null = null
async function runUpscale(url: string): Promise<ArrayBuffer> {
  if (!upscaler) {
    upscaler = pipeline('image-to-image', 'Xenova/swin2SR-classical-sr-x2-64', { device: 'wasm', dtype: 'fp32', progress_callback: downloadProgress('upscaling model') } as any)
    upscaler.catch(() => (upscaler = null))
  }
  const pipe = await upscaler
  progress(0, 'Upscaling')
  const { img } = await loadImage(url)
  // Tile to bound memory: 128 px tiles with 8 px overlap, x2 output.
  const T = 128
  const O = 8
  const W = img.width
  const H = img.height
  const out = new OffscreenCanvas(W * 2, H * 2)
  const og = out.getContext('2d')!
  const src = new OffscreenCanvas(W, H)
  const sg = src.getContext('2d')!
  sg.putImageData(new ImageData(new Uint8ClampedArray(img.data), W, H), 0, 0)
  const tilesX = Math.ceil(W / T)
  const tilesY = Math.ceil(H / T)
  let done = 0
  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      const x0 = Math.max(0, tx * T - O)
      const y0 = Math.max(0, ty * T - O)
      const x1 = Math.min(W, (tx + 1) * T + O)
      const y1 = Math.min(H, (ty + 1) * T + O)
      const tile = sg.getImageData(x0, y0, x1 - x0, y1 - y0)
      const raw = new RawImage(new Uint8ClampedArray(tile.data), tile.width, tile.height, 4).rgb()
      const res: RawImage = await pipe(raw)
      const rgba = res.rgba()
      const tileOut = new ImageData(new Uint8ClampedArray(rgba.data), rgba.width, rgba.height)
      const tmp = new OffscreenCanvas(rgba.width, rgba.height)
      tmp.getContext('2d')!.putImageData(tileOut, 0, 0)
      // copy the tile without its overlap margins
      const cx0 = tx * T - x0
      const cy0 = ty * T - y0
      const cw = Math.min(T, W - tx * T)
      const ch = Math.min(T, H - ty * T)
      og.drawImage(tmp, cx0 * 2, cy0 * 2, cw * 2, ch * 2, tx * T * 2, ty * T * 2, cw * 2, ch * 2)
      done++
      progress(done / (tilesX * tilesY), 'Upscaling')
    }
  }
  return (await out.convertToBlob({ type: 'image/png' })).arrayBuffer()
}

// ------------------------------------------------------------------ dispatch

let queue = Promise.resolve()

self.onmessage = (e: MessageEvent<Req>) => {
  const m = e.data
  if (m.type === 'init') {
    ;(env.backends.onnx as any).wasm.wasmPaths = {
      mjs: mediaUrl(`${m.ortDir}/ort-wasm-simd-threaded.asyncify.mjs`),
      wasm: mediaUrl(`${m.ortDir}/ort-wasm-simd-threaded.asyncify.wasm`)
    }
    ;(env.backends.onnx as any).wasm.numThreads = typeof SharedArrayBuffer !== 'undefined' ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1
    queue = queue.then(detectDevice)
    return
  }
  if (m.type === 'cache-reply') {
    pendingRpc.get(m.rid)?.(m.value)
    pendingRpc.delete(m.rid)
    return
  }
  if (m.type === 'run') {
    queue = queue.then(async () => {
      currentJob = m.id
      try {
        let result: unknown
        let transfer: Transferable[] = []
        if (m.task === 'asr') result = await runAsr(m.model, m.audio, m.language)
        else if (m.task === 'matte') {
          const b = await runMatte(m.url)
          result = b
          transfer = [b]
        } else {
          const b = await runUpscale(m.url)
          result = b
          transfer = [b]
        }
        self.postMessage({ type: 'result', id: m.id, result, device }, transfer)
      } catch (err: any) {
        self.postMessage({ type: 'error', id: m.id, message: String(err?.message ?? err) })
      }
    })
  }
}
