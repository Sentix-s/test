/**
 * Rendering engine: composites a project at a point in time on the GPU
 * (WebGL2). The same code renders the editor preview and every exported
 * frame, so exports match the preview exactly.
 *
 * Coordinate conventions: source textures have uv.y = 0 at the image top;
 * comp-space render targets use GL orientation (uv.y = 1 at the top).
 */
import { animState } from '@shared/animation'
import { EFFECT_MAP } from '@shared/effects/registry'
import { param } from '@shared/keyframes'
import { sourceTime } from '@shared/speed'
import { TRANSITION_MAP } from '@shared/transitions/registry'
import { clipEnd, renderOrder } from '@shared/timeline/query'
import type { AdjustmentClip, BlendMode, Clip, EffectInstance, MediaClip, MediaItem, Project, StickerClip, TextClip, Transition, VisualClip } from '@shared/types'
import { buildLut, effectiveColor, hexToRgb } from './color'
import { bindUnit, createTexture, SCRATCH_UNIT, mat3, Program, RenderTarget, TargetPool, VERT, VERT_QUAD, type GL } from './gl/glutil'
import { ADD_FS, BLUR_FS, EFFECT_SHADERS, MIX_FS, SHADOW_FS, THRESHOLD_FS } from './shaders/effects'
import { BLEND_FS, COPY_FS, PLACE_FS, PROCESS_FS, YUV_PACK_FS } from './shaders/process'
import { TRANSITION_FS } from './shaders/transitions'
import { TextRenderer } from './sources/text'

export type FrameData =
  | { kind: 'element'; source: TexImageSource; width: number; height: number; /** stable content key: skip re-upload when unchanged */ key?: string }
  | { kind: 'yuv'; y: Uint8Array; u: Uint8Array; v: Uint8Array; a?: Uint8Array | null; width: number; height: number; key?: string }

export interface FrameProvider {
  /** Frame of `media` at `sourceTime` for `clip`, or null when not available. */
  frame(clip: MediaClip, media: MediaItem, sourceTime: number): FrameData | null
  sticker(id: string): ImageBitmap | null
}

export interface RenderOptions {
  /** Output scale relative to the project size (preview quality). */
  scale: number
  /** Skip expensive effects (resource-saving mode). */
  lowPower?: boolean
  /** Hide clips (e.g. while the user drags) */
  hiddenClipIds?: Set<string>
  /** Exact output size (export); defaults to project size × scale. */
  size?: { width: number; height: number }
}

const BLEND_INDEX: Record<BlendMode, number> = {
  normal: 0,
  multiply: 1,
  screen: 2,
  overlay: 3,
  darken: 4,
  lighten: 5,
  add: 6,
  softLight: 7,
  hardLight: 8,
  difference: 9,
  colorDodge: 10,
  colorBurn: 11
}

const MASK_INDEX = { none: 0, rect: 1, ellipse: 2, linear: 3, mirror: 4, heart: 5, star: 6 } as const

/** Effect params expressed in project pixels (scaled with the preview size). */
const PX_PARAMS: Record<string, string[]> = {
  blur: ['radius'],
  glow: ['radius'],
  tiltShift: ['radius'],
  shadow: ['offsetX', 'offsetY', 'blur'],
  rgbSplit: ['amount'],
  pixelate: ['size'],
  halftone: ['size'],
  motionBlur: ['strength'],
  filmGrain: ['size'],
  glitch: ['blocks']
}

interface SrcTex {
  tex: WebGLTexture
  u?: WebGLTexture
  v?: WebGLTexture
  a?: WebGLTexture
  w: number
  h: number
  key?: string
  mode: number
  lastUsed: number
}

