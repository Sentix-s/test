/**
 * In / Out / Loop animation presets for clips, text and stickers. They are
 * evaluated on top of the keyframed transform.
 */
import { applyEasing } from './keyframes'
import type { ClipBase } from './types'

export interface AnimState {
  dx: number // fraction of project width
  dy: number // fraction of project height
  scale: number // multiplier
  rotation: number // degrees added
  opacity: number // multiplier
  blur: number // px
  reveal: number // 0..1 (text characters / wipe)
}

export interface AnimPresetDef {
  id: string
  name: string
  kinds: ('in' | 'out' | 'loop')[]
  textOnly?: boolean
}

export const ANIM_PRESETS: AnimPresetDef[] = [
  { id: 'fade', name: 'Fade', kinds: ['in', 'out'] },
  { id: 'slideUp', name: 'Slide Up', kinds: ['in', 'out'] },
  { id: 'slideDown', name: 'Slide Down', kinds: ['in', 'out'] },
  { id: 'slideLeft', name: 'Slide Left', kinds: ['in', 'out'] },
  { id: 'slideRight', name: 'Slide Right', kinds: ['in', 'out'] },
  { id: 'zoomIn', name: 'Zoom In', kinds: ['in', 'out'] },
  { id: 'zoomOut', name: 'Zoom Out', kinds: ['in', 'out'] },
  { id: 'pop', name: 'Pop', kinds: ['in', 'out'] },
  { id: 'spin', name: 'Spin', kinds: ['in', 'out'] },
  { id: 'blur', name: 'Blur', kinds: ['in', 'out'] },
  { id: 'bounce', name: 'Bounce', kinds: ['in'] },
  { id: 'drop', name: 'Drop', kinds: ['in'] },
  { id: 'typewriter', name: 'Typewriter', kinds: ['in', 'out'], textOnly: true },
  { id: 'wipe', name: 'Wipe Reveal', kinds: ['in', 'out'] },
  { id: 'pulse', name: 'Pulse', kinds: ['loop'] },
  { id: 'float', name: 'Float', kinds: ['loop'] },
  { id: 'wiggle', name: 'Wiggle', kinds: ['loop'] },
  { id: 'heartbeat', name: 'Heartbeat', kinds: ['loop'] },
  { id: 'flicker', name: 'Flicker', kinds: ['loop'] },
  { id: 'rotate', name: 'Rotate', kinds: ['loop'] },
  { id: 'kenBurns', name: 'Ken Burns', kinds: ['loop'] }
]

const identity = (): AnimState => ({ dx: 0, dy: 0, scale: 1, rotation: 0, opacity: 1, blur: 0, reveal: 1 })

/** Apply an entrance/exit preset at progress k (0 = hidden, 1 = fully shown). */
function applyEdge(s: AnimState, id: string, k: number, dirSign: 1 | -1): void {
  const e = applyEasing('easeOut', k)
  const inv = 1 - e
  switch (id) {
    case 'fade':
      s.opacity *= k
      break
    case 'slideUp':
      s.dy += 0.25 * inv * dirSign
      s.opacity *= Math.min(1, k * 2)
      break
    case 'slideDown':
      s.dy -= 0.25 * inv * dirSign
      s.opacity *= Math.min(1, k * 2)
      break
    case 'slideLeft':
      s.dx += 0.3 * inv * dirSign
      s.opacity *= Math.min(1, k * 2)
      break
    case 'slideRight':
      s.dx -= 0.3 * inv * dirSign
      s.opacity *= Math.min(1, k * 2)
      break
    case 'zoomIn':
      s.scale *= 0.4 + 0.6 * e
      s.opacity *= k
      break
    case 'zoomOut':
      s.scale *= 1 + 0.8 * inv
      s.opacity *= k
      break
    case 'pop': {
      // overshoot
      const b = applyEasing({ bezier: [0.34, 1.56, 0.64, 1] }, k)
      s.scale *= Math.max(0, b)
      s.opacity *= Math.min(1, k * 3)
      break
    }
    case 'spin':
      s.rotation += 180 * inv * dirSign
      s.scale *= 0.5 + 0.5 * e
      s.opacity *= k
      break
    case 'blur':
      s.blur += 24 * inv
      s.opacity *= k
      break
    case 'bounce': {
      // damped bounce from above
      const t = k
      const y = Math.abs(Math.cos(t * Math.PI * 2.5)) * Math.pow(1 - t, 2)
      s.dy -= 0.3 * y
      s.opacity *= Math.min(1, k * 4)
      break
    }
    case 'drop':
      s.dy -= 0.5 * inv
      s.opacity *= Math.min(1, k * 3)
      break
    case 'typewriter':
    case 'wipe':
      s.reveal = Math.min(s.reveal, k)
      break
  }
}

function applyLoop(s: AnimState, id: string, t: number, period: number): void {
  const ph = (t / Math.max(0.05, period)) * Math.PI * 2
  switch (id) {
    case 'pulse':
      s.scale *= 1 + 0.06 * Math.sin(ph)
      break
    case 'float':
      s.dy += 0.015 * Math.sin(ph)
      break
    case 'wiggle':
      s.rotation += 6 * Math.sin(ph * 2)
      break
    case 'heartbeat': {
      const x = (t / period) % 1
      s.scale *= 1 + 0.12 * Math.exp(-Math.pow((x - 0.1) * 18, 2)) + 0.08 * Math.exp(-Math.pow((x - 0.3) * 18, 2))
      break
    }
    case 'flicker':
      s.opacity *= 0.75 + 0.25 * (Math.sin(ph * 3.1) * Math.sin(ph * 7.3) > -0.3 ? 1 : 0.2)
      break
    case 'rotate':
      s.rotation += (t / period) * 360
      break
    case 'kenBurns':
      s.scale *= 1 + 0.12 * Math.min(1, t / period)
      s.dx += 0.02 * Math.min(1, t / period)
      break
  }
}

export function animState(clip: Pick<ClipBase, 'animation' | 'duration'>, t: number): AnimState {
  const s = identity()
  const a = clip.animation
  if (!a) return s
  if (a.loop) applyLoop(s, a.loop.id, t, a.loop.period)
  if (a.in && a.in.duration > 0 && t < a.in.duration) applyEdge(s, a.in.id, Math.max(0, t / a.in.duration), 1)
  if (a.out && a.out.duration > 0 && t > clip.duration - a.out.duration) {
    applyEdge(s, a.out.id, Math.max(0, (clip.duration - t) / a.out.duration), -1)
  }
  return s
}
