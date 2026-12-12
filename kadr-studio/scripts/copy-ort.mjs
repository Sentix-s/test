// Copies the ONNX Runtime WebAssembly files used by the local AI models into
// the renderer's public folder, so the app never loads them from a CDN.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const candidates = [join(root, 'node_modules/onnxruntime-web/dist'), join(root, 'node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist')]
const src = candidates.find((d) => existsSync(join(d, 'ort-wasm-simd-threaded.asyncify.wasm')))
if (!src) {
  console.warn('[copy-ort] onnxruntime-web not found; local AI models will be unavailable')
  process.exit(0)
}
const dest = join(root, 'src/renderer/public/ort')
mkdirSync(dest, { recursive: true })
for (const f of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) {
  if (existsSync(join(src, f))) copyFileSync(join(src, f), join(dest, f))
}
console.log('[copy-ort] copied ONNX Runtime wasm to', dest)
