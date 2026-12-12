import { defaultTextStyle } from '../project/defaults'
import type { AnimationPreset, TextStyle } from '../types'

export interface TextTemplate {
  id: string
  name: string
  category: 'Basic' | 'Titles' | 'Social' | 'Captions' | 'Lower thirds' | 'Neon'
  text: string
  style: Partial<TextStyle>
  animation?: Partial<AnimationPreset>
  y?: number // vertical offset as fraction of height
}

const s = (o: Partial<TextStyle>): Partial<TextStyle> => o
const sh = (color = '#000000', blur = 12, offsetY = 4, opacity = 0.5) => ({ enabled: true, color, blur, offsetX: 0, offsetY, opacity })
const st = (color = '#000000', width = 6) => ({ enabled: true, color, width })
const bg = (color = '#000000', opacity = 0.6, padding = 18, radius = 12) => ({ enabled: true, color, opacity, padding, radius })
const none = { enabled: false } as any

export const FONT_FAMILIES = [
  'Inter',
  'Roboto',
  'Montserrat',
  'Oswald',
  'Bebas Neue',
  'Playfair Display',
  'Pacifico',
  'Lobster',
  'Anton',
  'Russo One',
  'Comfortaa',
  'Caveat',
  'Press Start 2P',
  'Rubik',
  'Unbounded',
  'PT Serif',
  'Permanent Marker',
  'Righteous'
]

