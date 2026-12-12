import { HSL_BAND_HUES, HSL_BANDS, defaultColor, defaultCurve } from '@shared/project/defaults'
import type { AdjustmentClip, ColorAdjust, ColorWheel, CurvePoint, MediaClip, StickerClip, TextClip } from '@shared/types'
import { RotateCcw, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { curveFn } from '../../engine/color'
import { usePresets } from '../../store/presets'
import { useUI } from '../../store/ui'
import { Button, Section } from '../ui/kit'
import { askText } from '../ui/Prompt'
import { Chip, gesture, PSlider, setClip, SSlider } from './common'

type Colored = MediaClip | TextClip | StickerClip | AdjustmentClip

const BASIC: [keyof ColorAdjust, string, number, number][] = [
  ['exposure', 'Exposure', -100, 100],
  ['brightness', 'Brightness', -100, 100],
  ['contrast', 'Contrast', -100, 100],
  ['saturation', 'Saturation', -100, 100],
  ['vibrance', 'Vibrance', -100, 100],
  ['temperature', 'Temperature', -100, 100],
  ['tint', 'Tint', -100, 100]
]
const TONE: [keyof ColorAdjust, string, number, number][] = [
  ['highlights', 'Highlights', -100, 100],
  ['shadows', 'Shadows', -100, 100],
  ['whites', 'Whites', -100, 100],
  ['blacks', 'Blacks', -100, 100]
]
const DETAIL: [keyof ColorAdjust, string, number, number][] = [
  ['sharpness', 'Sharpness', 0, 100],
  ['vignette', 'Vignette', -100, 100],
  ['grain', 'Grain', 0, 100],
  ['fade', 'Fade', 0, 100]
]

// ------------------------------------------------------------------ curves

type Channel = 'master' | 'r' | 'g' | 'b'
const CH_COLOR: Record<Channel, string> = { master: '#e8e8ee', r: '#ff5a5a', g: '#4ade80', b: '#5b9dff' }

function CurvesEditor({ clip }: { clip: Colored }) {
  const [ch, setCh] = useState<Channel>('master')
  const ref = useRef<HTMLCanvasElement>(null)
  const pts = clip.color.curves[ch]
  const [drag, setDrag] = useState<number | null>(null)
  const S = 220
  useEffect(() => {
    const c = ref.current!
    c.width = S * 2
    c.height = S * 2
    const g = c.getContext('2d')!
    g.scale(2, 2)
    g.fillStyle = '#16181f'
    g.fillRect(0, 0, S, S)
    g.strokeStyle = '#2b2e3b'
    for (let i = 1; i < 4; i++) {
      g.beginPath()
      g.moveTo((i * S) / 4, 0)
      g.lineTo((i * S) / 4, S)
      g.moveTo(0, (i * S) / 4)
      g.lineTo(S, (i * S) / 4)
      g.stroke()
    }
    g.strokeStyle = '#3a3e4d'
    g.beginPath()
    g.moveTo(0, S)
    g.lineTo(S, 0)
    g.stroke()
    // other channels faintly
    for (const k of ['master', 'r', 'g', 'b'] as Channel[]) {
      if (k === ch) continue
      const f = curveFn(clip.color.curves[k])
      g.strokeStyle = CH_COLOR[k] + '40'
      g.beginPath()
      for (let x = 0; x <= S; x++) g[x ? 'lineTo' : 'moveTo'](x, S - f(x / S) * S)
      g.stroke()
    }
    const f = curveFn(pts)
    g.strokeStyle = CH_COLOR[ch]
    g.lineWidth = 2
    g.beginPath()
    for (let x = 0; x <= S; x++) g[x ? 'lineTo' : 'moveTo'](x, S - Math.max(0, Math.min(1, f(x / S))) * S)
    g.stroke()
    g.lineWidth = 1
    for (const p of pts) {
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(p.x * S, S - p.y * S, 4, 0, Math.PI * 2)
      g.fill()
    }
  }, [pts, ch, clip.color.curves])

  const pos = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)) }
  }
  const hit = (p: { x: number; y: number }) => pts.findIndex((q) => Math.abs(q.x - p.x) < 0.04 && Math.abs(q.y - p.y) < 0.04)
  const write = (next: CurvePoint[]) => setClip(clip.id, 'Curves', (c: Colored) => void (c.color.curves[ch] = next))

  return (
    <div>
      <div className="flex gap-1 pb-1.5 items-center">
        {(['master', 'r', 'g', 'b'] as Channel[]).map((k) => (
          <Chip key={k} active={ch === k} onClick={() => setCh(k)}>
            <span style={{ color: CH_COLOR[k] }}>{k === 'master' ? 'RGB' : k.toUpperCase()}</span>
          </Chip>
        ))}
        <button className="ml-auto text-faint hover:text-text" title="Reset this curve" onClick={() => write(defaultCurve())}>
          <RotateCcw size={12} />
        </button>
      </div>
      <canvas
        ref={ref}
        style={{ width: S, height: S }}
        className="rounded border border-line cursor-crosshair block mx-auto"
        data-testid="curves"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          const p = pos(e)
          let i = hit(p)
          gesture.begin('Curves')
          if (i < 0) {
            const next = [...pts, p].sort((a, b) => a.x - b.x)
            i = next.indexOf(p)
            write(next)
          }
          ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
          setDrag(i)
        }}
        onPointerMove={(e) => {
          if (drag === null) return
          const p = pos(e)
          const cur = clip.color.curves[ch]
          const next = cur.map((q) => ({ ...q }))
          const lo = drag === 0 ? 0 : next[drag - 1].x + 0.01
          const hi = drag === next.length - 1 ? 1 : next[drag + 1].x - 0.01
          next[drag] = { x: drag === 0 ? Math.min(p.x, hi) : drag === next.length - 1 ? Math.max(p.x, lo) : Math.max(lo, Math.min(hi, p.x)), y: p.y }
          write(next)
        }}
        onPointerUp={() => {
          if (drag !== null) gesture.end()
          setDrag(null)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          const i = hit(pos(e))
          if (i > 0 && i < pts.length - 1) write(pts.filter((_, j) => j !== i))
        }}
      />
      <div className="text-[10px] text-faint mt-1 text-center">Click to add a point, drag to shape, right-click to remove.</div>
    </div>
  )
}

