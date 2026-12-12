/** Shared inspector controls bound to clip properties (with undo and keyframes). */
import type { Clip, Project } from '@shared/types'
import { bindParam } from '../../lib/param-binding'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { SliderRow } from '../ui/kit'

/** Edit one clip (one undo step; merged into the active gesture if any). */
export function setClip<T extends Clip = Clip>(clipId: string, label: string, recipe: (c: T, d: Project) => void) {
  useProject.getState().edit(label, (d) => {
    const c = d.clips[clipId] as T | undefined
    if (c) recipe(c, d)
  })
}

/** Gesture helpers: a slider drag becomes a single undo step. */
export const gesture = {
  begin: (label: string) => useProject.getState().begin(label),
  end: () => useProject.getState().commit()
}

/** Slider bound to an animatable parameter path (keyframe-aware). */
export function PSlider({
  clip,
  path,
  label,
  min,
  max,
  step = 1,
  unit,
  def,
  factor = 1,
  testId
}: {
  clip: Clip
  path: string
  label: string
  min: number
  max: number
  step?: number
  unit?: string
  def?: number
  /** Display factor: shown value = stored value × factor (e.g. 100 for %). */
  factor?: number
  testId?: string
}) {
  const time = useUI((s) => s.time)
  const b = bindParam(clip, path, time, label)
  const shown = Math.round(b.value * factor * 1000) / 1000
  return (
    <SliderRow
      label={label}
      value={shown}
      min={min}
      max={max}
      step={step}
      unit={unit}
      def={def}
      kf={b.kf}
      onBegin={b.begin}
      onEnd={b.end}
      onChange={(v) => b.set(v / factor)}
      testId={testId}
    />
  )
}

/** Slider for a static (non-animatable) clip property. */
export function SSlider({
  clipId,
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  def,
  factor = 1,
  apply,
  testId,
  disabled
}: {
  clipId: string
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  def?: number
  factor?: number
  apply: (c: any, v: number, d: Project) => void
  testId?: string
  disabled?: boolean
}) {
  return (
    <SliderRow
      label={label}
      value={Math.round(value * factor * 1000) / 1000}
      min={min}
      max={max}
      step={step}
      unit={unit}
      def={def}
      disabled={disabled}
      onBegin={() => gesture.begin(label)}
      onEnd={gesture.end}
      onChange={(v) => setClip(clipId, label, (c, d) => apply(c, v / factor, d))}
      testId={testId}
    />
  )
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 py-1">
      <div className="w-[84px] shrink-0 text-[11px] text-dim">{label}</div>
      <div className="flex-1 min-w-0 flex items-center gap-1.5 flex-wrap">{children}</div>
    </div>
  )
}

export function Chip({ active, onClick, children, title, testId }: { active?: boolean; onClick: () => void; children: React.ReactNode; title?: string; testId?: string }) {
  return (
    <button
      title={title}
      onClick={onClick}
      data-testid={testId}
      className={`h-6 px-2 rounded text-[11px] border ${active ? 'bg-accent/20 border-accent text-text' : 'border-line text-dim hover:text-text hover:border-line2'}`}
    >
      {children}
    </button>
  )
}
