import { p, type ParamDef } from '../params'

export type TransitionCategory = 'Basic' | 'Slide' | 'Wipe' | 'Zoom' | 'Effect' | 'Light' | 'Shape'

export interface TransitionDef {
  id: string
  name: string
  category: TransitionCategory
  params: ParamDef[]
  /** Fragment kind index used by the transition shader. */
  kind: number
}

const dir = (def = 0): ParamDef => ({
  ...p('direction', 'Direction', 0, 3, def, 1),
  options: [
    { value: 0, label: 'Left' },
    { value: 1, label: 'Right' },
    { value: 2, label: 'Up' },
    { value: 3, label: 'Down' }
  ]
})

export const TRANSITIONS: TransitionDef[] = [
  { id: 'dissolve', name: 'Dissolve', category: 'Basic', kind: 0, params: [] },
  { id: 'fadeBlack', name: 'Fade to Black', category: 'Basic', kind: 1, params: [] },
  { id: 'fadeWhite', name: 'Fade to White', category: 'Basic', kind: 2, params: [] },
  { id: 'blur', name: 'Blur', category: 'Basic', kind: 3, params: [p('strength', 'Strength', 0, 1, 0.7)] },
  { id: 'slide', name: 'Slide', category: 'Slide', kind: 4, params: [dir(0)] },
  { id: 'push', name: 'Push', category: 'Slide', kind: 5, params: [dir(0)] },
  { id: 'whip', name: 'Whip Pan', category: 'Slide', kind: 6, params: [dir(0)] },
  { id: 'wipe', name: 'Wipe', category: 'Wipe', kind: 7, params: [dir(0), p('softness', 'Softness', 0, 0.5, 0.05)] },
  { id: 'wipeDiagonal', name: 'Diagonal Wipe', category: 'Wipe', kind: 8, params: [p('softness', 'Softness', 0, 0.5, 0.08)] },
  { id: 'iris', name: 'Circle Reveal', category: 'Shape', kind: 9, params: [p('softness', 'Softness', 0, 0.5, 0.04)] },
  { id: 'clock', name: 'Clock Wipe', category: 'Wipe', kind: 10, params: [p('softness', 'Softness', 0, 0.3, 0.02)] },
  { id: 'blinds', name: 'Blinds', category: 'Wipe', kind: 11, params: [p('count', 'Slats', 2, 30, 10, 1)] },
  { id: 'zoomIn', name: 'Zoom In', category: 'Zoom', kind: 12, params: [p('strength', 'Strength', 0, 1, 0.6)] },
  { id: 'zoomOut', name: 'Zoom Out', category: 'Zoom', kind: 13, params: [p('strength', 'Strength', 0, 1, 0.6)] },
  { id: 'spin', name: 'Spin', category: 'Zoom', kind: 14, params: [p('turns', 'Turns', -2, 2, 1, 0.25)] },
  { id: 'glitch', name: 'Glitch', category: 'Effect', kind: 15, params: [p('intensity', 'Intensity', 0, 1, 0.8)] },
  { id: 'flash', name: 'Flash', category: 'Light', kind: 16, params: [p('intensity', 'Intensity', 0, 2, 1.2)] },
  { id: 'distortion', name: 'Ripple Distortion', category: 'Effect', kind: 17, params: [p('amplitude', 'Amplitude', 0, 0.2, 0.06, 0.005), p('frequency', 'Frequency', 2, 60, 24, 1)] },
  { id: 'lightLeak', name: 'Light Leak', category: 'Light', kind: 18, params: [p('hue', 'Hue', 0, 360, 30, 1, '°')] },
  { id: 'pixelate', name: 'Pixelate', category: 'Effect', kind: 19, params: [p('size', 'Max block', 8, 200, 60, 1)] },
  { id: 'rgbSplit', name: 'RGB Split', category: 'Effect', kind: 20, params: [p('amount', 'Amount', 0, 0.2, 0.06, 0.005)] },
  { id: 'swirl', name: 'Swirl', category: 'Effect', kind: 21, params: [p('angle', 'Angle', -1440, 1440, 540, 10, '°')] },
  { id: 'filmBurn', name: 'Film Burn', category: 'Light', kind: 22, params: [p('hue', 'Hue', 0, 360, 20, 1, '°')] },
  { id: 'heart', name: 'Heart Reveal', category: 'Shape', kind: 23, params: [] },
  { id: 'star', name: 'Star Reveal', category: 'Shape', kind: 24, params: [] },
  { id: 'stretch', name: 'Stretch', category: 'Slide', kind: 25, params: [dir(0)] },
  { id: 'shake', name: 'Shake', category: 'Effect', kind: 26, params: [p('intensity', 'Intensity', 0, 1, 0.6)] },
  { id: 'cube', name: 'Cube Rotate', category: 'Slide', kind: 27, params: [dir(0)] },
  { id: 'burn', name: 'Luma Burn', category: 'Effect', kind: 28, params: [p('softness', 'Softness', 0.01, 0.5, 0.1)] },
  { id: 'split', name: 'Split Open', category: 'Wipe', kind: 29, params: [{ ...p('vertical', 'Orientation', 0, 1, 0, 1), options: [{ value: 0, label: 'Horizontal' }, { value: 1, label: 'Vertical' }] }] }
]

export const TRANSITION_MAP: Record<string, TransitionDef> = Object.fromEntries(TRANSITIONS.map((t) => [t.id, t]))
export const TRANSITION_CATEGORIES: TransitionCategory[] = ['Basic', 'Slide', 'Wipe', 'Zoom', 'Shape', 'Effect', 'Light']
