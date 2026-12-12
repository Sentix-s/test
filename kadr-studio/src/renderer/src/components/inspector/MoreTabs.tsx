import { ANIM_PRESETS } from '@shared/animation'
import { EFFECT_MAP } from '@shared/effects/registry'
import { cubicBezier, param, setStaticParam } from '@shared/keyframes'
import { FONT_FAMILIES } from '@shared/text/presets'
import * as ops from '@shared/timeline/ops'
import { TRANSITION_MAP, TRANSITIONS } from '@shared/transitions/registry'
import type { Clip, Easing, Keyframe, TextClip, TextStyle, Transition } from '@shared/types'
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Bold, Eye, EyeOff, Italic, Plus, Save, Trash2, Underline } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useProject } from '../../store/project'
import { usePresets } from '../../store/presets'
import { useUI } from '../../store/ui'
import { Button, ColorInput, Empty, NumberField, Section, Select, SliderRow, Toggle, cx, fmtTime } from '../ui/kit'
import { askText } from '../ui/Prompt'
import { Chip, gesture, PSlider, Row, setClip, SSlider } from './common'

// ------------------------------------------------------------------ animation

function PresetGrid({ clip, kind }: { clip: Clip; kind: 'in' | 'out' | 'loop' }) {
  const cur = clip.animation[kind]
  const list = ANIM_PRESETS.filter((p) => p.kinds.includes(kind) && (!p.textOnly || clip.type === 'text'))
  const set = (id: string | null) =>
    setClip(clip.id, `Animation ${kind}`, (c) => {
      if (!id) c.animation[kind] = null
      else if (kind === 'loop') c.animation.loop = { id, period: (c.animation.loop as any)?.period ?? 1.2 }
      else c.animation[kind] = { id, duration: (c.animation[kind] as any)?.duration ?? Math.min(0.6, c.duration / 2) }
    })
  return (
    <>
      <div className="flex flex-wrap gap-1 pb-1">
        <Chip active={!cur} onClick={() => set(null)}>
          None
        </Chip>
        {list.map((p) => (
          <Chip key={p.id} active={cur?.id === p.id} onClick={() => set(p.id)} testId={`anim-${kind}-${p.id}`}>
            {p.name}
          </Chip>
        ))}
      </div>
      {cur && kind !== 'loop' && (
        <SSlider clipId={clip.id} label="Duration" value={(cur as any).duration} min={0.1} max={Math.max(0.2, Math.min(5, clip.duration))} step={0.05} unit="s" def={0.6} apply={(c, v) => ((c.animation as any)[kind].duration = v)} />
      )}
      {cur && kind === 'loop' && <SSlider clipId={clip.id} label="Period" value={(cur as any).period} min={0.2} max={10} step={0.05} unit="s" def={1.2} apply={(c, v) => ((c.animation as any).loop.period = v)} />}
    </>
  )
}

const EASINGS: { value: string; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'easeIn', label: 'Ease in' },
  { value: 'easeOut', label: 'Ease out' },
  { value: 'easeInOut', label: 'Ease in-out' },
  { value: 'hold', label: 'Hold' },
  { value: 'bezier', label: 'Custom bezier' }
]