export const TEXT_TEMPLATES: TextTemplate[] = [
  { id: 'plain', name: 'Default', category: 'Basic', text: 'Default text', style: s({}) },
  { id: 'clean-white', name: 'Clean', category: 'Basic', text: 'Clean title', style: s({ fontFamily: 'Montserrat', fontWeight: 600, shadow: none }) },
  { id: 'outline', name: 'Outline', category: 'Basic', text: 'OUTLINE', style: s({ fontFamily: 'Anton', fontWeight: 400, stroke: st('#000000', 8), shadow: none, uppercase: true }) },
  { id: 'boxed', name: 'Boxed', category: 'Basic', text: 'Boxed text', style: s({ fontFamily: 'Inter', fontSize: 72, background: bg('#000000', 0.75), shadow: none }) },
  { id: 'serif', name: 'Editorial', category: 'Basic', text: 'Editorial', style: s({ fontFamily: 'Playfair Display', fontWeight: 700, italic: true, shadow: sh('#000', 20, 6, 0.35) }) },
  { id: 'title-big', name: 'Impact Title', category: 'Titles', text: 'BIG TITLE', style: s({ fontFamily: 'Bebas Neue', fontWeight: 400, fontSize: 180, letterSpacing: 6, shadow: sh('#000', 24, 8, 0.6) }), animation: { in: { id: 'zoomOut', duration: 0.6 }, out: { id: 'fade', duration: 0.4 } } },
  { id: 'title-cinema', name: 'Cinematic', category: 'Titles', text: 'THE JOURNEY', style: s({ fontFamily: 'Montserrat', fontWeight: 300, fontSize: 84, letterSpacing: 28, shadow: none }), animation: { in: { id: 'blur', duration: 1.2 }, out: { id: 'fade', duration: 1 } } },
  { id: 'title-retro', name: 'Retro Arcade', category: 'Titles', text: 'GAME OVER', style: s({ fontFamily: 'Press Start 2P', fontWeight: 400, fontSize: 72, color: '#ffe14d', stroke: st('#d4145a', 6), shadow: sh('#3b0a45', 0, 10, 1) }), animation: { in: { id: 'pop', duration: 0.4 }, loop: { id: 'flicker', period: 1.5 } } },
  { id: 'title-script', name: 'Script', category: 'Titles', text: 'Summer Vibes', style: s({ fontFamily: 'Pacifico', fontWeight: 400, fontSize: 120, color: '#ffffff', shadow: sh('#ff6a00', 30, 0, 0.8) }), animation: { in: { id: 'typewriter', duration: 1.2 } } },
  { id: 'title-gradient', name: 'Bold Rounded', category: 'Titles', text: 'Hello!', style: s({ fontFamily: 'Comfortaa', fontWeight: 700, fontSize: 130, color: '#ffd166', stroke: st('#073b4c', 10) }), animation: { in: { id: 'bounce', duration: 0.8 } } },
  { id: 'soc-subscribe', name: 'Subscribe', category: 'Social', text: 'SUBSCRIBE', style: s({ fontFamily: 'Rubik', fontWeight: 800, fontSize: 64, background: bg('#e62117', 1, 22, 14), shadow: none }), animation: { in: { id: 'pop', duration: 0.4 }, loop: { id: 'pulse', period: 1 } }, y: 0.3 },
  { id: 'soc-hook', name: 'Hook', category: 'Social', text: 'WAIT FOR IT…', style: s({ fontFamily: 'Anton', fontWeight: 400, fontSize: 110, color: '#ffffff', stroke: st('#000000', 10), uppercase: true }), animation: { in: { id: 'pop', duration: 0.35 }, loop: { id: 'wiggle', period: 1.2 } }, y: -0.3 },
  { id: 'soc-tag', name: 'Hashtag', category: 'Social', text: '#trending', style: s({ fontFamily: 'Unbounded', fontWeight: 700, fontSize: 64, color: '#111111', background: bg('#ffffff', 0.95, 16, 40), shadow: none }), animation: { in: { id: 'slideUp', duration: 0.4 } } },
  { id: 'soc-sticker', name: 'Sticker Label', category: 'Social', text: 'NEW!', style: s({ fontFamily: 'Righteous', fontWeight: 400, fontSize: 90, color: '#ffffff', background: bg('#7b2ff7', 1, 20, 24), shadow: sh('#000', 0, 8, 0.4) }), animation: { in: { id: 'spin', duration: 0.5 } } },
  { id: 'cap-classic', name: 'Caption Classic', category: 'Captions', text: 'Subtitle text', style: s({ fontFamily: 'Inter', fontWeight: 600, fontSize: 54, background: bg('#000000', 0.6, 12, 8), shadow: none }), y: 0.38 },
  { id: 'cap-bold', name: 'Caption Bold', category: 'Captions', text: 'Bold captions', style: s({ fontFamily: 'Montserrat', fontWeight: 800, fontSize: 72, stroke: st('#000000', 8), shadow: none, uppercase: true, highlightColor: '#ffd400' }), y: 0.3 },
  { id: 'cap-karaoke', name: 'Caption Karaoke', category: 'Captions', text: 'Word by word', style: s({ fontFamily: 'Rubik', fontWeight: 800, fontSize: 76, stroke: st('#000000', 9), highlightColor: '#22e07a', uppercase: true }), y: 0.3 },
  { id: 'cap-minimal', name: 'Caption Minimal', category: 'Captions', text: 'Minimal caption', style: s({ fontFamily: 'Inter', fontWeight: 500, fontSize: 48, shadow: sh('#000', 8, 2, 0.8) }), y: 0.4 },
  { id: 'lt-name', name: 'Name Tag', category: 'Lower thirds', text: 'Alex Morgan\nDirector', style: s({ fontFamily: 'Montserrat', fontWeight: 700, fontSize: 52, align: 'left', background: bg('#0d0d0d', 0.8, 22, 6), shadow: none }), animation: { in: { id: 'slideRight', duration: 0.5 }, out: { id: 'slideLeft', duration: 0.5 } }, y: 0.32 },
  { id: 'lt-accent', name: 'Accent Bar', category: 'Lower thirds', text: 'Breaking update', style: s({ fontFamily: 'Oswald', fontWeight: 600, fontSize: 56, color: '#111', background: bg('#ffcc00', 1, 16, 0), shadow: none, uppercase: true }), animation: { in: { id: 'wipe', duration: 0.6 } }, y: 0.33 },
  { id: 'neon-pink', name: 'Neon Pink', category: 'Neon', text: 'NEON', style: s({ fontFamily: 'Righteous', fontWeight: 400, fontSize: 140, color: '#ffe6f7', shadow: sh('#ff2bd6', 30, 0, 1), stroke: st('#ff2bd6', 3) }), animation: { loop: { id: 'flicker', period: 2 } } },
  { id: 'neon-cyan', name: 'Neon Cyan', category: 'Neon', text: 'OPEN 24/7', style: s({ fontFamily: 'Comfortaa', fontWeight: 700, fontSize: 110, color: '#e6fdff', shadow: sh('#00e5ff', 28, 0, 1), stroke: st('#00b8d4', 3) }), animation: { in: { id: 'fade', duration: 0.6 }, loop: { id: 'flicker', period: 3 } } },
  { id: 'neon-lime', name: 'Neon Lime', category: 'Neon', text: 'Night Mode', style: s({ fontFamily: 'Caveat', fontWeight: 700, fontSize: 150, color: '#f4ffe0', shadow: sh('#76ff03', 32, 0, 1) }) }
]

export function templateStyle(t: TextTemplate): TextStyle {
  const base = defaultTextStyle()
  const o = t.style
  return {
    ...base,
    ...o,
    stroke: { ...base.stroke, ...(o.stroke ?? {}) },
    shadow: { ...base.shadow, ...(o.shadow ?? {}) },
    background: { ...base.background, ...(o.background ?? {}) }
  }
}
