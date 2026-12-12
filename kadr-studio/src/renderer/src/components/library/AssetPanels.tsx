/** Library panels: audio & sound effects, text, stickers, effects, transitions, filters. */
import { EFFECT_CATEGORIES, EFFECTS, type EffectDef } from '@shared/effects/registry'
import { FILTER_CATEGORIES, FILTER_PRESETS, type FilterPreset } from '@shared/filters/presets'
import { defaultParams } from '@shared/params'
import { templateStyle, TEXT_TEMPLATES, type TextTemplate } from '@shared/text/presets'
import { TRANSITION_CATEGORIES, TRANSITIONS, type TransitionDef } from '@shared/transitions/registry'
import { Layers, Loader2, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { STICKERS, stickerDataUrl } from '../../engine/sources/stickers'
import * as A from '../../lib/actions'
import { renderSound, SOUNDS, type SoundDef } from '../../lib/sfx'
import { useThumb } from '../../lib/use-thumb'
import { edit, getProject, useProject } from '../../store/project'
import { usePresets } from '../../store/presets'
import { useUI } from '../../store/ui'
import { useContextMenu } from '../ui/ContextMenu'
import { Button, cx, Empty, fmtTime, SliderRow } from '../ui/kit'
import { MediaPanel } from './MediaPanel'

function CategoryBar<T extends string>({ value, onChange, cats }: { value: T | 'All'; onChange: (v: T | 'All') => void; cats: readonly T[] }) {
  return (
    <div className="flex flex-wrap gap-1 px-2 pb-2 shrink-0">
      {(['All', ...cats] as (T | 'All')[]).map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          className={cx('h-6 px-2 rounded text-[11px] border', value === c ? 'bg-accent/20 border-accent text-text' : 'border-line text-dim hover:text-text')}
        >
          {c}
        </button>
      ))}
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <div className="px-2 pb-2 text-[10.5px] text-faint leading-snug shrink-0">{children}</div>
}

// ------------------------------------------------------------------ Audio

const previewEl = new Audio()

