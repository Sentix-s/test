# Kadr Studio

A desktop video editor for Windows 10/11 (it also runs on Linux and macOS). It has a multitrack timeline, real-time GPU preview, colour grading, keyframes, effects, transitions, captions, local AI tools and FFmpeg export.

Stack: **Electron + React + TypeScript + Tailwind**, WebGL2 compositor, Web Audio, **FFmpeg** (bundled), SQLite (sql.js), transformers.js / ONNX Runtime for local AI.

---

## Install (Windows)

1. Download `KadrStudio-Setup-<version>.exe` from the **Releases** page: the `kadr-studio-latest` pre-release is built by CI from every push.
2. Run the installer. You can choose the install folder. It creates desktop and Start-menu shortcuts and associates `.kadr` project files with the app.
3. FFmpeg is included. You don't need to install anything else.

AI models are **not** bundled; they are downloaded from Hugging Face the first time you use the tool. The cache location is shown in **Settings → AI**, and you can delete it from there.

## Run from source

Requirements: Node.js 22+, npm.

```bash
cd kadr-studio
npm install          # also copies the ONNX Runtime wasm files (scripts/copy-ort.mjs)
npm run dev          # development with hot reload
npm run build        # production build into out/
npm start            # run the production build
```

## Build the installer

```bash
npm run dist:win     # Windows x64 NSIS installer → release/KadrStudio-Setup-<version>.exe
npm run dist:linux   # AppImage
```

The installer is built on a Windows machine, or in CI (`.github/workflows/kadr-studio.yml`). The workflow does the following:

1. Runs the typecheck and unit tests.
2. Builds the installer.
3. Installs it silently.
4. Starts the **installed** app in self-check mode (`"Kadr Studio.exe" --smoke`, which checks the UI, WebGL2 and the bundled FFmpeg/FFprobe).
5. Uninstalls it.
6. Publishes the `.exe` to the `kadr-studio-latest` pre-release.

## Tests

```bash
npm run typecheck
npm test                                    # unit tests (timeline operations, keyframes, speed)
xvfb-run -a npx electron . --no-sandbox --smoke   # start-up self check (Linux CI)
```

`tests/e2e/flow.mjs` drives the built app with Playwright and checks the full editing and export path:

1. Imports media.
2. Splits, applies a filter, an effect, a transition, text and a sticker, and inserts an image with ripple.
3. Exports an MP4.
4. Checks the result with ffprobe and pulls frames for inspection.

Run it like this:

```bash
npx electron-vite build
tests/e2e/make-media.sh /tmp/kadr-media
MEDIA=/tmp/kadr-media OUT=/tmp/kadr-out xvfb-run -a node tests/e2e/flow.mjs
# captions with local Whisper, AI tools, motion tracking (ground truth), effect preview:
MEDIA=/tmp/kadr-media OUT=/tmp/kadr-out STEPS=$PWD/tests/e2e/steps/captions.mjs xvfb-run -a node tests/e2e/run-steps.mjs
# the same against a packaged build: add EXE=$PWD/release/linux-unpacked/kadr-studio
```

---

## Features

### Interface
- **Top bar:** project, undo/redo, history, project settings, AI settings and export.
- **Left library** (9 tabs): Media, Audio, Text, Stickers, Effects, Transitions, Filters, Captions and AI Tools.
- **Centre:** the preview, with on-canvas transform handles, safe-area guides, preview quality, an eco (resource-saver) mode and full screen.
- **Right:** the inspector, with tabs that depend on the clip type (Video, Audio, Speed, Color, Animation, Effects, Text, Transition).
- **Bottom:** the multitrack timeline.
- All panels can be resized with splitters, and the layout is remembered.
- The layout is designed for 1920×1080 and scales down to 1180×700.

### Timeline
- Unlimited video, audio, text and effect tracks; a main-track magnet (on by default, toggle in the timeline toolbar) keeps the main track free of gaps.
- Split, trim (with ripple), move between tracks, snapping, multi-select, rubber-band selection.
- Copy, cut, paste, duplicate, group and ungroup, delete and ripple delete.
- Lock, hide and mute tracks; markers, in/out range, zoom and fit.
- Thumbnails (filmstrip) and audio waveforms on clips.
- Snapshot undo/redo with a history panel.
- Keyboard shortcuts are listed under **?** (Help → Shortcuts).

### Video tools
- **Transform:** position, scale, separate X/Y stretch, rotation, opacity, flip, rotate by 90°, Fill, blend modes.
- **Crop:** with aspect-ratio presets.
- **Masks:** linear, mirror, ellipse, rectangle, heart and star, each with feather, invert and position/size/rotation.
- **Chroma key:** with an eyedropper, tolerance, softness and spill suppression.
- **Speed:** constant speed 0.05×–100× or speed-ramp curves (presets plus a curve editor), with pitch preservation.
- **Smooth slow motion:** optical-flow frame interpolation via FFmpeg `minterpolate`.
- **Rendered in the background with FFmpeg:** reverse, freeze frame, stabilisation (`vidstab`) and motion blur. Undo restores the original.
- Every parameter has a numeric field, a slider and a keyframe button.

### Colour and filters
- **65 original filter presets** in 12 categories, with intensity control.
- You can save your own presets.
- **Grading tools:** exposure, contrast, highlights/shadows, whites/blacks, temperature/tint, saturation/vibrance, sharpen, clarity, grain, vignette.
- HSL for 8 colour bands, RGB/luma curves, and lift/gamma/gain colour wheels.

