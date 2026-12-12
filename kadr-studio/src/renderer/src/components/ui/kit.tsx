/** Small UI kit: buttons, sliders with numeric entry + keyframe toggle, selects, sections. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Diamond, ChevronLeft, RotateCcw } from 'lucide-react'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Button({
  children,
  onClick,
  variant = 'default',
  size = 'md',
  disabled,
  title,
  className,
  type = 'button',
  ...rest
}: {
  children: ReactNode
  onClick?: (e: React.MouseEvent) => void
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  disabled?: boolean
  title?: string
  className?: string
  type?: 'button' | 'submit'
  [k: `data-${string}`]: string | undefined
}) {
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap',
        size === 'sm' ? 'h-6 px-2 text-[11px]' : 'h-8 px-3 text-xs',
        variant === 'primary' && 'bg-accent text-white hover:bg-accent2',
        variant === 'default' && 'bg-panel3 text-text hover:bg-line2 border border-line',
        variant === 'ghost' && 'text-dim hover:text-text hover:bg-panel3',
        variant === 'danger' && 'bg-err/80 text-white hover:bg-err',
        className
      )}
    >
      {children}
    </button>
  )
}

export function IconButton({
  icon,
  onClick,
  title,
  active,
  disabled,
  className,
  size = 28,
  ...rest
}: {
  icon: ReactNode
  onClick?: (e: React.MouseEvent) => void
  title: string
  active?: boolean
  disabled?: boolean
  className?: string
  size?: number
  [k: `data-${string}`]: string | undefined
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      {...rest}
      style={{ width: size, height: size }}
      className={cx(
        'inline-flex items-center justify-center rounded-md transition-colors disabled:opacity-30 disabled:pointer-events-none',
        active ? 'bg-accent/25 text-accent2' : 'text-dim hover:text-text hover:bg-panel3',
        className
      )}
    >
      {icon}
    </button>
  )
}

/** Numeric field that can be dragged horizontally or typed into. */
export function NumberField({
  value,
  onChange,
  onBegin,
  onEnd,
  min = -Infinity,
  max = Infinity,
  step = 1,
  precision,
  unit,
  className,
  width = 56
}: {
  value: number
  onChange: (v: number) => void
  onBegin?: () => void
  onEnd?: () => void
  min?: number
  max?: number
  step?: number
  precision?: number
  unit?: string
  className?: string
  width?: number
}) {
  const [text, setText] = useState<string | null>(null)
  const prec = precision ?? (step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3)
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  const drag = useRef<{ x: number; v: number; moved: boolean } | null>(null)
  return (
    <div className={cx('flex items-center rounded bg-panel3 border border-line focus-within:border-accent', className)} style={{ width }}>
      <input
        className="w-full bg-transparent px-1.5 h-6 text-[11px] text-right outline-none cursor-ew-resize focus:cursor-text"
        value={text ?? (Number.isFinite(value) ? value.toFixed(prec) : '')}
        onPointerDown={(e) => {
          if (document.activeElement === e.currentTarget) return
          drag.current = { x: e.clientX, v: value, moved: false }
          ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x
          if (!d.moved && Math.abs(dx) < 3) return
          if (!d.moved) {
            d.moved = true
            onBegin?.()
          }
          e.preventDefault()
          const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1
          onChange(clamp(Number((d.v + dx * step * mult).toFixed(prec + 1))))
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = null
          if (d?.moved) {
            onEnd?.()
            ;(e.target as HTMLInputElement).blur()
          } else (e.target as HTMLInputElement).select()
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text !== null) {
            const v = Number(text.replace(',', '.'))
            if (Number.isFinite(v)) {
              onBegin?.()
              onChange(clamp(v))
              onEnd?.()
            }
          }
          setText(null)
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setText(null)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      {unit && <span className="pr-1 text-[10px] text-faint">{unit}</span>}
    </div>
  )
}

export interface KeyframeCtl {
  has: boolean // param has keyframes
  at: boolean // keyframe exists at playhead
  toggle: () => void
  prev?: () => void
  next?: () => void
}

export function KeyframeButton({ kf }: { kf: KeyframeCtl }) {
  return (
    <div className="flex items-center">
      {kf.has && kf.prev && (
        <button className="text-faint hover:text-text" title="Previous keyframe" onClick={kf.prev}>
          <ChevronLeft size={11} />
        </button>
      )}
      <button
        type="button"
        title={kf.at ? 'Remove keyframe' : 'Add keyframe at playhead'}
        onClick={kf.toggle}
        data-testid="kf-toggle"
        className={cx('w-5 h-5 flex items-center justify-center', kf.at ? 'text-cyan' : kf.has ? 'text-cyan/50' : 'text-faint hover:text-text')}
      >
        <Diamond size={11} fill={kf.at ? 'currentColor' : 'none'} />
      </button>
      {kf.has && kf.next && (
        <button className="text-faint hover:text-text" title="Next keyframe" onClick={kf.next}>
          <ChevronRight size={11} />
        </button>
      )}
    </div>
  )
}

export function SliderRow({
  label,
  value,
  onChange,
  onBegin,
  onEnd,
  min,
  max,
  step = 1,
  unit,
  def,
  kf,
  disabled,
  testId
}: {
  label: string
  value: number
  onChange: (v: number) => void
  onBegin?: () => void
  onEnd?: () => void
  min: number
  max: number
  step?: number
  unit?: string
  def?: number
  kf?: KeyframeCtl
  disabled?: boolean
  testId?: string
}) {
  const fill = ((value - min) / (max - min)) * 100
  return (
    <div className="flex items-center gap-2 py-1" data-testid={testId}>
      <div className="w-[84px] shrink-0 text-[11px] text-dim truncate flex items-center gap-1" title={label}>
        {label}
        {def !== undefined && value !== def && (
          <button
            className="text-faint hover:text-text"
            title="Reset"
            onClick={() => {
              onBegin?.()
              onChange(def)
              onEnd?.()
            }}
          >
            <RotateCcw size={9} />
          </button>
        )}
      </div>
      <input
        type="range"
        className="slider flex-1 min-w-0"
        style={{ ['--fill' as any]: `${Math.max(0, Math.min(100, fill))}%` }}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onPointerDown={() => onBegin?.()}
        onPointerUp={() => onEnd?.()}
        onKeyDown={(e) => e.stopPropagation()}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <NumberField value={value} onChange={onChange} onBegin={onBegin} onEnd={onEnd} min={min} max={max} step={step} unit={unit} />
      {kf ? <KeyframeButton kf={kf} /> : <div className="w-5" />}
    </div>
  )
}

export function Select<T extends string | number>({
  value,
  onChange,
  options,
  className,
  testId
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  className?: string
  testId?: string
}) {
  return (
    <select
      data-testid={testId}
      className={cx('h-7 rounded bg-panel3 border border-line px-1.5 text-[11px] outline-none focus:border-accent', className)}
      value={String(value)}
      onKeyDown={(e) => e.stopPropagation()}
      onChange={(e) => {
        const o = options.find((x) => String(x.value) === e.target.value)
        if (o) onChange(o.value)
      }}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)} className="bg-panel2">
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Toggle({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label?: string; testId?: string }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer py-1 text-[11px] text-dim" data-testid={testId}>
      <span
        role="switch"
        aria-checked={checked}
        onClick={(e) => {
          e.preventDefault()
          onChange(!checked)
        }}
        className={cx('relative w-7 h-4 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-line2')}
      >
        <span className={cx('absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all', checked ? 'left-3.5' : 'left-0.5')} />
      </span>
      {label}
    </label>
  )
}