export function AudioPanel() {
  const [cat, setCat] = useState<SoundDef['category'] | 'All'>('All')
  const [playing, setPlaying] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => {
    const end = () => setPlaying(null)
    previewEl.addEventListener('ended', end)
    return () => {
      previewEl.removeEventListener('ended', end)
      previewEl.pause()
    }
  }, [])
  const cats = [...new Set(SOUNDS.map((s) => s.category))] as SoundDef['category'][]

  const play = async (s: SoundDef) => {
    if (playing === s.id) {
      previewEl.pause()
      setPlaying(null)
      return
    }
    setBusy(s.id)
    try {
      const path = await renderSound(s)
      previewEl.src = `media://file/${encodeURIComponent(path)}`
      await previewEl.play()
      setPlaying(s.id)
    } finally {
      setBusy(null)
    }
  }
  const add = async (s: SoundDef) => {
    setBusy(s.id)
    try {
      const path = await renderSound(s)
      const [m] = await A.importFiles([path])
      if (m) {
        if (m.name !== s.name) edit('Rename sound', (d) => void (d.media.find((x) => x.id === m.id)!.name = s.name))
        A.addMediaToTimeline(m.id, useUI.getState().time)
      }
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="h-[42%] min-h-[150px] border-b border-line flex flex-col min-h-0">
        <div className="px-2 pt-2 text-[11px] font-semibold text-dim">Project audio</div>
        <div className="flex-1 min-h-0">
          <MediaPanel audioOnly />
        </div>
      </div>
      <div className="px-2 pt-2 pb-1 text-[11px] font-semibold text-dim">Sound library</div>
      <Hint>Original sounds synthesised by the app — free to use in any project.</Hint>
      <CategoryBar value={cat} onChange={setCat} cats={cats} />
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 space-y-1">
        {SOUNDS.filter((s) => cat === 'All' || s.category === cat).map((s) => (
          <div key={s.id} className="flex items-center gap-2 h-9 px-2 rounded bg-panel3 border border-line hover:border-line2" data-testid="sfx-row">
            <button className="w-6 h-6 rounded-full bg-panel flex items-center justify-center hover:text-accent" onClick={() => void play(s)} title="Preview">
              {busy === s.id ? <Loader2 size={12} className="animate-spin" /> : playing === s.id ? <Pause size={12} /> : <Play size={12} />}
            </button>
            <div className="flex-1 min-w-0">
              <div className="text-[11.5px] truncate">{s.name}</div>
              <div className="text-[10px] text-faint">
                {s.category} · {fmtTime(s.duration, 30, false)}
              </div>
            </div>
            <button className="w-6 h-6 rounded bg-accent/90 text-white flex items-center justify-center hover:bg-accent" onClick={() => void add(s)} title="Add at playhead" data-testid="sfx-add">
              <Plus size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Text

function TextPreview({ t }: { t: TextTemplate }) {
  const s = templateStyle(t)
  const base = Math.max(13, Math.min(22, s.fontSize / 4))
  // shrink wide titles (measured after the font loads) so the whole sample fits its card
  const ref = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  const fitRef = useRef(1)
  useLayoutEffect(() => {
    let alive = true
    const measure = () => {
      const el = ref.current
      const box = el?.parentElement
      if (!el || !box || !alive) return
      const avail = box.clientWidth - 10
      const w = el.scrollWidth / fitRef.current // natural width at fit = 1
      fitRef.current = w > avail ? Math.max(0.35, avail / w) : 1
      setFit(fitRef.current)
    }
    measure()
    void document.fonts.ready.then(measure)
    return () => {
      alive = false
    }
  }, [t.id])
  const size = base * fit
  return (
    <div
      ref={ref}
      className="whitespace-nowrap px-1"
      style={{
        fontFamily: `"${s.fontFamily}"`,
        fontWeight: s.fontWeight,
        fontStyle: s.italic ? 'italic' : undefined,
        fontSize: size,
        color: s.color,
        textTransform: s.uppercase ? 'uppercase' : undefined,
        letterSpacing: (s.letterSpacing / 4) * fit,
        WebkitTextStroke: s.stroke.enabled ? `${Math.min(2, s.stroke.width / 5)}px ${s.stroke.color}` : undefined,
        paintOrder: 'stroke fill',
        textShadow: s.shadow.enabled ? `0 ${s.shadow.offsetY / 4}px ${s.shadow.blur / 4}px ${s.shadow.color}` : undefined,
        background: s.background.enabled ? hexA(s.background.color, s.background.opacity) : undefined,
        borderRadius: s.background.radius / 4,
        padding: s.background.enabled ? '0 4px' : undefined
      }}
    >
      {t.text}
    </div>
  )
}

function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

export function TextPanel() {
  const cats = [...new Set(TEXT_TEMPLATES.map((t) => t.category))]
  const [cat, setCat] = useState<string>('All')
  const userTexts = usePresets((s) => s.texts)
  const removePreset = usePresets((s) => s.remove)
  const openMenu = useContextMenu((s) => s.open)
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-2 shrink-0">
        <Button variant="primary" className="w-full" onClick={() => A.addText()} data-testid="btn-add-text">
          <Plus size={14} /> Add text
        </Button>
      </div>
      <CategoryBar value={cat as any} onChange={setCat as any} cats={[...cats, ...(userTexts.length ? ['My styles'] : [])] as any} />
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
        <div className="grid grid-cols-2 gap-2">
          {(cat === 'All' || cat === 'My styles') &&
            userTexts.map((u) => (
              <button
                key={u.id}
                className="h-16 rounded-md bg-panel3 border border-line hover:border-accent flex flex-col items-center justify-center overflow-hidden"
                onClick={() => A.addText({ id: u.id, name: u.name, category: 'Basic', text: u.name, style: u.style })}
                onContextMenu={(e) => {
                  e.preventDefault()
                  openMenu(e.clientX, e.clientY, [{ label: 'Delete style', danger: true, onClick: () => void removePreset(u.id) }])
                }}
              >
                <TextPreview t={{ id: u.id, name: u.name, category: 'Basic', text: u.name, style: u.style }} />
                <span className="text-[9.5px] text-faint mt-1">My style</span>
              </button>
            ))}
          {TEXT_TEMPLATES.filter((t) => cat === 'All' || t.category === cat).map((t) => (
            <button
              key={t.id}
              className="h-16 rounded-md bg-gradient-to-br from-[#2a2d3a] to-[#1a1c24] border border-line hover:border-accent flex flex-col items-center justify-center overflow-hidden"
              onClick={() => A.addText(t)}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/x-kadr-text', t.id)}
              title={t.name}
              data-testid="text-template"
            >
              <TextPreview t={t} />
              <span className="text-[9.5px] text-faint mt-1">{t.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Stickers

export function StickersPanel() {
  const cats = [...new Set(STICKERS.map((s) => s.category))]
  const [cat, setCat] = useState<string>('All')
  return (
    <div className="flex flex-col h-full min-h-0">
      <Hint>Original vector stickers. Click to add at the playhead or drag onto the timeline.</Hint>
      <CategoryBar value={cat as any} onChange={setCat as any} cats={cats as any} />
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
        <div className="grid grid-cols-4 gap-2">
          {STICKERS.filter((s) => cat === 'All' || s.category === cat).map((s) => (
            <button
              key={s.id}
              title={s.name}
              className="aspect-square rounded-md bg-panel3 border border-line hover:border-accent p-1.5 checker"
              onClick={() => A.addSticker(s.id)}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/x-kadr-sticker', s.id)}
              data-testid="sticker"
            >
              <img src={stickerDataUrl(s.id)} className="w-full h-full object-contain" draggable={false} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Effects

function EffectCard({ e, hasSelection }: { e: EffectDef; hasSelection: boolean }) {
  const params = defaultParams(e.params)
  const thumb = useThumb(`fx:${e.id}`, { effect: { id: 'thumb', type: e.id, enabled: true, params } })
  return (
    <div className="group rounded-md overflow-hidden bg-panel3 border border-line hover:border-accent" title={e.description} data-testid="effect-card">
      <button
        className="block w-full"
        onClick={() => A.addEffect(e.id, params, !hasSelection)}
        draggable
        onDragStart={(ev) => ev.dataTransfer.setData('application/x-kadr-effect', e.id)}
      >
        <div className="aspect-video bg-black">{thumb ? <img src={thumb} className="w-full h-full object-cover" draggable={false} /> : <div className="w-full h-full animate-pulse bg-panel" />}</div>
      </button>
      <div className="flex items-center px-1.5 py-1">
        <span className="text-[10.5px] truncate flex-1">{e.name}</span>
        <button className="opacity-0 group-hover:opacity-100 text-faint hover:text-text" title="Add as effect layer (affects every track below)" onClick={() => A.addEffect(e.id, params, true)}>
          <Layers size={12} />
        </button>
      </div>
    </div>
  )
}

export function EffectsPanel() {
  const [cat, setCat] = useState<(typeof EFFECT_CATEGORIES)[number] | 'All'>('All')
  const hasSelection = useUI((s) => s.selection.some((id) => getProject().clips[id] && getProject().clips[id].type !== 'adjustment'))
  return (
    <div className="flex flex-col h-full min-h-0">
      <Hint>{hasSelection ? 'Click to apply to the selected clip(s).' : 'Select a clip to apply an effect to it, or click to add an effect layer at the playhead.'}</Hint>
      <CategoryBar value={cat} onChange={setCat} cats={EFFECT_CATEGORIES} />
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
        <div className="grid grid-cols-2 gap-2">
          {EFFECTS.filter((e) => cat === 'All' || e.category === cat).map((e) => (
            <EffectCard key={e.id} e={e} hasSelection={hasSelection} />
          ))}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Transitions

function TransitionGlyph({ t }: { t: TransitionDef }) {
  // A small animated CSS demo: two coloured frames swapping in the style of the category.
  const anim =
    t.category === 'Slide' ? 'kadr-tr-slide' : t.category === 'Wipe' ? 'kadr-tr-wipe' : t.category === 'Zoom' ? 'kadr-tr-zoom' : t.category === 'Shape' ? 'kadr-tr-shape' : t.category === 'Light' ? 'kadr-tr-light' : t.category === 'Effect' ? 'kadr-tr-glitch' : 'kadr-tr-fade'
  return (
    <div className="relative aspect-video overflow-hidden rounded-sm bg-gradient-to-br from-[#3b6fd8] to-[#2a3f80]">
      <div className={cx('absolute inset-0 bg-gradient-to-br from-[#e8734a] to-[#a83a6a]', anim)} />
    </div>
  )
}

export function TransitionsPanel() {
  const [cat, setCat] = useState<(typeof TRANSITION_CATEGORIES)[number] | 'All'>('All')
  return (
    <div className="flex flex-col h-full min-h-0">
      <Hint>Select a clip (or put the playhead near a cut) and click a transition. It is placed on the cut between two adjacent clips.</Hint>
      <CategoryBar value={cat} onChange={setCat} cats={TRANSITION_CATEGORIES} />
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
        <div className="grid grid-cols-3 gap-2">
          {TRANSITIONS.filter((t) => cat === 'All' || t.category === cat).map((t) => (
            <button key={t.id} className="rounded-md bg-panel3 border border-line hover:border-accent p-1" onClick={() => A.applyTransition(t.id, defaultParams(t.params))} title={t.name} data-testid="transition-card">
              <TransitionGlyph t={t} />
              <div className="text-[10px] mt-1 truncate">{t.name}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Filters

function FilterCard({ f, active, onApply }: { f: FilterPreset; active: boolean; onApply: (asLayer: boolean) => void }) {
  const thumb = useThumb(`flt:${f.id}`, { filter: f.id })
  const remove = usePresets((s) => s.remove)
  const openMenu = useContextMenu((s) => s.open)
  return (
    <button
      className={cx('group rounded-md overflow-hidden bg-panel3 border text-left', active ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-line2')}
      onClick={() => onApply(false)}
      onContextMenu={(e) => {
        e.preventDefault()
        openMenu(e.clientX, e.clientY, [
          { label: 'Apply to selection', onClick: () => onApply(false) },
          { label: 'Add as filter layer', onClick: () => onApply(true) },
          ...(f.user ? [{ label: 'Delete preset', danger: true, onClick: () => void remove(f.id) }] : [])
        ])
      }}
      draggable
      onDragStart={(e) => e.dataTransfer.setData('application/x-kadr-filter', f.id)}
      title={`${f.name} — right-click for more`}
      data-testid="filter-card"
    >
      <div className="aspect-video bg-black">{thumb ? <img src={thumb} className="w-full h-full object-cover" draggable={false} /> : <div className="w-full h-full animate-pulse bg-panel" />}</div>
      <div className="px-1.5 py-1 text-[10.5px] truncate flex items-center gap-1">
        <span className="flex-1 truncate">{f.name}</span>
        {f.user && (
          <Trash2
            size={11}
            className="text-faint hover:text-err opacity-0 group-hover:opacity-100"
            onClick={(e) => {
              e.stopPropagation()
              void remove(f.id)
            }}
          />
        )}
      </div>
    </button>
  )
}

export function FiltersPanel() {
  const userFilters = usePresets((s) => s.filters)
  const [cat, setCat] = useState<string>('All')
  const selection = useUI((s) => s.selection)
  const clips = useProject((s) => s.project.clips)
  const sel = selection.map((id) => clips[id]).filter((c) => c && 'filter' in c) as any[]
  const current = sel[0]?.filter as { presetId: string; intensity: number } | null | undefined
  const gesture = useRef(false)

  const cats = [...(userFilters.length ? ['My presets'] : []), ...FILTER_CATEGORIES]
  const list = [...userFilters.map((f) => ({ ...f, category: 'My presets' as any })), ...FILTER_PRESETS].filter((f) => cat === 'All' || f.category === cat)

  const setIntensity = (v: number) => {
    const upd = (d: any) => {
      for (const c of sel) if (d.clips[c.id]?.filter) d.clips[c.id].filter.intensity = v
    }
    if (gesture.current) useProject.getState().live(upd)
    else edit('Filter intensity', upd)
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {current ? (
        <div className="px-2 pt-2 pb-1 shrink-0 border-b border-line mb-2">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-dim">
              Filter: <span className="text-text">{[...userFilters, ...FILTER_PRESETS].find((f) => f.id === current.presetId)?.name ?? current.presetId}</span>
            </span>
            <button className="text-faint hover:text-err text-[11px]" onClick={() => edit('Remove filter', (d) => sel.forEach((c) => ((d.clips[c.id] as any).filter = null)))}>
              Remove
            </button>
          </div>
          <SliderRow
            label="Intensity"
            value={Math.round(current.intensity * 100)}
            min={0}
            max={100}
            unit="%"
            def={100}
            onBegin={() => {
              gesture.current = true
              useProject.getState().begin('Filter intensity')
            }}
            onEnd={() => {
              gesture.current = false
              useProject.getState().commit()
            }}
            onChange={(v) => setIntensity(v / 100)}
            testId="filter-intensity"
          />
        </div>
      ) : (
        <Hint>Select a clip to apply a filter, or click a filter with nothing selected to add a filter layer (affects everything below it).</Hint>
      )}
      <CategoryBar value={cat as any} onChange={setCat as any} cats={cats as any} />
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
        {list.length === 0 ? (
          <Empty>No presets yet. Save one from the Color tab of the inspector.</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {list.map((f) => (
              <FilterCard key={f.id} f={f} active={current?.presetId === f.id} onApply={(asLayer) => A.applyFilter(f.id, asLayer || sel.length === 0)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
