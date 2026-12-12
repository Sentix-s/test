import { mediaById, projectDuration } from '@shared/timeline/query'
import type { AdjustmentClip, Clip, MediaClip, StickerClip, TextClip } from '@shared/types'
import { useEffect } from 'react'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { Button, ColorInput, cx, Empty, fmtTime, Section } from '../ui/kit'
import { ColorTab } from './ColorTab'
import { gesture, Row } from './common'
import { AnimationTab, EffectsTab, TextTab, TransitionInspector } from './MoreTabs'
import { AudioTab, SpeedTab } from './SpeedAudioTabs'
import { VideoTab } from './VideoTab'

type TabId = 'text' | 'video' | 'audio' | 'speed' | 'color' | 'animation' | 'effects' | 'adjust'

function tabsFor(clip: Clip, hasVideo: boolean, hasAudio: boolean): { id: TabId; label: string }[] {
  switch (clip.type) {
    case 'media':
      return [
        ...(hasVideo ? [{ id: 'video' as TabId, label: 'Video' }] : []),
        ...(hasAudio ? [{ id: 'audio' as TabId, label: 'Audio' }] : []),
        { id: 'speed', label: 'Speed' },
        ...(hasVideo
          ? [
              { id: 'color' as TabId, label: 'Color' },
              { id: 'animation' as TabId, label: 'Animation' },
              { id: 'effects' as TabId, label: 'Effects' }
            ]
          : [])
      ]
    case 'text':
      return [
        { id: 'text', label: 'Text' },
        { id: 'video', label: 'Transform' },
        { id: 'animation', label: 'Animation' },
        { id: 'effects', label: 'Effects' },
        { id: 'color', label: 'Color' }
      ]
    case 'sticker':
      return [
        { id: 'video', label: 'Transform' },
        { id: 'animation', label: 'Animation' },
        { id: 'color', label: 'Color' },
        { id: 'effects', label: 'Effects' }
      ]
    case 'adjustment':
      return [
        { id: 'adjust', label: 'Filter' },
        { id: 'color', label: 'Color' },
        { id: 'effects', label: 'Effects' },
        { id: 'animation', label: 'Keyframes' }
      ]
  }
}

function AdjustTab({ clip }: { clip: AdjustmentClip }) {
  const set = useUI((s) => s.set)
  return (
    <Section title="Adjustment layer">
      <div className="text-[11px] text-dim leading-snug mb-2">This layer applies its filter, colour and effects to everything on the tracks below it while it is on the timeline. Trim it to set where the look applies.</div>
      {clip.filter ? (
        <div className="text-[11.5px]">
          Filter: <b>{clip.filter.presetId}</b> at {Math.round(clip.filter.intensity * 100)}%. Adjust intensity in the Filters panel.
        </div>
      ) : (
        <div className="text-[11.5px] text-faint">No filter.</div>
      )}
      <Button size="sm" className="mt-2" onClick={() => set({ leftTab: 'filters' })}>
        Choose filter
      </Button>
    </Section>
  )
}

function ProjectInfo() {
  const p = useProject((s) => s.project)
  const set = useUI((s) => s.set)
  const n = Object.keys(p.clips).length
  return (
    <>
      <Section title="Project">
        <Row label="Name">
          <span className="text-[12px] truncate">{p.name}</span>
        </Row>
        <Row label="Format">
          <span className="text-[12px] tabular-nums">
            {p.settings.width}×{p.settings.height} · {p.settings.fps} fps · {p.settings.aspect}
          </span>
        </Row>
        <Row label="Duration">
          <span className="text-[12px] tabular-nums">{fmtTime(projectDuration(p), p.settings.fps)}</span>
        </Row>
        <Row label="Content">
          <span className="text-[12px]">
            {n} clips · {p.media.length} media · {p.tracks.length} tracks
          </span>
        </Row>
        <Row label="Background">
          <ColorInput value={p.settings.background} onBegin={() => gesture.begin('Background colour')} onEnd={gesture.end} onChange={(v) => useProject.getState().edit('Background colour', (d) => void (d.settings.background = v))} />
        </Row>
        <Button size="sm" className="mt-2" onClick={() => set({ dialog: 'settings' })}>
          Project settings…
        </Button>
      </Section>
      <Empty>Select a clip on the timeline to edit its properties.</Empty>
    </>
  )
}

export function Inspector() {
  const selection = useUI((s) => s.selection)
  const selectedTransition = useUI((s) => s.selectedTransition)
  const tab = useUI((s) => s.inspectorTab) as TabId
  const set = useUI((s) => s.set)
  const clip = useProject((s) => (selection.length ? s.project.clips[selection[0]] : undefined))
  const media = useProject((s) => (clip?.type === 'media' ? mediaById(s.project, clip.mediaId) : undefined))
  const tr = useProject((s) => (selectedTransition ? s.project.transitions.find((t) => t.id === selectedTransition) : undefined))

  const tabs = clip ? tabsFor(clip, clip.type !== 'media' || (!!media?.hasVideo && media.kind !== 'audio'), clip.type === 'media' && !!media?.hasAudio) : []
  const active = tabs.find((t) => t.id === tab) ? tab : tabs[0]?.id
  useEffect(() => {
    if (active && active !== tab) set({ inspectorTab: active })
  }, [active, tab, set])

  let body: React.ReactNode
  if (tr && !clip) body = <TransitionInspector tr={tr} />
  else if (!clip) body = <ProjectInfo />
  else {
    body = (
      <>
        {active === 'video' && clip.type !== 'adjustment' && <VideoTab clip={clip as MediaClip | TextClip | StickerClip} />}
        {active === 'text' && clip.type === 'text' && <TextTab clip={clip} />}
        {active === 'audio' && clip.type === 'media' && <AudioTab clip={clip} />}
        {active === 'speed' && clip.type === 'media' && <SpeedTab clip={clip} />}
        {active === 'color' && <ColorTab clip={clip as any} />}
        {active === 'animation' && <AnimationTab clip={clip} />}
        {active === 'effects' && <EffectsTab clip={clip as any} />}
        {active === 'adjust' && clip.type === 'adjustment' && <AdjustTab clip={clip} />}
      </>
    )
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-panel" data-testid="inspector">
      <div className="h-9 shrink-0 flex items-center px-3 border-b border-line gap-2">
        <span className="text-[12px] font-semibold truncate flex-1">{tr && !clip ? 'Transition' : clip ? clip.name : 'Properties'}</span>
        {selection.length > 1 && <span className="text-[10.5px] text-faint">{selection.length} selected (editing first)</span>}
      </div>
      {tabs.length > 0 && (
        <div className="flex gap-0.5 px-2 pt-1.5 border-b border-line shrink-0 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => set({ inspectorTab: t.id })}
              className={cx('px-2.5 h-7 text-[11.5px] rounded-t border-b-2 whitespace-nowrap', active === t.id ? 'border-accent text-text' : 'border-transparent text-dim hover:text-text')}
              data-testid={`itab-${t.id}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto pb-6">{body}</div>
    </div>
  )
}