// ------------------------------------------------------------------ wheels

function Wheel({ clip, k, label }: { clip: Colored; k: 'lift' | 'gamma' | 'gain'; label: string }) {
  const w = clip.color.wheels[k]
  const ref = useRef<HTMLDivElement>(null)
  const R = 46
  const ang = (w.hue * Math.PI) / 180
  const dot = { x: R + Math.cos(ang) * w.amount * R, y: R - Math.sin(ang) * w.amount * R }
  const write = (v: Partial<ColorWheel>) => setClip(clip.id, `${label} wheel`, (c: Colored) => void Object.assign(c.color.wheels[k], v))
  const fromEvent = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    const dx = (e.clientX - r.left - R) / R
    const dy = -(e.clientY - r.top - R) / R
    const amount = Math.min(1, Math.hypot(dx, dy))
    const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360
    write({ amount: Math.round(amount * 100) / 100, hue: Math.round(hue) })
  }
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="text-[10.5px] text-dim">{label}</div>
      <div
        ref={ref}
        className="relative rounded-full cursor-crosshair border border-line"
        style={{ width: R * 2, height: R * 2, background: 'radial-gradient(circle, #808080 0%, transparent 70%), conic-gradient(from 90deg, #f00, #f0f, #00f, #0ff, #0f0, #ff0, #f00)' }}
        onPointerDown={(e) => {
          ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
          gesture.begin(`${label} wheel`)
          fromEvent(e)
        }}
        onPointerMove={(e) => e.buttons && fromEvent(e)}
        onPointerUp={gesture.end}
        onDoubleClick={() => write({ amount: 0, hue: 0 })}
        title="Drag to push colour · double-click to reset"
      >
        <div className="absolute w-2.5 h-2.5 rounded-full border-2 border-white shadow" style={{ left: dot.x - 5, top: dot.y - 5 }} />
      </div>
      <input
        type="range"
        className="slider w-24"
        min={-100}
        max={100}
        value={Math.round(w.luma * 100)}
        style={{ ['--fill' as any]: `${(w.luma + 1) * 50}%` }}
        onPointerDown={() => gesture.begin(`${label} luma`)}
        onPointerUp={gesture.end}
        onChange={(e) => write({ luma: Number(e.target.value) / 100 })}
        title="Luminance"
      />
    </div>
  )
}