function BezierEditor({ value, onChange }: { value: [number, number, number, number]; onChange: (v: [number, number, number, number], final: boolean) => void }) {
  const S = 150
  const pad = 30
  const ref = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<0 | 1 | null>(null)
  const toPx = (x: number, y: number) => [pad + x * S, pad + (1 - y) * S]
  const [x1, y1, x2, y2] = value
  const p1 = toPx(x1, y1)
  const p2 = toPx(x2, y2)
  const path = useMemo(() => {
    let d = ''
    for (let i = 0; i <= 40; i++) {
      const x = i / 40
      const [px, py] = toPx(x, cubicBezier(x1, y1, x2, y2, x))
      d += `${i ? 'L' : 'M'}${px},${py}`
    }
    return d
  }, [x1, y1, x2, y2])
  const move = (e: React.PointerEvent, final: boolean) => {
    if (drag === null) return
    const r = ref.current!.getBoundingClientRect()
    const x = Math.max(0, Math.min(1, (e.clientX - r.left - pad) / S))
    const y = Math.max(-0.5, Math.min(1.5, 1 - (e.clientY - r.top - pad) / S))
    const v: [number, number, number, number] = drag === 0 ? [x, y, x2, y2] : [x1, y1, x, y]
    onChange(v.map((n) => Math.round(n * 100) / 100) as any, final)
  }
  return (
    <svg
      ref={ref}
      width={S + pad * 2}
      height={S + pad * 2}
      className="mx-auto block bg-panel3 rounded border border-line touch-none"
      onPointerMove={(e) => move(e, false)}
      onPointerUp={(e) => {
        move(e, true)
        setDrag(null)
      }}
    >
      <rect x={pad} y={pad} width={S} height={S} fill="none" stroke="#2b2e3b" />
      <line x1={pad} y1={pad + S} x2={p1[0]} y2={p1[1]} stroke="#5b6070" />
      <line x1={pad + S} y1={pad} x2={p2[0]} y2={p2[1]} stroke="#5b6070" />
      <path d={path} stroke="#6d5efc" strokeWidth={2} fill="none" />
      {[p1, p2].map((p, i) => (
        <circle
          key={i}
          cx={p[0]}
          cy={p[1]}
          r={6}
          fill={i ? '#22d3ee' : '#fff'}
          className="cursor-grab"
          onPointerDown={(e) => {
            ;(e.target as Element).setPointerCapture(e.pointerId)
            setDrag(i as 0 | 1)
          }}
        />
      ))}
    </svg>
  )
}

const PATH_LABEL = (p: string) => {
  if (p.startsWith('effects.')) {
    return `Effect: ${p.split('.')[2]}`
  }
  return p.replace('transform.', '').replace('color.', 'Color ').replace('audio.', 'Audio ').replace('mask.', 'Mask ')
}

function KeyframeList({ clip }: { clip: Clip }) {
  const time = useUI((s) => s.time)
  const local = time - clip.start
  const paths = Object.keys(clip.keyframes).filter((k) => clip.keyframes[k]?.length)
  const [sel, setSel] = useState<{ path: string; id: string } | null>(null)
  const kf = sel ? clip.keyframes[sel.path]?.find((k) => k.id === sel.id) : undefined
  useEffect(() => {
    if (sel && !kf) setSel(null)
  }, [sel, kf])
  const setEase = (e: Easing, final = true) => {
    if (!sel) return
    if (!final) gesture.begin('Keyframe easing')
    setClip(clip.id, 'Keyframe easing', (c) => {
      const k = c.keyframes[sel.path]?.find((x) => x.id === sel.id)
      if (k) k.ease = e
    })
    if (final) gesture.end()
  }
  if (!paths.length) return <Empty>No keyframes yet. Click the ◇ next to any parameter to animate it.</Empty>
  const easeValue = !kf ? 'linear' : typeof kf.ease === 'object' ? 'bezier' : kf.ease
  return (
    <div className="space-y-2">
      {paths.map((p) => (
        <div key={p}>
          <div className="flex items-center text-[11px] text-dim mb-1">
            <span className="flex-1 truncate">{PATH_LABEL(p)}</span>
            <button
              className="text-faint hover:text-err"
              title="Remove all keyframes of this parameter"
              onClick={() =>
                setClip(clip.id, 'Clear keyframes', (c) => {
                  // keep the value at the playhead as the parameter's static value
                  const v = param(c, p, Math.max(0, Math.min(c.duration, local)))
                  delete c.keyframes[p]
                  setStaticParam(c, p, v)
                })
              }
            >
              <Trash2 size={11} />
            </button>
          </div>
          <div className="relative h-5 rounded bg-panel3 border border-line">
            <div className="absolute top-0 bottom-0 w-px bg-err" style={{ left: `${(Math.max(0, Math.min(clip.duration, local)) / clip.duration) * 100}%` }} />
            {clip.keyframes[p].map((k: Keyframe) => (
              <button
                key={k.id}
                title={`${fmtTime(k.t)} = ${Math.round(k.v * 100) / 100}`}
                className={cx('absolute top-1/2 w-2.5 h-2.5 -ml-[5px] -mt-[5px] rotate-45 border', sel?.id === k.id ? 'bg-cyan border-white' : 'bg-cyan/60 border-cyan')}
                style={{ left: `${(k.t / clip.duration) * 100}%` }}
                onClick={() => {
                  setSel({ path: p, id: k.id })
                  useUI.getState().setTime(clip.start + k.t)
                }}
              />
            ))}
          </div>
        </div>
      ))}
      {kf && sel && (
        <div className="rounded border border-line p-2 space-y-1.5" data-testid="kf-editor">
          <div className="text-[11px] text-dim">
            Keyframe at {fmtTime(kf.t)} · {PATH_LABEL(sel.path)}
          </div>
          <Row label="Value">
            <NumberField
              value={Math.round(kf.v * 1000) / 1000}
              step={0.01}
              width={80}
              onChange={(v) =>
                setClip(clip.id, 'Keyframe value', (c) => {
                  const k = c.keyframes[sel.path]?.find((x) => x.id === sel.id)
                  if (k) k.v = v
                })
              }
            />
          </Row>
          <Row label="Easing out">
            <Select value={easeValue} onChange={(v) => setEase(v === 'bezier' ? { bezier: [0.42, 0, 0.2, 1] } : (v as Easing))} options={EASINGS} testId="kf-ease" />
          </Row>
          {typeof kf.ease === 'object' && <BezierEditor value={kf.ease.bezier} onChange={(v, final) => setEase({ bezier: v }, final)} />}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setClip(clip.id, 'Delete keyframe', (c) => void (c.keyframes[sel.path] = c.keyframes[sel.path].filter((x) => x.id !== sel.id)))}
          >
            <Trash2 size={11} /> Delete keyframe
          </Button>
        </div>
      )}
    </div>
  )
}

