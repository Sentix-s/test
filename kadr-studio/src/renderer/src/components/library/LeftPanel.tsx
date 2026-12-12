import { AudioLines, Blend, Captions, Clapperboard, Palette, Smile, Sparkles, Type, Wand2 } from 'lucide-react'
import { useUI, type LeftTab } from '../../store/ui'
import { cx } from '../ui/kit'
import { AiPanel, CaptionsPanel } from './AiPanels'
import { AudioPanel, EffectsPanel, FiltersPanel, StickersPanel, TextPanel, TransitionsPanel } from './AssetPanels'
import { MediaPanel } from './MediaPanel'

const TABS: { id: LeftTab; label: string; icon: React.ReactNode }[] = [
  { id: 'media', label: 'Media', icon: <Clapperboard size={16} /> },
  { id: 'audio', label: 'Audio', icon: <AudioLines size={16} /> },
  { id: 'text', label: 'Text', icon: <Type size={16} /> },
  { id: 'stickers', label: 'Stickers', icon: <Smile size={16} /> },
  { id: 'effects', label: 'Effects', icon: <Sparkles size={16} /> },
  { id: 'transitions', label: 'Transitions', icon: <Blend size={16} /> },
  { id: 'filters', label: 'Filters', icon: <Palette size={16} /> },
  { id: 'captions', label: 'Captions', icon: <Captions size={16} /> },
  { id: 'ai', label: 'AI Tools', icon: <Wand2 size={16} /> }
]

export function LeftPanel() {
  const tab = useUI((s) => s.leftTab)
  const set = useUI((s) => s.set)
  return (
    <div className="flex h-full min-h-0 bg-panel">
      <nav className="w-[64px] shrink-0 border-r border-line flex flex-col items-stretch py-1 gap-0.5 overflow-y-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => set({ leftTab: t.id })}
            className={cx('mx-1 py-1.5 rounded-md flex flex-col items-center gap-0.5 text-[9px] leading-none tracking-tight', tab === t.id ? 'bg-accent/15 text-text' : 'text-dim hover:text-text hover:bg-panel3')}
            data-testid={`tab-${t.id}`}
          >
            <span className={tab === t.id ? 'text-accent' : ''}>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
      <div className="flex-1 min-w-0 flex flex-col min-h-0">
        <div className="h-9 shrink-0 flex items-center px-3 border-b border-line text-[12px] font-semibold">{TABS.find((t) => t.id === tab)?.label}</div>
        <div className="flex-1 min-h-0">
          {tab === 'media' && <MediaPanel />}
          {tab === 'audio' && <AudioPanel />}
          {tab === 'text' && <TextPanel />}
          {tab === 'stickers' && <StickersPanel />}
          {tab === 'effects' && <EffectsPanel />}
          {tab === 'transitions' && <TransitionsPanel />}
          {tab === 'filters' && <FiltersPanel />}
          {tab === 'captions' && <CaptionsPanel />}
          {tab === 'ai' && <AiPanel />}
        </div>
      </div>
    </div>
  )
}