export function Section({ title, children, defaultOpen = true, right, testId }: { title: string; children: ReactNode; defaultOpen?: boolean; right?: ReactNode; testId?: string }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-b border-line" data-testid={testId}>
      <div className="flex items-center px-3 h-8 cursor-pointer hover:bg-panel2" onClick={() => setOpen(!open)}>
        {open ? <ChevronDown size={12} className="text-faint" /> : <ChevronRight size={12} className="text-faint" />}
        <span className="ml-1.5 text-[11px] font-semibold uppercase tracking-wide text-dim flex-1">{title}</span>
        <div onClick={(e) => e.stopPropagation()}>{right}</div>
      </div>
      {open && <div className="px-3 pb-3">{children}</div>}
    </div>
  )
}

export function Tabs<T extends string>({ value, onChange, tabs, className }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; testId?: string }[]; className?: string }) {
  return (
    <div className={cx('flex gap-0.5 p-0.5 rounded-md bg-panel3', className)}>
      {tabs.map((t) => (
        <button
          key={t.value}
          data-testid={t.testId}
          onClick={() => onChange(t.value)}
          className={cx('flex-1 h-6 px-2 rounded text-[11px] font-medium transition-colors', value === t.value ? 'bg-line2 text-text' : 'text-dim hover:text-text')}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function ColorInput({ value, onChange, onBegin, onEnd }: { value: string; onChange: (v: string) => void; onBegin?: () => void; onEnd?: () => void }) {
  return (
    <label className="relative w-7 h-6 rounded border border-line overflow-hidden cursor-pointer shrink-0" style={{ background: value }}>
      <input
        type="color"
        className="absolute inset-0 opacity-0 cursor-pointer"
        value={value}
        onFocus={() => onBegin?.()}
        onBlur={() => onEnd?.()}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

export function Field({ label, children, stacked = false }: { label: string; children: ReactNode; stacked?: boolean }) {
  if (stacked)
    return (
      <div className="flex flex-col gap-1 py-1 min-w-0">
        <div className="text-[11px] text-dim truncate">{label}</div>
        <div className="flex items-center gap-2 min-w-0 [&>select]:w-full">{children}</div>
      </div>
    )
  return (
    <div className="flex items-center gap-2 py-1">
      <div className="w-[84px] shrink-0 text-[11px] text-dim">{label}</div>
      <div className="flex-1 flex items-center gap-2 min-w-0">{children}</div>
    </div>
  )
}

export function Modal({ title, children, onClose, width = 560, footer, testId }: { title: string; children: ReactNode; onClose: () => void; width?: number; footer?: ReactNode; testId?: string }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div data-testid={testId} className="bg-panel border border-line rounded-xl shadow-2xl flex flex-col max-h-[90vh]" style={{ width }} onKeyDown={(e) => e.stopPropagation()}>
        <div className="flex items-center h-11 px-4 border-b border-line">
          <div className="font-semibold text-[13px] flex-1">{title}</div>
          <button className="text-dim hover:text-text text-lg leading-none" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="overflow-y-auto flex-1">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 px-4 h-14 border-t border-line">{footer}</div>}
      </div>
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="text-center text-faint text-[11px] py-6 px-4 leading-relaxed">{children}</div>
}

export function fmtTime(t: number, fps = 30, frames = true): string {
  const neg = t < 0
  t = Math.abs(t)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = Math.floor(t % 60)
  const f = Math.floor((t - Math.floor(t)) * fps + 1e-6)
  const pad = (n: number, l = 2) => String(n).padStart(l, '0')
  const base = `${h ? `${h}:` : ''}${pad(m)}:${pad(s)}`
  return `${neg ? '-' : ''}${frames ? `${base}:${pad(f)}` : base}`
}