export function AnimationTab({ clip }: { clip: Clip }) {
  return (
    <>
      {clip.type !== 'adjustment' && (
        <>
          <Section title="In" testId="sec-anim-in">
            <PresetGrid clip={clip} kind="in" />
          </Section>
          <Section title="Out">
            <PresetGrid clip={clip} kind="out" />
          </Section>
          <Section title="Loop" defaultOpen={!!clip.animation.loop}>
            <PresetGrid clip={clip} kind="loop" />
          </Section>
        </>
      )}
      <Section title="Keyframes">
        <KeyframeList clip={clip} />
      </Section>
    </>
  )
}

// ------------------------------------------------------------------ effects

export function EffectsTab({ clip }: { clip: Clip & { effects: any[] } }) {
  const set = useUI((s) => s.set)
  return (
    <div className="p-2 space-y-2">
      {clip.effects.length === 0 && <Empty>No effects on this clip.</Empty>}
      {clip.effects.map((e, i) => {
        const def = EFFECT_MAP[e.type]
        if (!def) return null
        return (
          <div key={e.id} className="rounded-md border border-line bg-panel2" data-testid="effect-instance">
            <div className="flex items-center gap-1 h-8 px-2 border-b border-line">
              <button className="text-dim hover:text-text" title={e.enabled ? 'Disable' : 'Enable'} onClick={() => setClip(clip.id, 'Toggle effect', (c: any) => void (c.effects[i].enabled = !c.effects[i].enabled))}>
                {e.enabled ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
              <span className={cx('flex-1 text-[12px] font-medium truncate', !e.enabled && 'text-faint')}>{def.name}</span>
              <button className="text-faint hover:text-text disabled:opacity-30" disabled={i === 0} title="Move up (applied earlier)" onClick={() => setClip(clip.id, 'Reorder effects', (c: any) => c.effects.splice(i - 1, 0, c.effects.splice(i, 1)[0]))}>
                <ArrowUp size={12} />
              </button>
              <button className="text-faint hover:text-text disabled:opacity-30" disabled={i === clip.effects.length - 1} title="Move down" onClick={() => setClip(clip.id, 'Reorder effects', (c: any) => c.effects.splice(i + 1, 0, c.effects.splice(i, 1)[0]))}>
                <ArrowDown size={12} />
              </button>
              <button
                className="text-faint hover:text-err"
                title="Remove effect"
                onClick={() =>
                  setClip(clip.id, 'Remove effect', (c: any) => {
                    c.effects.splice(i, 1)
                    for (const k of Object.keys(c.keyframes)) if (k.startsWith(`effects.${e.id}.`)) delete c.keyframes[k]
                  })
                }
              >
                <Trash2 size={12} />
              </button>
            </div>
            <div className="px-2 py-1">
              {def.params.map((p) =>
                p.options ? (
                  <Row key={p.key} label={p.label}>
                    <Select value={e.params[p.key] ?? p.default} onChange={(v) => setClip(clip.id, p.label, (c: any) => void (c.effects[i].params[p.key] = v))} options={p.options} />
                  </Row>
                ) : (
                  <PSlider key={p.key} clip={clip} path={`effects.${e.id}.${p.key}`} label={p.label} min={p.min} max={p.max} step={p.step} unit={p.unit} def={p.default} />
                )
              )}
            </div>
          </div>
        )
      })}
      <Button size="sm" className="w-full" onClick={() => set({ leftTab: 'effects' })}>
        <Plus size={12} /> Add effect
      </Button>
    </div>
  )
}

// ------------------------------------------------------------------ text

export function TextTab({ clip }: { clip: TextClip }) {
  const st = clip.style
  const saveText = usePresets((s) => s.saveText)
  const setStyle = (label: string, fn: (s: TextStyle) => void) => setClip<TextClip>(clip.id, label, (c) => fn(c.style))
  const sl = (label: string, get: (s: TextStyle) => number, put: (s: TextStyle, v: number) => void, min: number, max: number, step = 1, unit?: string, def?: number, disabled?: boolean) => (
    <SSlider clipId={clip.id} label={label} value={get(st)} min={min} max={max} step={step} unit={unit} def={def} disabled={disabled} apply={(c, v) => put(c.style, v)} />
  )
  return (
    <>
      <Section title="Text" testId="sec-text">
        <textarea
          key={clip.id}
          defaultValue={clip.text}
          rows={3}
          className="w-full rounded bg-panel3 border border-line focus:border-accent outline-none p-2 text-[12px] resize-y"
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            const v = e.target.value
            setClip<TextClip>(clip.id, 'Edit text', (c) => {
              c.text = v
              if (c.words) {
                const ws = v.split(/\s+/).filter(Boolean)
                if (ws.length === c.words.length) c.words = c.words.map((w, i) => ({ ...w, text: ws[i] }))
                else c.words = null
              }
            })
          }}
          data-testid="text-input"
        />
      </Section>
      <Section title="Font">
        <Row label="Family">
          <Select value={st.fontFamily} onChange={(v) => setStyle('Font', (s) => void (s.fontFamily = v))} options={FONT_FAMILIES.map((f) => ({ value: f, label: f }))} testId="font-family" />
        </Row>
        <Row label="Style">
          <Chip active={st.fontWeight >= 700} onClick={() => setStyle('Bold', (s) => void (s.fontWeight = s.fontWeight >= 700 ? 400 : 700))}>
            <Bold size={12} />
          </Chip>
          <Chip active={st.italic} onClick={() => setStyle('Italic', (s) => void (s.italic = !s.italic))}>
            <Italic size={12} />
          </Chip>
          <Chip active={st.underline} onClick={() => setStyle('Underline', (s) => void (s.underline = !s.underline))}>
            <Underline size={12} />
          </Chip>
          <Chip active={st.uppercase} onClick={() => setStyle('Uppercase', (s) => void (s.uppercase = !s.uppercase))}>
            AA
          </Chip>
          <span className="w-2" />
          {(['left', 'center', 'right'] as const).map((a) => (
            <Chip key={a} active={st.align === a} onClick={() => setStyle('Align', (s) => void (s.align = a))}>
              {a === 'left' ? <AlignLeft size={12} /> : a === 'center' ? <AlignCenter size={12} /> : <AlignRight size={12} />}
            </Chip>
          ))}
        </Row>
        {sl('Weight', (s) => s.fontWeight, (s, v) => (s.fontWeight = Math.round(v / 100) * 100), 100, 900, 100, undefined, 700)}
        {sl('Size', (s) => s.fontSize, (s, v) => (s.fontSize = v), 8, 400, 1, 'px', 96)}
        <Row label="Color">
          <ColorInput value={st.color} onBegin={() => gesture.begin('Text colour')} onEnd={gesture.end} onChange={(v) => setStyle('Text colour', (s) => void (s.color = v))} />
        </Row>
        {sl('Letter spacing', (s) => s.letterSpacing, (s, v) => (s.letterSpacing = v), -20, 80, 0.5, 'px', 0)}
        {sl('Line height', (s) => s.lineHeight, (s, v) => (s.lineHeight = v), 0.6, 3, 0.05, '×', 1.15)}
        {sl('Box width', (s) => s.maxWidth * 100, (s, v) => (s.maxWidth = v / 100), 10, 100, 1, '%', 85)}
      </Section>
      <Section title="Stroke" defaultOpen={st.stroke.enabled}>
        <Toggle checked={st.stroke.enabled} onChange={(v) => setStyle('Stroke', (s) => void (s.stroke.enabled = v))} label="Enabled" />
        <Row label="Color">
          <ColorInput value={st.stroke.color} onBegin={() => gesture.begin('Stroke colour')} onEnd={gesture.end} onChange={(v) => setStyle('Stroke colour', (s) => void (s.stroke.color = v))} />
        </Row>
        {sl('Width', (s) => s.stroke.width, (s, v) => (s.stroke.width = v), 0, 40, 0.5, 'px', 6, !st.stroke.enabled)}
      </Section>
      <Section title="Shadow" defaultOpen={st.shadow.enabled}>
        <Toggle checked={st.shadow.enabled} onChange={(v) => setStyle('Shadow', (s) => void (s.shadow.enabled = v))} label="Enabled" />
        <Row label="Color">
          <ColorInput value={st.shadow.color} onBegin={() => gesture.begin('Shadow colour')} onEnd={gesture.end} onChange={(v) => setStyle('Shadow colour', (s) => void (s.shadow.color = v))} />
        </Row>
        {sl('Opacity', (s) => s.shadow.opacity * 100, (s, v) => (s.shadow.opacity = v / 100), 0, 100, 1, '%', 50, !st.shadow.enabled)}
        {sl('Blur', (s) => s.shadow.blur, (s, v) => (s.shadow.blur = v), 0, 80, 0.5, 'px', 12, !st.shadow.enabled)}
        {sl('Offset X', (s) => s.shadow.offsetX, (s, v) => (s.shadow.offsetX = v), -60, 60, 0.5, 'px', 0, !st.shadow.enabled)}
        {sl('Offset Y', (s) => s.shadow.offsetY, (s, v) => (s.shadow.offsetY = v), -60, 60, 0.5, 'px', 4, !st.shadow.enabled)}
      </Section>
      <Section title="Background" defaultOpen={st.background.enabled}>
        <Toggle checked={st.background.enabled} onChange={(v) => setStyle('Text background', (s) => void (s.background.enabled = v))} label="Enabled" testId="text-bg" />
        <Row label="Color">
          <ColorInput value={st.background.color} onBegin={() => gesture.begin('Background colour')} onEnd={gesture.end} onChange={(v) => setStyle('Background colour', (s) => void (s.background.color = v))} />
        </Row>
        {sl('Opacity', (s) => s.background.opacity * 100, (s, v) => (s.background.opacity = v / 100), 0, 100, 1, '%', 60, !st.background.enabled)}
        {sl('Padding', (s) => s.background.padding, (s, v) => (s.background.padding = v), 0, 80, 1, 'px', 18, !st.background.enabled)}
        {sl('Radius', (s) => s.background.radius, (s, v) => (s.background.radius = v), 0, 80, 1, 'px', 12, !st.background.enabled)}
      </Section>
      {clip.words && (
        <Section title="Caption words">
          <Row label="Word effect">
            <Select
              value={clip.wordAnimation ?? 'none'}
              onChange={(v) => setClip<TextClip>(clip.id, 'Word animation', (c) => void (c.wordAnimation = v))}
              options={[
                { value: 'none', label: 'None' },
                { value: 'highlight', label: 'Karaoke highlight' },
                { value: 'pop', label: 'Pop active word' },
                { value: 'reveal', label: 'Reveal word by word' }
              ]}
            />
          </Row>
          <Row label="Highlight">
            <ColorInput value={st.highlightColor} onBegin={() => gesture.begin('Highlight colour')} onEnd={gesture.end} onChange={(v) => setStyle('Highlight colour', (s) => void (s.highlightColor = v))} />
          </Row>
        </Section>
      )}
      <div className="px-3 py-2">
        <Button
          size="sm"
          onClick={async () => {
            const name = await askText('Save text style', 'My style')
            if (name) {
              await saveText(name, st)
              useUI.getState().toast(`Saved text style "${name}" (Text panel → My styles)`, 'success')
            }
          }}
        >
          <Save size={12} /> Save style as preset
        </Button>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ transition

export function TransitionInspector({ tr }: { tr: Transition }) {
  const def = TRANSITION_MAP[tr.type]
  const p = useProject((s) => s.project)
  const a = p.clips[tr.fromClipId]
  const b = p.clips[tr.toClipId]
  const maxDur = a && b ? ops.maxTransitionDuration(a, b) : 2
  const upd = (label: string, fn: (t: Transition) => void) =>
    useProject.getState().edit(label, (d) => {
      const t = d.transitions.find((x) => x.id === tr.id)
      if (t) fn(t)
    })
  return (
    <div data-testid="transition-inspector">
      <Section title="Transition">
        <Row label="Type">
          <Select
            value={tr.type}
            onChange={(v) =>
              upd('Transition type', (t) => {
                t.type = v
                t.params = Object.fromEntries(TRANSITION_MAP[v].params.map((x) => [x.key, x.default]))
              })
            }
            options={TRANSITIONS.map((t) => ({ value: t.id, label: `${t.category} · ${t.name}` }))}
          />
        </Row>
        <SliderRow
          label="Duration"
          value={Math.round(tr.duration * 100) / 100}
          min={0.1}
          max={Math.round(maxDur * 100) / 100}
          step={0.05}
          unit="s"
          def={0.8}
          onBegin={() => gesture.begin('Transition duration')}
          onEnd={gesture.end}
          onChange={(v) => upd('Transition duration', (t) => void (t.duration = Math.max(0.1, Math.min(maxDur, v))))}
          testId="tr-duration"
        />
        {def?.params.map((x) =>
          x.options ? (
            <Row key={x.key} label={x.label}>
              <Select value={tr.params[x.key] ?? x.default} onChange={(v) => upd(x.label, (t) => void (t.params[x.key] = v))} options={x.options} />
            </Row>
          ) : (
            <SliderRow
              key={x.key}
              label={x.label}
              value={tr.params[x.key] ?? x.default}
              min={x.min}
              max={x.max}
              step={x.step}
              unit={x.unit}
              def={x.default}
              onBegin={() => gesture.begin(x.label)}
              onEnd={gesture.end}
              onChange={(v) => upd(x.label, (t) => void (t.params[x.key] = v))}
            />
          )
        )}
        <Button
          size="sm"
          variant="danger"
          className="mt-2"
          onClick={() => {
            useProject.getState().edit('Remove transition', (d) => ops.removeTransition(d, tr.id))
            useUI.getState().set({ selectedTransition: null })
          }}
        >
          <Trash2 size={12} /> Remove transition
        </Button>
      </Section>
    </div>
  )
}
