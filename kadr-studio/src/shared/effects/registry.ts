import { p, type ParamDef } from '../params'

export type EffectCategory = 'Blur' | 'Retro' | 'Glitch' | 'Light' | 'Distort' | 'Stylize' | 'Motion' | 'Lens'

export interface EffectDef {
  id: string
  name: string
  category: EffectCategory
  params: ParamDef[]
  /** Uses time (animated noise etc.). */
  animated?: boolean
  /** Number of render passes / cost hint for resource-saving mode. */
  cost: 1 | 2 | 3
  description: string
}

export const EFFECTS: EffectDef[] = [
  // Blur
  { id: 'blur', name: 'Gaussian Blur', category: 'Blur', cost: 2, description: 'Soft separable gaussian blur.', params: [p('radius', 'Radius', 0, 60, 12, 0.5, 'px')] },
  { id: 'motionBlur', name: 'Motion Blur', category: 'Blur', cost: 2, description: 'Directional blur along an angle.', params: [p('strength', 'Strength', 0, 100, 40, 1), p('angle', 'Angle', 0, 360, 0, 1, '°')] },
  { id: 'zoomBlur', name: 'Zoom Blur', category: 'Blur', cost: 2, description: 'Radial blur from a centre point.', params: [p('strength', 'Strength', 0, 100, 35, 1), p('cx', 'Centre X', 0, 1, 0.5), p('cy', 'Centre Y', 0, 1, 0.5)] },
  { id: 'tiltShift', name: 'Tilt Shift', category: 'Blur', cost: 2, description: 'Miniature look: blur outside a sharp band.', params: [p('radius', 'Blur', 0, 40, 14, 0.5), p('position', 'Position', 0, 1, 0.5), p('width', 'Band width', 0.02, 0.8, 0.2)] },
  // Light
  { id: 'glow', name: 'Glow', category: 'Light', cost: 3, description: 'Bloom around bright areas.', params: [p('intensity', 'Intensity', 0, 3, 1), p('radius', 'Radius', 1, 60, 18, 0.5), p('threshold', 'Threshold', 0, 1, 0.6)] },
  { id: 'lightLeak', name: 'Light Leak', category: 'Light', animated: true, cost: 1, description: 'Warm drifting film light leaks.', params: [p('intensity', 'Intensity', 0, 1, 0.6), p('hue', 'Hue', 0, 360, 25, 1, '°'), p('speed', 'Speed', 0, 3, 0.6)] },
  { id: 'flare', name: 'Lens Flare', category: 'Light', cost: 1, description: 'Anamorphic flare with ghosts.', params: [p('intensity', 'Intensity', 0, 2, 0.8), p('x', 'Position X', 0, 1, 0.75), p('y', 'Position Y', 0, 1, 0.25), p('hue', 'Hue', 0, 360, 200, 1, '°')] },
  { id: 'lightRays', name: 'Light Rays', category: 'Light', cost: 2, description: 'Volumetric god rays from a point.', params: [p('intensity', 'Intensity', 0, 2, 0.7), p('x', 'Source X', 0, 1, 0.5), p('y', 'Source Y', 0, 1, 0.1), p('decay', 'Length', 0.5, 1, 0.92)] },
  { id: 'strobe', name: 'Strobe Flash', category: 'Light', animated: true, cost: 1, description: 'Rhythmic white flashes.', params: [p('frequency', 'Frequency', 0.5, 15, 4, 0.1, 'Hz'), p('intensity', 'Intensity', 0, 1, 0.6)] },
  { id: 'shadow', name: 'Drop Shadow', category: 'Light', cost: 2, description: 'Soft shadow behind the layer.', params: [p('offsetX', 'Offset X', -100, 100, 12, 1, 'px'), p('offsetY', 'Offset Y', -100, 100, 12, 1, 'px'), p('blur', 'Softness', 0, 40, 12, 0.5), p('opacity', 'Opacity', 0, 1, 0.6)] },
  // Retro
  { id: 'vhs', name: 'VHS', category: 'Retro', animated: true, cost: 1, description: 'Tape wobble, colour bleed, tracking noise.', params: [p('intensity', 'Intensity', 0, 1, 0.7), p('noise', 'Noise', 0, 1, 0.4), p('tracking', 'Tracking', 0, 1, 0.3), p('bleed', 'Colour bleed', 0, 1, 0.5)] },
  { id: 'filmGrain', name: 'Film Grain', category: 'Retro', animated: true, cost: 1, description: 'Organic luminance grain.', params: [p('amount', 'Amount', 0, 1, 0.35), p('size', 'Size', 0.5, 4, 1.4)] },
  { id: 'oldFilm', name: 'Old Film', category: 'Retro', animated: true, cost: 1, description: 'Sepia, scratches, dust and flicker.', params: [p('intensity', 'Intensity', 0, 1, 0.8), p('scratches', 'Scratches', 0, 1, 0.5), p('flicker', 'Flicker', 0, 1, 0.4)] },
  { id: 'crt', name: 'CRT Screen', category: 'Retro', animated: true, cost: 1, description: 'Scanlines, curvature and phosphor mask.', params: [p('intensity', 'Intensity', 0, 1, 0.7), p('curvature', 'Curvature', 0, 1, 0.3), p('lines', 'Line density', 100, 1200, 480, 10)] },
  { id: 'noise', name: 'Noise', category: 'Retro', animated: true, cost: 1, description: 'Digital colour or mono noise.', params: [p('amount', 'Amount', 0, 1, 0.25), p('colored', 'Coloured', 0, 1, 0, 1)] },
  // Glitch
  { id: 'glitch', name: 'Glitch', category: 'Glitch', animated: true, cost: 1, description: 'Block displacement and channel tearing.', params: [p('intensity', 'Intensity', 0, 1, 0.6), p('blocks', 'Block size', 4, 80, 24, 1), p('speed', 'Speed', 0, 20, 8, 0.5)] },
  { id: 'rgbSplit', name: 'RGB Split', category: 'Glitch', cost: 1, description: 'Offset colour channels.', params: [p('amount', 'Amount', 0, 60, 10, 0.5, 'px'), p('angle', 'Angle', 0, 360, 0, 1, '°')] },
  { id: 'chromatic', name: 'Chromatic Aberration', category: 'Lens', cost: 1, description: 'Radial colour fringing like a cheap lens.', params: [p('amount', 'Amount', 0, 1, 0.35)] },
  { id: 'datamosh', name: 'Digital Tear', category: 'Glitch', animated: true, cost: 1, description: 'Horizontal slice shifts.', params: [p('intensity', 'Intensity', 0, 1, 0.5), p('slices', 'Slices', 2, 60, 18, 1), p('speed', 'Speed', 0, 20, 6, 0.5)] },
  // Distort
  { id: 'lens', name: 'Lens Distortion', category: 'Lens', cost: 1, description: 'Barrel (+) or pincushion (−) distortion.', params: [p('amount', 'Amount', -1, 1, 0.35), p('zoom', 'Zoom', 0.5, 2, 1)] },
  { id: 'wave', name: 'Wave', category: 'Distort', animated: true, cost: 1, description: 'Sinusoidal ripple.', params: [p('amplitude', 'Amplitude', 0, 0.1, 0.02, 0.001), p('frequency', 'Frequency', 1, 60, 12, 0.5), p('speed', 'Speed', 0, 10, 2, 0.1)] },
  { id: 'swirl', name: 'Swirl', category: 'Distort', cost: 1, description: 'Twist around the centre.', params: [p('angle', 'Angle', -720, 720, 180, 1, '°'), p('radius', 'Radius', 0.05, 1, 0.5)] },
  { id: 'shake', name: 'Camera Shake', category: 'Motion', animated: true, cost: 1, description: 'Handheld jitter.', params: [p('intensity', 'Intensity', 0, 1, 0.4), p('speed', 'Speed', 0.5, 30, 10, 0.5)] },
  { id: 'zoomPulse', name: 'Zoom Pulse', category: 'Motion', animated: true, cost: 1, description: 'Rhythmic zoom punch.', params: [p('amount', 'Amount', 0, 0.5, 0.08), p('bpm', 'Tempo', 30, 240, 120, 1, 'BPM')] },
  { id: 'mirror', name: 'Mirror', category: 'Stylize', cost: 1, description: 'Mirror the image.', params: [{ ...p('mode', 'Mode', 0, 3, 0, 1), options: [{ value: 0, label: 'Left → Right' }, { value: 1, label: 'Top → Bottom' }, { value: 2, label: 'Quad' }, { value: 3, label: 'Right → Left' }] }] },
  { id: 'kaleidoscope', name: 'Kaleidoscope', category: 'Stylize', cost: 1, description: 'Radial mirrored segments.', params: [p('segments', 'Segments', 2, 16, 6, 1), p('rotation', 'Rotation', 0, 360, 0, 1, '°')] },
  // Stylize
  { id: 'pixelate', name: 'Pixelate', category: 'Stylize', cost: 1, description: 'Mosaic blocks.', params: [p('size', 'Block size', 1, 120, 16, 1, 'px')] },
  { id: 'posterize', name: 'Posterize', category: 'Stylize', cost: 1, description: 'Reduce tonal levels.', params: [p('levels', 'Levels', 2, 16, 5, 1)] },
  { id: 'halftone', name: 'Halftone', category: 'Stylize', cost: 1, description: 'Print dot pattern.', params: [p('size', 'Dot size', 2, 40, 8, 0.5), p('angle', 'Angle', 0, 90, 45, 1, '°')] },
  { id: 'edges', name: 'Neon Edges', category: 'Stylize', cost: 1, description: 'Glowing edge detection.', params: [p('intensity', 'Intensity', 0, 4, 1.5), p('mix', 'Original mix', 0, 1, 0.2)] },
  { id: 'sketch', name: 'Pencil Sketch', category: 'Stylize', cost: 1, description: 'Graphite drawing look.', params: [p('intensity', 'Intensity', 0, 1, 0.8)] },
  { id: 'duotone', name: 'Duotone', category: 'Stylize', cost: 1, description: 'Map tones to two colours.', params: [p('hueA', 'Shadow hue', 0, 360, 250, 1, '°'), p('hueB', 'Highlight hue', 0, 360, 40, 1, '°'), p('mix', 'Mix', 0, 1, 1)] },
  { id: 'invert', name: 'Invert', category: 'Stylize', cost: 1, description: 'Negative image.', params: [p('mix', 'Mix', 0, 1, 1)] },
  { id: 'letterbox', name: 'Cinema Bars', category: 'Stylize', cost: 1, description: 'Letterbox bars for a wide look.', params: [p('size', 'Bar size', 0, 0.3, 0.12, 0.005)] },
  { id: 'sharpen', name: 'Sharpen', category: 'Lens', cost: 1, description: 'Unsharp mask.', params: [p('amount', 'Amount', 0, 3, 1)] },
  { id: 'vignetteFx', name: 'Vignette', category: 'Lens', cost: 1, description: 'Darken (or lighten) the corners.', params: [p('amount', 'Amount', -1, 1, 0.5), p('size', 'Size', 0.2, 1.2, 0.75), p('softness', 'Softness', 0.05, 1, 0.45)] }
]

export const EFFECT_MAP: Record<string, EffectDef> = Object.fromEntries(EFFECTS.map((e) => [e.id, e]))

export const EFFECT_CATEGORIES: EffectCategory[] = ['Blur', 'Light', 'Retro', 'Glitch', 'Lens', 'Distort', 'Motion', 'Stylize']