export class Compositor {
  readonly gl: GL
  private pool: TargetPool
  private vao: WebGLVertexArrayObject
  private progProcess: Program
  private progPlace: Program
  private progCopy: Program
  private progBlend: Program
  private progTransition: Program
  private progBlur: Program
  private progThreshold: Program
  private progAdd: Program
  private progShadow: Program
  private progMix: Program
  private progYuv: Program
  private effectProgs = new Map<string, Program>()
  private srcTextures = new Map<string, SrcTex>()
  private luts = new Map<string, WebGLTexture>()
  private identityLut: WebGLTexture
  private dummy: WebGLTexture
  readonly text = new TextRenderer()
  private frameNo = 0
  width = 0
  height = 0

  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    }) as GL | null
    if (!gl) throw new Error('WebGL2 is not available on this system (GPU drivers?)')
    this.gl = gl
    this.pool = new TargetPool(gl)
    this.vao = gl.createVertexArray()!
    gl.bindVertexArray(this.vao)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    this.progProcess = new Program(gl, VERT, PROCESS_FS, 'process')
    this.progPlace = new Program(gl, VERT_QUAD, PLACE_FS, 'place')
    this.progCopy = new Program(gl, VERT, COPY_FS, 'copy')
    this.progBlend = new Program(gl, VERT, BLEND_FS, 'blend')
    this.progTransition = new Program(gl, VERT, TRANSITION_FS, 'transition')
    this.progBlur = new Program(gl, VERT, BLUR_FS, 'blur')
    this.progThreshold = new Program(gl, VERT, THRESHOLD_FS, 'threshold')
    this.progAdd = new Program(gl, VERT, ADD_FS, 'add')
    this.progShadow = new Program(gl, VERT, SHADOW_FS, 'shadow')
    this.progMix = new Program(gl, VERT, MIX_FS, 'mix')
    this.progYuv = new Program(gl, VERT, YUV_PACK_FS, 'yuv')
    this.identityLut = this.lutTexture(new Uint8Array(Array.from({ length: 256 * 4 }, (_, i) => (i % 4 === 3 ? 255 : Math.floor(i / 4)))))
    this.dummy = createTexture(gl, 1, 1)
  }

  // ------------------------------------------------------------ helpers

  private draw() {
    const gl = this.gl
    gl.bindVertexArray(this.vao)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  private lutTexture(data: Uint8Array) {
    const gl = this.gl
    const t = createTexture(gl, 256, 1)
    bindUnit(gl, SCRATCH_UNIT, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
    return t
  }

  private effectProgram(id: string): Program | null {
    let p = this.effectProgs.get(id)
    if (!p) {
      const src = EFFECT_SHADERS[id]
      if (!src) return null
      p = new Program(this.gl, VERT, src, `effect:${id}`)
      this.effectProgs.set(id, p)
    }
    return p
  }

  private uploadR8(tex: WebGLTexture, w: number, h: number, data: Uint8Array) {
    const gl = this.gl
    bindUnit(gl, SCRATCH_UNIT, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data)
  }

  /** Upload a frame into the texture slot `slot`; returns the source descriptor. */
  private upload(slot: string, f: FrameData, premultiplied = false): SrcTex {
    const gl = this.gl
    let s = this.srcTextures.get(slot)
    if (!s) {
      s = { tex: createTexture(gl), w: 0, h: 0, mode: 0, lastUsed: 0 }
      this.srcTextures.set(slot, s)
    }
    s.lastUsed = this.frameNo
    if (f.key && s.key === f.key && s.w === f.width && s.h === f.height) return s
    s.key = f.key
    s.w = f.width
    s.h = f.height
    if (f.kind === 'element') {
      bindUnit(gl, SCRATCH_UNIT, s.tex)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, f.source)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      s.mode = premultiplied ? 3 : 0
    } else {
      s.u ??= createTexture(gl)
      s.v ??= createTexture(gl)
      this.uploadR8(s.tex, f.width, f.height, f.y)
      const cw = Math.ceil(f.width / 2)
      const ch = Math.ceil(f.height / 2)
      this.uploadR8(s.u, cw, ch, f.u)
      this.uploadR8(s.v, cw, ch, f.v)
      if (f.a) {
        s.a ??= createTexture(gl)
        this.uploadR8(s.a, f.width, f.height, f.a)
        s.mode = 2
      } else s.mode = 1
    }
    return s
  }

  /** Free textures of clips that were not used recently. */
  private gcTextures() {
    for (const [k, s] of this.srcTextures) {
      if (this.frameNo - s.lastUsed > 300) {
        const gl = this.gl
        gl.deleteTexture(s.tex)
        if (s.u) gl.deleteTexture(s.u)
        if (s.v) gl.deleteTexture(s.v)
        if (s.a) gl.deleteTexture(s.a)
        this.srcTextures.delete(k)
      }
    }
  }

  // ------------------------------------------------------------ passes

  private blur(src: RenderTarget, radius: number, band?: { pos: number; width: number }): RenderTarget {
    const r = Math.max(0, radius)
    if (r < 0.5) {
      const out = this.pool.acquire(src.width, src.height)
      this.copy(src.tex, out)
      return out
    }
    const taps = Math.min(32, Math.max(4, Math.ceil(r)))
    const a = this.pool.acquire(src.width, src.height)
    const b = this.pool.acquire(src.width, src.height)
    const p = this.progBlur.use()
    p.f('uTaps', taps).i('uUseMask', band ? 1 : 0)
    if (band) p.f('uBand', band.pos).f('uBandW', band.width)
    a.bind()
    p.tex('uTex', 0, src.tex).f('uDir', r / taps / src.width, 0)
    this.draw()
    b.bind()
    p.tex('uTex', 0, a.tex).f('uDir', 0, r / taps / src.height)
    this.draw()
    this.pool.release(a)
    return b
  }

  copy(tex: WebGLTexture, dst: RenderTarget | null, w?: number, h?: number) {
    const gl = this.gl
    if (dst) dst.bind()
    else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, w ?? this.canvas.width, h ?? this.canvas.height)
    }
    this.progCopy.use().tex('uTex', 0, tex)
    this.draw()
  }

  /** Apply the clip's comp-space effects chain; consumes `input`. */
  private applyEffects(input: RenderTarget, effects: EffectInstance[], clip: Clip, t: number, compScale: number, lowPower: boolean): RenderTarget {
    let cur = input
    const gl = this.gl
    for (const e of effects) {
      if (!e.enabled) continue
      const def = EFFECT_MAP[e.type]
      if (!def) continue
      if (lowPower && def.cost >= 3) continue
      const pv: Record<string, number> = {}
      for (const pd of def.params) {
        let v = param(clip, `effects.${e.id}.${pd.key}`, t)
        if (Number.isNaN(v)) v = pd.default
        if (PX_PARAMS[e.type]?.includes(pd.key)) v *= compScale
        pv[pd.key] = v
      }
      let out: RenderTarget
      switch (e.type) {
        case 'blur':
          out = this.blur(cur, pv.radius)
          break
        case 'tiltShift':
          out = this.blur(cur, pv.radius, { pos: pv.position, width: pv.width })
          break
        case 'glow': {
          const th = this.pool.acquire(cur.width, cur.height)
          th.bind()
          this.progThreshold.use().tex('uTex', 0, cur.tex).f('uThreshold', pv.threshold)
          this.draw()
          const bl = this.blur(th, pv.radius)
          this.pool.release(th)
          out = this.pool.acquire(cur.width, cur.height)
          out.bind()
          this.progAdd.use().tex('uTex', 0, cur.tex).tex('uGlow', 1, bl.tex).f('uIntensity', pv.intensity)
          this.draw()
          this.pool.release(bl)
          break
        }
        case 'shadow': {
          const bl = this.blur(cur, pv.blur)
          out = this.pool.acquire(cur.width, cur.height)
          out.bind()
          this.progShadow.use().tex('uTex', 0, cur.tex).tex('uBlurred', 1, bl.tex).f('uOffset', pv.offsetX / cur.width, -pv.offsetY / cur.height).f('uOpacity', pv.opacity)
          this.draw()
          this.pool.release(bl)
          break
        }
        default: {
          const prog = this.effectProgram(e.type)
          if (!prog) continue
          out = this.pool.acquire(cur.width, cur.height)
          out.bind()
          gl.clearColor(0, 0, 0, 0)
          gl.clear(gl.COLOR_BUFFER_BIT)
          prog.use().tex('uTex', 0, cur.tex).f('uRes', cur.width, cur.height).f('uTime', t)
          for (const [k, v] of Object.entries(pv)) prog.f(`u_${k}`, v)
          this.draw()
        }
      }
      this.pool.release(cur)
      cur = out
    }
    return cur
  }

  private setGradeUniforms(p: Program, clip: Clip, t: number, srcW: number, srcH: number) {
    const ec = effectiveColor(clip, t)
    p.i('uGrade', ec.isNeutral ? 0 : 1)
    const s = ec.scalars
    p.f('uExposure', s.exposure).f('uBrightness', s.brightness).f('uContrast', s.contrast).f('uSaturation', s.saturation).f('uVibrance', s.vibrance)
    p.f('uTemp', s.temperature).f('uTint', s.tint).f('uHighlights', s.highlights).f('uShadows', s.shadows).f('uWhites', s.whites).f('uBlacks', s.blacks)
    p.f('uSharp', s.sharpness).f('uVignette', s.vignette).f('uGrain', s.grain).f('uFade', s.fade)
    p.fv('uHsl', ec.hsl, 3)
    p.f('uLift', ...ec.lift).f('uGamma', ...ec.gamma).f('uGain', ...ec.gain)
    if (ec.curveSets.length) {
      let lut = this.luts.get(ec.lutKey)
      if (!lut) {
        lut = this.lutTexture(buildLut(ec.curveSets))
        this.luts.set(ec.lutKey, lut)
        if (this.luts.size > 64) {
          const first = this.luts.keys().next().value as string
          this.gl.deleteTexture(this.luts.get(first)!)
          this.luts.delete(first)
        }
      }
      p.tex('uLut', 4, lut).i('uUseLut', 1)
    } else p.tex('uLut', 4, this.identityLut).i('uUseLut', 0)
    p.f('uSize', srcW, srcH)
    p.f('uTime', t)
  }

  // ------------------------------------------------------------ layers

  /** Get the source texture for a visual clip. Returns null if no frame yet. */
  private source(clip: VisualClip, project: Project, t: number, provider: FrameProvider, compScale: number, reveal: number): { s: SrcTex; natW: number; natH: number; isMedia: boolean } | null {
    if (clip.type === 'media') {
      const media = project.media.find((m) => m.id === clip.mediaId)
      if (!media || !media.hasVideo && media.kind !== 'image') return null
      const st = sourceTime(clip, Math.max(0, t))
      const f = provider.frame(clip, media, Math.min(Math.max(0, st), Math.max(0, media.duration - 0.001)))
      if (!f) return null
      const slot = media.kind === 'image' ? `img:${media.id}` : `clip:${clip.id}`
      return { s: this.upload(slot, f), natW: media.width || f.width, natH: media.height || f.height, isMedia: true }
    }
    if (clip.type === 'text') {
      const sc = Math.max(param(clip, 'transform.scale', t), 0.1) * compScale
      const r = this.text.render(clip as TextClip, t, project.settings.width, Math.min(4, sc * 1.0), reveal)
      const s = this.upload(`text:${clip.id}`, { kind: 'element', source: r.canvas as any, width: r.canvas.width, height: r.canvas.height, key: r.key }, true)
      return { s, natW: r.width, natH: r.height, isMedia: false }
    }
    const bmp = provider.sticker((clip as StickerClip).stickerId)
    if (!bmp) return null
    const s = this.upload(`sticker:${(clip as StickerClip).stickerId}`, { kind: 'element', source: bmp, width: bmp.width, height: bmp.height, key: 'static' }, true)
    return { s, natW: bmp.width, natH: bmp.height, isMedia: true }
  }

  /**
   * Render a visual clip into a comp-sized target (premultiplied), or draw it
   * directly onto `directTarget` when possible (fast path). Returns the
   * target or null if drawn directly / nothing to draw.
   */
  private renderLayer(clip: VisualClip, project: Project, tRaw: number, provider: FrameProvider, W: number, H: number, opts: RenderOptions, directTarget: RenderTarget | null): RenderTarget | null {
    const gl = this.gl
    const t = tRaw
    const tc = Math.max(0, Math.min(clip.duration, t))
    const anim = animState(clip, tc)
    const compScale = W / project.settings.width
    const src = this.source(clip, project, t, provider, compScale, anim.reveal)
    if (!src) return null
    const { s } = src

    // --- process pass (source space)
    const tr = clip.transform
    const crop = tr.crop
    const needsProcess =
      s.mode === 1 || s.mode === 2 || clip.chroma.enabled || clip.mask.shape !== 'none' || !effectiveColor(clip, tc).isNeutral
    let srcTex: WebGLTexture = s.tex
    let processed: RenderTarget | null = null
    const scale = param(clip, 'transform.scale', tc) * anim.scale
    const sx = scale * param(clip, 'transform.scaleX', tc)
    const sy = scale * param(clip, 'transform.scaleY', tc)
    const visW = src.natW * Math.max(0.01, 1 - crop.left - crop.right)
    const visH = src.natH * Math.max(0.01, 1 - crop.top - crop.bottom)
    const fit = src.isMedia ? Math.min(W / visW, H / visH) : compScale
    const dispW = visW * fit * sx
    const dispH = visH * fit * sy
    if (needsProcess || s.mode === 0) {
      // process at the displayed resolution (never above the source)
      const k = Math.min(1, Math.max(Math.abs(dispW) / Math.max(1, visW), Math.abs(dispH) / Math.max(1, visH), 0.05))
      const pw = Math.max(2, Math.round(s.w * Math.min(1, k * 1.05)))
      const ph = Math.max(2, Math.round(s.h * Math.min(1, k * 1.05)))
      processed = this.pool.acquire(pw, ph)
      processed.bind()
      const p = this.progProcess.use()
      p.i('uSrcMode', s.mode).tex('uTex', 0, s.tex).i('uFlipY', 0)
      p.tex('uTexU', 1, s.u ?? this.dummy).tex('uTexV', 2, s.v ?? this.dummy).tex('uTexA', 3, s.a ?? this.dummy)
      p.f('uTexel', 1 / s.w, 1 / s.h)
      this.setGradeUniforms(p, clip, tc, s.w, s.h)
      const ck = clip.chroma
      p.i('uKey', ck.enabled ? 1 : 0)
      if (ck.enabled) p.f('uKeyColor', ...hexToRgb(ck.color)).f('uKeySim', ck.similarity).f('uKeySmooth', ck.smoothness).f('uKeySpill', ck.spill)
      const m = clip.mask
      p.i('uMaskShape', MASK_INDEX[m.shape])
      if (m.shape !== 'none') {
        p.f('uMaskC', param(clip, 'mask.cx', tc), param(clip, 'mask.cy', tc)).f('uMaskSize', param(clip, 'mask.width', tc), param(clip, 'mask.height', tc))
        p.f('uMaskRot', param(clip, 'mask.rotation', tc)).f('uMaskFeather', param(clip, 'mask.feather', tc)).f('uMaskRound', m.roundness).i('uMaskInvert', m.invert ? 1 : 0)
      }
      gl.disable(gl.BLEND)
      this.draw()
      srcTex = processed.tex
    }

    // --- place pass
    const x = param(clip, 'transform.x', tc) * compScale + anim.dx * W
    const y = param(clip, 'transform.y', tc) * compScale + anim.dy * H
    const rot = ((param(clip, 'transform.rotation', tc) + anim.rotation) * Math.PI) / 180
    const opacity = Math.max(0, Math.min(1, param(clip, 'transform.opacity', tc) * anim.opacity))
    const fx = tr.flipH ? -1 : 1
    const fy = tr.flipV ? -1 : 1
    const hw = (dispW / 2) * fx
    const hh = (dispH / 2) * fy
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)
    // px = C + R * (a.x*hw, a.y*hh) ; ndc = (px.x/W*2-1, 1-px.y/H*2)
    const cx = W / 2 + x
    const cy = H / 2 + y
    const m = mat3((cos * hw * 2) / W, (-sin * hw * 2) / H, (-sin * hh * 2) / W, (-cos * hh * 2) / H, (cx * 2) / W - 1, 1 - (cy * 2) / H)
    const effects = clip.effects.filter((e) => e.enabled)
    const blend = clip.blend
    const direct = directTarget && blend === 'normal' && effects.length === 0 && anim.blur < 0.5
    let target: RenderTarget
    if (direct) target = directTarget!
    else {
      target = this.pool.acquire(W, H)
      target.clear(0, 0, 0, 0)
    }
    target.bind()
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const p = this.progPlace.use()
    p.mat3('uMat', m).f('uUvRect', crop.left, crop.top, 1 - crop.right, 1 - crop.bottom).tex('uTex', 0, srcTex).f('uOpacity', opacity).f('uReveal', clip.type === 'text' ? 1 : anim.reveal)
    this.draw()
    gl.disable(gl.BLEND)
    this.pool.release(processed)
    if (direct) return null
    let out = target
    if (anim.blur >= 0.5) {
      const b = this.blur(out, anim.blur * compScale)
      this.pool.release(out)
      out = b
    }
    if (effects.length) out = this.applyEffects(out, effects, clip, tc, compScale, !!opts.lowPower)
    return out
  }

  private blendOnto(base: RenderTarget, layer: RenderTarget, mode: BlendMode): RenderTarget {
    const gl = this.gl
    if (mode === 'normal') {
      base.bind()
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      this.progCopy.use().tex('uTex', 0, layer.tex)
      this.draw()
      gl.disable(gl.BLEND)
      return base
    }
    const out = this.pool.acquire(base.width, base.height)
    out.bind()
    this.progBlend.use().tex('uBase', 0, base.tex).tex('uLayer', 1, layer.tex).i('uMode', BLEND_INDEX[mode]).f('uOpacity', 1)
    this.draw()
    this.pool.release(base)
    return out
  }

  private applyAdjustment(base: RenderTarget, clip: AdjustmentClip, t: number, compScale: number, lowPower: boolean): RenderTarget {
    let cur = base
    if (!effectiveColor(clip, t).isNeutral) {
      const out = this.pool.acquire(base.width, base.height)
      out.bind()
      const p = this.progProcess.use()
      p.i('uSrcMode', 3).tex('uTex', 0, base.tex).i('uKey', 0).i('uMaskShape', 0).i('uFlipY', 0)
      p.f('uTexel', 1 / base.width, 1 / base.height)
      this.setGradeUniforms(p, clip, t, base.width, base.height)
      this.draw()
      cur = out
      this.pool.release(base)
    }
    const effects = clip.effects.filter((e) => e.enabled)
    if (effects.length) cur = this.applyEffects(cur, effects, clip, t, compScale, lowPower)
    return cur
  }

  // ------------------------------------------------------------ frame

  /**
   * Render the project at `time`. Returns the final comp target (owned by the
   * pool: valid until the next render call).
   */
  private last: RenderTarget | null = null

  render(project: Project, time: number, provider: FrameProvider, opts: RenderOptions): RenderTarget {
    const gl = this.gl
    this.frameNo++
    const W = opts.size?.width ?? Math.max(2, Math.round(project.settings.width * opts.scale))
    const H = opts.size?.height ?? Math.max(2, Math.round(project.settings.height * opts.scale))
    if (W !== this.width || H !== this.height) {
      this.pool.trim(0)
      this.width = W
      this.height = H
    }
    this.pool.release(this.last)
    let base = this.pool.acquire(W, H)
    const bg = hexToRgb(project.settings.background)
    base.clear(bg[0], bg[1], bg[2], 1)
    const compScale = W / project.settings.width
    const clips = Object.values(project.clips)
    for (const track of renderOrder(project)) {
      if (track.hidden) continue
      const onTrack = clips.filter((c) => c.trackId === track.id && !opts.hiddenClipIds?.has(c.id))
      // transition in progress?
      const tr = project.transitions.find((x) => {
        if (x.trackId !== track.id) return false
        const a = project.clips[x.fromClipId]
        if (!a) return false
        const cut = clipEnd(a)
        return time >= cut - x.duration / 2 && time < cut + x.duration / 2
      })
      if (tr) {
        base = this.renderTransition(tr, project, time, provider, W, H, opts, base)
        continue
      }
      const clip = onTrack.find((c) => time >= c.start - 1e-6 && time < clipEnd(c) - 1e-6)
      if (!clip) continue
      const t = time - clip.start
      if (clip.type === 'adjustment') {
        base = this.applyAdjustment(base, clip, t, compScale, !!opts.lowPower)
        continue
      }
      if (clip.type === 'media') {
        const media = project.media.find((m) => m.id === clip.mediaId)
        if (!media || (!media.hasVideo && media.kind !== 'image')) continue
      }
      const layer = this.renderLayer(clip as VisualClip, project, t, provider, W, H, opts, base)
      if (layer) {
        base = this.blendOnto(base, layer, (clip as VisualClip).blend)
        this.pool.release(layer)
      }
    }
    this.last = base
    if (this.frameNo % 120 === 0) this.gcTextures()
    return base
  }

  private renderTransition(tr: Transition, project: Project, time: number, provider: FrameProvider, W: number, H: number, opts: RenderOptions, base: RenderTarget): RenderTarget {
    const a = project.clips[tr.fromClipId] as VisualClip
    const b = project.clips[tr.toClipId] as VisualClip
    const cut = clipEnd(a)
    const progress = (time - (cut - tr.duration / 2)) / tr.duration
    const la = a && a.type !== ('adjustment' as any) ? this.renderLayer(a, project, time - a.start, provider, W, H, opts, null) : null
    const lb = b && b.type !== ('adjustment' as any) ? this.renderLayer(b, project, time - b.start, provider, W, H, opts, null) : null
    const ta = la ?? this.emptyTarget(W, H)
    const tb = lb ?? this.emptyTarget(W, H)
    const def = TRANSITION_MAP[tr.type]
    const out = this.pool.acquire(W, H)
    out.bind()
    const p = this.progTransition.use()
    p.tex('uA', 0, ta.tex).tex('uB', 1, tb.tex).f('uProgress', progress).i('uKind', def?.kind ?? 0).f('uRes', W, H)
    const vals = (def?.params ?? []).map((pd) => tr.params[pd.key] ?? pd.default)
    p.f('uP0', vals[0] ?? 0).f('uP1', vals[1] ?? 0).f('uP2', vals[2] ?? 0).f('uP3', vals[3] ?? 0)
    this.draw()
    this.pool.release(ta)
    this.pool.release(tb)
    const res = this.blendOnto(base, out, 'normal')
    this.pool.release(out)
    return res
  }

  private emptyTarget(W: number, H: number) {
    const t = this.pool.acquire(W, H)
    t.clear(0, 0, 0, 0)
    return t
  }

  /** Draw a render target to the canvas (preview). */
  present(target: RenderTarget) {
    const c = this.canvas
    if (c.width !== target.width || c.height !== target.height) {
      c.width = target.width
      c.height = target.height
    }
    this.copy(target.tex, null, target.width, target.height)
  }

  /**
   * Read the target as planar YUV 4:2:0 (BT.709 limited) — the exact bytes
   * FFmpeg expects for `-pix_fmt yuv420p`. Width must be a multiple of 8.
   */
  readYuv420(target: RenderTarget, bg: string, out: Uint8Array): Uint8Array {
    const gl = this.gl
    const W = target.width
    const H = target.height
    const ySize = W * H
    const cSize = (W / 2) * (H / 2)
    const p = this.progYuv.use()
    p.tex('uTex', 0, target.tex).f('uSize', W, H).f('uBg', ...hexToRgb(bg))
    const planes: [number, number, number, number][] = [
      [0, W / 4, H, 0],
      [1, W / 8, H / 2, ySize],
      [2, W / 8, H / 2, ySize + cSize]
    ]
    for (const [plane, pw, ph, offset] of planes) {
      const rt = this.pool.acquire(pw, ph)
      rt.bind()
      p.i('uPlane', plane)
      this.draw()
      gl.readPixels(0, 0, pw, ph, gl.RGBA, gl.UNSIGNED_BYTE, out.subarray(offset, offset + pw * ph * 4))
      this.pool.release(rt)
    }
    return out
  }

  /** Read the target as top-down RGBA (fallback for odd sizes, thumbnails). */
  readRgba(target: RenderTarget, out?: Uint8Array): Uint8Array {
    const gl = this.gl
    const W = target.width
    const H = target.height
    const buf = new Uint8Array(W * H * 4)
    target.bind()
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf)
    const res = out ?? new Uint8Array(W * H * 4)
    const row = W * 4
    for (let y = 0; y < H; y++) res.set(buf.subarray((H - 1 - y) * row, (H - y) * row), y * row)
    return res
  }

  dispose() {
    this.pool.dispose()
    for (const s of this.srcTextures.values()) this.gl.deleteTexture(s.tex)
    this.srcTextures.clear()
  }
}
