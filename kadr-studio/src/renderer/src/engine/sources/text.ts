/**
 * Text rasteriser: lays out a TextClip with wrapping, letter spacing,
 * stroke, shadow, per-line backgrounds and per-word animation (karaoke
 * highlight, pop, reveal, typewriter) into a canvas.
 */
import type { TextClip } from '@shared/types'

export interface TextRaster {
  canvas: HTMLCanvasElement | OffscreenCanvas
  /** Size in project pixels (canvas size / scale factor). */
  width: number
  height: number
  key: string
}

interface Token {
  text: string
  wordIndex: number
  x: number
  w: number
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function rgba(hex: string, a: number) {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${a})`
}

export class TextRenderer {
  private canvas = makeCanvas(16, 16)
  private ctx = this.canvas.getContext('2d') as CanvasRenderingContext2D
  private cache = new Map<string, TextRaster>()

  /** Words visible / active at clip-local time t (caption animations). */
  private wordState(clip: TextClip, t: number) {
    const words = clip.words
    if (!words?.length || !clip.wordAnimation || clip.wordAnimation === 'none') return { active: -1, visible: Number.POSITIVE_INFINITY }
    let active = -1
    let visible = 0
    for (let i = 0; i < words.length; i++) {
      if (words[i].start <= t) visible = i + 1
      if (t >= words[i].start && t < Math.max(words[i].end, words[i + 1]?.start ?? words[i].end)) active = i
    }
    return { active, visible: clip.wordAnimation === 'reveal' ? visible : Number.POSITIVE_INFINITY }
  }

  render(clip: TextClip, t: number, compWidth: number, scale: number, reveal: number): TextRaster {
    const st = clip.style
    const sf = Math.max(0.25, Math.min(4, scale))
    const { active, visible } = this.wordState(clip, t)
    const typeChars = reveal < 1 ? reveal : 1
    const key = JSON.stringify([clip.text, st, sf.toFixed(2), active, visible, clip.wordAnimation, typeChars.toFixed(3), compWidth])
    const hit = this.cache.get(clip.id)
    if (hit && hit.key === key) return hit

    const ctx = this.ctx
    const size = st.fontSize * sf
    const font = `${st.italic ? 'italic ' : ''}${st.fontWeight} ${size}px "${st.fontFamily}", "Inter", sans-serif`
    ctx.font = font
    ;(ctx as any).letterSpacing = `${st.letterSpacing * sf}px`
    const text = st.uppercase ? clip.text.toUpperCase() : clip.text
    const maxW = st.maxWidth * compWidth * sf
    const spaceW = ctx.measureText(' ').width
    // layout
    const lines: { tokens: Token[]; width: number }[] = []
    let wordIndex = 0
    for (const para of text.split('\n')) {
      let line: Token[] = []
      let x = 0
      for (const word of para.split(/\s+/).filter((w) => w.length)) {
        const w = ctx.measureText(word).width
        if (line.length && x + w > maxW) {
          lines.push({ tokens: line, width: x - spaceW })
          line = []
          x = 0
        }
        line.push({ text: word, wordIndex: wordIndex++, x, w })
        x += w + spaceW
      }
      lines.push({ tokens: line, width: Math.max(0, x - spaceW) })
    }
    const lh = size * st.lineHeight
    const blockW = Math.max(1, ...lines.map((l) => l.width))
    const blockH = lines.length * lh
    const bgPad = st.background.enabled ? st.background.padding * sf : 0
    const shadowPad = st.shadow.enabled ? (st.shadow.blur * 2 + Math.max(Math.abs(st.shadow.offsetX), Math.abs(st.shadow.offsetY))) * sf : 0
    const strokePad = st.stroke.enabled ? st.stroke.width * sf : 0
    const pad = Math.ceil(Math.max(bgPad, shadowPad, strokePad) + 8 * sf + size * 0.25)
    const W = Math.ceil(blockW + pad * 2)
    const H = Math.ceil(blockH + pad * 2)
    // own canvas per clip so textures can be uploaded independently
    const canvas = hit?.canvas && hit.canvas.width === W && hit.canvas.height === H ? hit.canvas : makeCanvas(W, H)
    if (canvas.width !== W) canvas.width = W
    if (canvas.height !== H) canvas.height = H
    const c = canvas.getContext('2d') as CanvasRenderingContext2D
    c.clearRect(0, 0, W, H)
    c.font = font
    ;(c as any).letterSpacing = `${st.letterSpacing * sf}px`
    c.textBaseline = 'alphabetic'
    const ascent = size * 0.8
    const totalChars = text.replace(/\s+/g, '').length
    let charBudget = typeChars < 1 ? Math.floor(totalChars * typeChars) : Number.POSITIVE_INFINITY

    // backgrounds per line
    lines.forEach((ln, i) => {
      if (!st.background.enabled || !ln.tokens.length) return
      const lx = this.lineX(st.align, pad, blockW, ln.width)
      const y = pad + i * lh
      const r = st.background.radius * sf
      c.fillStyle = rgba(st.background.color, st.background.opacity)
      c.beginPath()
      ;(c as any).roundRect(lx - bgPad, y - bgPad * 0.4, ln.width + bgPad * 2, lh + bgPad * 0.8, r)
      c.fill()
    })

    const drawPass = (mode: 'stroke' | 'fill', withShadow: boolean) => {
      let budget = charBudget
      c.save()
      if (withShadow && st.shadow.enabled) {
        c.shadowColor = rgba(st.shadow.color, st.shadow.opacity)
        c.shadowBlur = st.shadow.blur * sf
        c.shadowOffsetX = st.shadow.offsetX * sf
        c.shadowOffsetY = st.shadow.offsetY * sf
      }
      lines.forEach((ln, i) => {
        const lx = this.lineX(st.align, pad, blockW, ln.width)
        const baseY = pad + i * lh + (lh - size) / 2 + ascent
        for (const tk of ln.tokens) {
          if (tk.wordIndex >= visible) continue
          let s = tk.text
          if (budget !== Number.POSITIVE_INFINITY) {
            if (budget <= 0) continue
            s = s.slice(0, budget)
            budget -= tk.text.length
          }
          const isActive = tk.wordIndex === active
          const x = lx + tk.x
          c.save()
          if (isActive && clip.wordAnimation === 'pop') {
            const cx = x + tk.w / 2
            const cy = baseY - size * 0.35
            c.translate(cx, cy)
            c.scale(1.18, 1.18)
            c.translate(-cx, -cy)
          }
          if (mode === 'stroke') {
            c.lineJoin = 'round'
            c.miterLimit = 2
            c.lineWidth = st.stroke.width * 2 * sf
            c.strokeStyle = st.stroke.color
            c.strokeText(s, x, baseY)
          } else {
            c.fillStyle = isActive && (clip.wordAnimation === 'highlight' || clip.wordAnimation === 'pop') ? st.highlightColor : st.color
            c.fillText(s, x, baseY)
            if (st.underline) c.fillRect(x, baseY + size * 0.08, c.measureText(s).width, Math.max(1, size * 0.06))
          }
          c.restore()
        }
      })
      c.restore()
    }
    if (st.stroke.enabled && st.stroke.width > 0) {
      drawPass('stroke', true)
      drawPass('fill', false)
    } else drawPass('fill', true)
    charBudget = 0

    const raster: TextRaster = { canvas, width: W / sf, height: H / sf, key }
    this.cache.set(clip.id, raster)
    return raster
  }

  private lineX(align: 'left' | 'center' | 'right', pad: number, blockW: number, lineW: number) {
    if (align === 'left') return pad
    if (align === 'right') return pad + blockW - lineW
    return pad + (blockW - lineW) / 2
  }

  evict(clipId: string) {
    this.cache.delete(clipId)
  }

  clear() {
    this.cache.clear()
  }
}