### Effects, transitions, text, stickers, audio
- **36 GPU effects** (blur, glow, shadow, glitch, VHS, RGB split, pixelate, film, lens and so on). They can be applied to a clip or as an adjustment layer, and their parameters can be keyframed.
- **30 GPU transitions** with adjustable duration and parameters.
- **Text:**
  - 23 templates.
  - 18 bundled open-source font families.
  - Stroke, shadow, background, letter spacing and line height.
  - In, out and loop animations.
  - Saved user styles.
- **33 original vector stickers.**
- **20 synthesised sound effects.**
- **Audio:**
  - Volume (keyframes), fades and pan.
  - 5-band EQ with presets, compressor and reverb.
  - Ducking (voice/music roles).
  - Noise reduction and voice enhancement (FFmpeg `afftdn` / filter chain).
  - Real-time preview through Web Audio, using the same processing chain as export.

### Keyframes and animation
- Keyframes for any numeric parameter.
- Easing presets and a custom bezier curve editor.

### Captions
- **Automatic captions on your computer** with Whisper (tiny/base/small) through ONNX Runtime (WebGPU if available, otherwise CPU/WASM).
- They have word-level timings and support RU, EN and 15 other languages, or automatic language detection.
- Caption styles include word-by-word karaoke highlight and pop animations.
- You can edit the text in the Captions panel.
- **SRT import and export.**
- **Optional cloud transcription:** any OpenAI-compatible `/audio/transcriptions` endpoint, using your own API key.

### AI tools (what is real, and how)
| Tool | How it works |
|---|---|
| Auto captions | Whisper (`onnx-community/whisper-*_timestamped`) runs on your computer, or a cloud STT service with your own key |
| Background removal | MODNet matting (`Xenova/modnet`, Apache-2.0) runs on your computer, frame by frame. Output is a VP9 video with alpha (limited to 2-minute clips) or a PNG |
| Upscale ×2 | Swin2SR (`Xenova/swin2SR-classical-sr-x2-64`, Apache-2.0) for images up to 1600 px. Video is upscaled with Lanczos, and the UI says plainly that this is **not** AI |
| Smart reframe | Saliency tracking (contrast, motion, skin tone) that sets keyframes on position |
| Motion tracking | Block matching (SAD template) that writes position keyframes |
| Scene detection / auto-split | FFmpeg scene score |
| Silence removal | FFmpeg `silencedetect`, then ripple delete |
| Highlights / Auto short | Loudness and scene-activity curves, giving markers or a new 9:16 project |
| Voice enhance / denoise | FFmpeg audio filters |
| Title ideas | A local LLM through Ollama, or any OpenAI-compatible endpoint with your key |

API keys are encrypted with the operating system's key store (Electron `safeStorage`) and never leave the main process.

### Export
- **Containers:** MP4, MOV, MKV, WebM.
- **Codecs:** H.264, H.265, VP9, AV1 (where FFmpeg supports them), ProRes.
- **Hardware encoders:** NVENC, Quick Sync and AMF are detected automatically.
- Resolution up to 4K, fps, quality (CRF) or bitrate mode, and audio codec and bitrate.
- Presets for YouTube, TikTok, Reels, Shorts and others, with an aspect-ratio warning.
- Export of the whole timeline or an in/out range.
- Progress, ETA, render fps and cancel (a cancelled export deletes the partial file).
- Export uses the **same WebGL compositor** as the preview, so the output matches what you saw. Decoding and encoding are done by FFmpeg.

### Projects
- Versioned JSON `.kadr` files with schema migration, and a recent-projects list.
- Autosave every 20 s and crash recovery on the next start.
- Proxy media for heavy files, caches and a resource-saver (eco) mode.

---

## Architecture

```
src/
  shared/        pure TypeScript, used by main and renderer
    types.ts       project model (versioned)
    timeline/      edit operations (insert/ripple/split/trim/move…), queries
    keyframes.ts   keyframe evaluation, easing, bezier
    speed.ts       speed curves ↔ source time mapping
    effects/ transitions/ filters/ text/   registries (data, no UI)
    export/        export settings and platform presets
    project/       new project, migrations
  main/          Electron main process
    ffmpeg/        run/probe, media import, proxies, bake (reverse/stabilise/…), analysis, HW detection
    export.ts      export orchestration (hidden export window + FFmpeg encoder)
    db.ts          SQLite (settings, recent projects, presets)
    projects.ts    save/open/autosave/recovery
    protocol.ts    media:// streaming protocol (range requests)
    secrets.ts     safeStorage-encrypted API keys
    ipc.ts         all IPC handlers
  preload/       typed window.api bridge
  renderer/
    src/engine/    WebGL2 compositor, shaders, colour, text/sticker sources, player, Web Audio chain
    src/export/    export renderer (FFmpeg decoders → compositor → encoder)
    src/ai/        transformers.js worker (Whisper, MODNet, Swin2SR) and tools
    src/store/     zustand stores (project with undo history, UI, presets, media cache)
    src/components/  UI: library, preview, inspector, timeline, dialogs
```

The preview and the export share the compositor (`engine/compositor.ts`). The preview feeds it `<video>` elements. Export feeds it exact frames decoded by FFmpeg, then reads the result back as YUV420 and pipes it to the encoder.

## Licences
- The application code is MIT.
- Filters, effects, transitions, stickers, sound effects and text templates are original to this project.
- The fonts are open-source (SIL OFL) via `@fontsource`.
- FFmpeg is distributed under LGPL/GPL through `ffmpeg-static`.
- AI models are downloaded from Hugging Face under their own licences (Whisper: MIT; MODNet and Swin2SR: Apache-2.0).
