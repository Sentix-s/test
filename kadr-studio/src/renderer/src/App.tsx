import { useEffect, useRef, useState } from 'react'
import { DialogHost } from './components/dialogs/Dialogs'
import { Inspector } from './components/inspector/Inspector'
import { LeftPanel } from './components/library/LeftPanel'
import { Preview } from './components/Preview'
import { JobsPanel, Toasts } from './components/StatusLayer'
import { Timeline } from './components/timeline/Timeline'
import { TopBar } from './components/TopBar'
import { ContextMenuHost } from './components/ui/ContextMenu'
import { PromptHost } from './components/ui/Prompt'
import { useShortcuts } from './lib/shortcuts'

/** Persisted panel sizes (fractions/px), so the layout adapts to any window size. */
interface Layout {
  left: number // px
  right: number // px
  bottom: number // fraction of height for the timeline
}
const DEFAULT_LAYOUT: Layout = { left: 380, right: 340, bottom: 0.4 }

function Splitter({ dir, onDrag }: { dir: 'x' | 'y'; onDrag: (delta: number, done: boolean) => void }) {
  const start = useRef(0)
  return (
    <div
      className={dir === 'x' ? 'w-1 cursor-col-resize hover:bg-accent/60 active:bg-accent shrink-0 bg-line' : 'h-1 cursor-row-resize hover:bg-accent/60 active:bg-accent shrink-0 bg-line'}
      onPointerDown={(e) => {
        ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
        start.current = dir === 'x' ? e.clientX : e.clientY
      }}
      onPointerMove={(e) => {
        if (!e.buttons) return
        const v = dir === 'x' ? e.clientX : e.clientY
        onDrag(v - start.current, false)
        start.current = v
      }}
      onPointerUp={() => onDrag(0, true)}
    />
  )
}

export function App() {
  useShortcuts()
  const [layout, setLayout] = useState<Layout>(DEFAULT_LAYOUT)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  useEffect(() => {
    void window.api.getSetting<Layout>('layout', DEFAULT_LAYOUT).then((l) => setLayout({ ...DEFAULT_LAYOUT, ...l }))
    const r = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  }, [])
  const save = (l: Layout) => void window.api.setSetting('layout', l)

  // Clamp so all panels stay usable on small windows (e.g. 1280×720).
  const left = Math.max(260, Math.min(layout.left, size.w * 0.32))
  const right = Math.max(260, Math.min(layout.right, size.w * 0.3))
  const bottom = Math.max(0.22, Math.min(0.7, layout.bottom))

  return (
    <div className="h-screen w-screen flex flex-col bg-bg text-text overflow-hidden select-none">
      <TopBar />
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex min-h-0" style={{ height: `${(1 - bottom) * 100}%` }}>
          <div style={{ width: left }} className="shrink-0 min-w-0">
            <LeftPanel />
          </div>
          <Splitter
            dir="x"
            onDrag={(d, done) =>
              setLayout((l) => {
                const n = { ...l, left: Math.max(260, Math.min(size.w * 0.32, l.left + d)) }
                if (done) save(n)
                return n
              })
            }
          />
          <div className="flex-1 min-w-0">
            <Preview />
          </div>
          <Splitter
            dir="x"
            onDrag={(d, done) =>
              setLayout((l) => {
                const n = { ...l, right: Math.max(260, Math.min(size.w * 0.3, l.right - d)) }
                if (done) save(n)
                return n
              })
            }
          />
          <div style={{ width: right }} className="shrink-0 min-w-0">
            <Inspector />
          </div>
        </div>
        <Splitter
          dir="y"
          onDrag={(d, done) =>
            setLayout((l) => {
              const n = { ...l, bottom: Math.max(0.22, Math.min(0.7, l.bottom - d / Math.max(1, size.h - 40))) }
              if (done) save(n)
              return n
            })
          }
        />
        <div className="flex-1 min-h-0">
          <Timeline />
        </div>
      </div>
      <DialogHost />
      <PromptHost />
      <ContextMenuHost />
      <Toasts />
      <JobsPanel />
    </div>
  )
}
