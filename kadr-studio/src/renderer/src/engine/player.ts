/**
 * Player: owns the preview compositor, frame provider and audio engine and
 * drives playback from the audio clock. One instance for the editor.
 */
import { animState } from '@shared/animation'
import { param } from '@shared/keyframes'
import { projectDuration } from '@shared/timeline/query'
import type { Project, VisualClip } from '@shared/types'
import { getProject, useProject } from '../store/project'
import { useUI } from '../store/ui'
import { AudioPreview } from './audio/preview'
import { Compositor } from './compositor'
import { PreviewProvider } from './sources/preview-provider'

export interface LayerBox {
  cx: number // project px (centre)
  cy: number
  w: number // displayed size in project px (before rotation)
  h: number
  rotation: number
}

class Player {
  compositor: Compositor | null = null
  provider = new PreviewProvider()
  audio: AudioPreview | null = null
  private canvas: HTMLCanvasElement | null = null
  private raf = 0
  private subscribed = false
  private dirty = true
  private playStartCtx = 0
  private playStartTime = 0
  private lastRenderedVersion = -1
  private lastRenderedTime = -1
  fps = 0
  private frameTimes: number[] = []
  error: string | null = null
  onStats: (s: { fps: number; ms: number }) => void = () => {}

  attach(canvas: HTMLCanvasElement) {
    if (this.canvas === canvas) return
    this.canvas = canvas
    try {
      this.compositor?.dispose()
      this.compositor = new Compositor(canvas)
      this.error = null
    } catch (e: any) {
      this.error = String(e?.message ?? e)
      console.error(e)
    }
    this.audio ??= new AudioPreview()
    this.provider.onFrame = () => this.invalidate()
    cancelAnimationFrame(this.raf)
    const loop = () => {
      this.raf = requestAnimationFrame(loop)
      this.tick()
    }
    this.raf = requestAnimationFrame(loop)
    if (this.subscribed) return
    this.subscribed = true
    useProject.subscribe(() => this.invalidate())
    useUI.subscribe((s, prev) => {
      if (s.time !== prev.time || s.quality !== prev.quality || s.lowPower !== prev.lowPower || s.useProxies !== prev.useProxies) this.invalidate()
      if (s.masterVolume !== prev.masterVolume) this.audio?.setMasterVolume(s.masterVolume)
    })
  }

  invalidate() {
    this.dirty = true
  }

  get playing() {
    return useUI.getState().playing
  }

  play() {
    const ui = useUI.getState()
    if (ui.playing) return
    const end = projectDuration(getProject())
    let t = ui.time
    if (t >= end - 0.01) t = ui.rangeIn ?? 0
    this.audio ??= new AudioPreview()
    void this.audio.ctx.resume()
    this.playStartCtx = this.audio.ctx.currentTime
    this.playStartTime = t
    useUI.setState({ playing: true, time: t })
  }

  pause() {
    if (!useUI.getState().playing) return
    useUI.setState({ playing: false })
    this.provider.pauseAll()
    this.audio?.pauseAll()
    this.invalidate()
  }

  toggle() {
    if (this.playing) this.pause()
    else this.play()
  }

  /** Restart the clock after a seek during playback. */
  seek(t: number) {
    useUI.getState().setTime(t)
    if (this.playing && this.audio) {
      this.playStartCtx = this.audio.ctx.currentTime
      this.playStartTime = Math.max(0, t)
    }
  }

  private tick() {
    const ui = useUI.getState()
    const project = getProject()
    let time = ui.time
    if (ui.playing && this.audio) {
      time = this.playStartTime + (this.audio.ctx.currentTime - this.playStartCtx)
      const end = ui.rangeOut ?? projectDuration(project)
      if (time >= end) {
        if (ui.loop) {
          time = ui.rangeIn ?? 0
          this.playStartCtx = this.audio.ctx.currentTime
          this.playStartTime = time
        } else {
          time = end
          useUI.setState({ time })
          this.pause()
        }
      }
      if (Math.abs(time - ui.time) > 1e-4) useUI.setState({ time })
    }
    this.provider.useProxies = ui.useProxies
    this.provider.sync(project, time, ui.playing, !ui.playing)
    this.audio?.sync(project, time, ui.playing)
    const version = useProject.getState().version
    if (!ui.playing && !this.dirty && version === this.lastRenderedVersion && time === this.lastRenderedTime) return
    this.dirty = false
    this.lastRenderedVersion = version
    this.lastRenderedTime = time
    this.renderFrame(project, time)
  }

  private renderFrame(project: Project, time: number) {
    if (!this.compositor) return
    const ui = useUI.getState()
    const t0 = performance.now()
    try {
      const scale = ui.quality * (ui.lowPower ? 0.75 : 1)
      const target = this.compositor.render(project, time, this.provider, { scale, lowPower: ui.lowPower })
      this.compositor.present(target)
    } catch (e) {
      console.error(e)
    }
    const ms = performance.now() - t0
    const now = performance.now()
    this.frameTimes.push(now)
    while (this.frameTimes.length && now - this.frameTimes[0] > 1000) this.frameTimes.shift()
    this.fps = this.frameTimes.length
    this.onStats({ fps: this.fps, ms })
  }

  /** On-screen box of a visual clip at `time` (project pixels). */
  layerBox(project: Project, clip: VisualClip, time: number): LayerBox | null {
    const t = Math.max(0, Math.min(clip.duration, time - clip.start))
    const anim = animState(clip, t)
    const W = project.settings.width
    const H = project.settings.height
    const crop = clip.transform.crop
    let natW = 0
    let natH = 0
    let fitMedia = true
    if (clip.type === 'media') {
      const m = project.media.find((x) => x.id === clip.mediaId)
      if (!m) return null
      natW = m.width
      natH = m.height
    } else if (clip.type === 'sticker') {
      natW = natH = 512
    } else {
      const sc = Math.max(param(clip, 'transform.scale', t), 0.1)
      const r = this.compositor?.text.render(clip, t, W, Math.min(4, sc * useUI.getState().quality), 1)
      if (!r) return null
      natW = r.width
      natH = r.height
      fitMedia = false
    }
    const visW = natW * Math.max(0.01, 1 - crop.left - crop.right)
    const visH = natH * Math.max(0.01, 1 - crop.top - crop.bottom)
    const fit = fitMedia ? Math.min(W / visW, H / visH) : 1
    const s = param(clip, 'transform.scale', t) * anim.scale
    return {
      cx: W / 2 + param(clip, 'transform.x', t) + anim.dx * W,
      cy: H / 2 + param(clip, 'transform.y', t) + anim.dy * H,
      w: visW * fit * s * param(clip, 'transform.scaleX', t),
      h: visH * fit * s * param(clip, 'transform.scaleY', t),
      rotation: param(clip, 'transform.rotation', t) + anim.rotation
    }
  }

  /** Render the current frame into a small canvas data URL (thumbnails). */
  snapshot(width = 320): string | null {
    if (!this.canvas) return null
    const c = document.createElement('canvas')
    const ar = this.canvas.height / this.canvas.width
    c.width = width
    c.height = Math.round(width * ar)
    c.getContext('2d')!.drawImage(this.canvas, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.8)
  }

  get canvasElement() {
    return this.canvas
  }
}

export const player = new Player()
;(window as any).__player = player