// ------------------------------------------------------------------ tab

export function ColorTab({ clip }: { clip: Colored }) {
  const [band, setBand] = useState(0)
  const saveFilter = usePresets((s) => s.saveFilter)
  const slider = ([key, label, min, max]: [keyof ColorAdjust, string, number, number]) => (
    <PSlider key={key} clip={clip} path={`color.${key}`} label={label} min={min} max={max} step={1} def={0} testId={`color-${key}`} />
  )
  const hsl = clip.color.hsl[band]
  const save = async () => {
    const name = await askText('Save colour preset', 'My look')
    if (!name) return
    await saveFilter(name, clip.color)
    useUI.getState().toast(`Saved preset "${name}" — find it under Filters → My presets.`, 'success')
  }
  return (
    <>
      <div className="flex gap-1.5 px-3 pt-2">
        <Button size="sm" onClick={() => void save()} data-testid="save-preset">
          <Save size={12} /> Save as preset
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            setClip(clip.id, 'Reset colour', (c: Colored) => {
              c.color = defaultColor()
              for (const k of Object.keys(c.keyframes)) if (k.startsWith('color.')) delete c.keyframes[k]
            })
          }
        >
          <RotateCcw size={12} /> Reset
        </Button>
      </div>
      <Section title="Basic" testId="sec-color">
        {BASIC.map(slider)}
      </Section>
      <Section title="Tone">{TONE.map(slider)}</Section>
      <Section title="Detail & effects">{DETAIL.map(slider)}</Section>
      <Section title="HSL" defaultOpen={false}>
        <div className="flex gap-1 pb-1.5">
          {HSL_BANDS.map((b, i) => (
            <button
              key={b}
              title={b}
              onClick={() => setBand(i)}
              className={`w-6 h-6 rounded-full border-2 ${band === i ? 'border-white' : 'border-transparent'}`}
              style={{ background: `hsl(${HSL_BAND_HUES[i]}, 85%, 55%)` }}
            />
          ))}
        </div>
        <SSlider clipId={clip.id} label="Hue" value={hsl.hue} min={-180} max={180} unit="°" def={0} apply={(c, v) => (c.color.hsl[band].hue = v)} />
        <SSlider clipId={clip.id} label="Saturation" value={hsl.sat} min={-100} max={100} def={0} apply={(c, v) => (c.color.hsl[band].sat = v)} />
        <SSlider clipId={clip.id} label="Luminance" value={hsl.lum} min={-100} max={100} def={0} apply={(c, v) => (c.color.hsl[band].lum = v)} />
      </Section>
      <Section title="Curves" defaultOpen={false}>
        <CurvesEditor clip={clip} />
      </Section>
      <Section title="Color wheels" defaultOpen={false}>
        <div className="flex justify-between">
          <Wheel clip={clip} k="lift" label="Shadows" />
          <Wheel clip={clip} k="gamma" label="Midtones" />
          <Wheel clip={clip} k="gain" label="Highlights" />
        </div>
      </Section>
    </>
  )
}
