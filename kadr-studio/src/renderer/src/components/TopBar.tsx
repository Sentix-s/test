import { Clapperboard, Download, FolderOpen, History, Keyboard, Redo2, Save, Settings2, Undo2, FilePlus2, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useProject } from '../store/project'
import { useUI } from '../store/ui'
import { openProject, saveProject } from '../lib/actions'
import { Button, IconButton } from './ui/kit'

export function TopBar() {
  const name = useProject((s) => s.project.name)
  const dirty = useProject((s) => s.dirty)
  const canUndo = useProject((s) => s.past.length > 0)
  const canRedo = useProject((s) => s.future.length > 0)
  const settings = useProject((s) => s.project.settings)
  const undoLabel = useProject((s) => s.currentLabel)
  const set = useUI((s) => s.set)
  const [editing, setEditing] = useState(false)
  const isMac = window.api && navigator.platform.toLowerCase().includes('mac')
  return (
    <div className="drag-region h-10 shrink-0 flex items-center border-b border-line bg-bg" style={{ paddingLeft: isMac ? 76 : 10, paddingRight: isMac ? 10 : 150 }}>
      <div className="flex items-center gap-2 no-drag">
        <div className="w-6 h-6 rounded-md bg-gradient-to-br from-accent to-cyan flex items-center justify-center">
          <Clapperboard size={14} className="text-white" />
        </div>
        <span className="font-semibold text-[13px] tracking-tight">Kadr Studio</span>
      </div>
      <div className="flex items-center gap-0.5 ml-4 no-drag">
        <IconButton icon={<FilePlus2 size={15} />} title="New / recent projects (Ctrl+N)" onClick={() => set({ dialog: 'projects' })} data-testid="btn-projects" />
        <IconButton icon={<FolderOpen size={15} />} title="Open project (Ctrl+O)" onClick={() => void openProject()} />
        <IconButton icon={<Save size={15} />} title="Save (Ctrl+S)" onClick={() => void saveProject()} data-testid="btn-save" />
        <div className="w-px h-5 bg-line mx-1.5" />
        <IconButton icon={<Undo2 size={15} />} title={`Undo ${canUndo ? undoLabel : ''} (Ctrl+Z)`} disabled={!canUndo} onClick={() => useProject.getState().undo()} data-testid="btn-undo" />
        <IconButton icon={<Redo2 size={15} />} title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => useProject.getState().redo()} data-testid="btn-redo" />
        <IconButton icon={<History size={15} />} title="History" onClick={() => set({ dialog: 'history' })} />
      </div>
      <div className="flex-1 flex justify-center no-drag">
        {editing ? (
          <input
            autoFocus
            defaultValue={name}
            className="h-7 w-72 text-center rounded bg-panel3 border border-accent outline-none text-[12px]"
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'Escape') setEditing(false)
            }}
            onBlur={(e) => {
              const v = e.target.value.trim()
              if (v && v !== name) useProject.getState().edit('Rename project', (d) => void (d.name = v))
              setEditing(false)
            }}
          />
        ) : (
          <button className="h-7 px-3 rounded hover:bg-panel3 text-[12px] text-dim hover:text-text" onClick={() => setEditing(true)} title="Rename project" data-testid="project-name">
            {name}
            {dirty && <span className="text-faint"> •</span>}
          </button>
        )}
      </div>
      <div className="flex items-center gap-1.5 no-drag">
        <Button variant="ghost" size="sm" onClick={() => set({ dialog: 'settings' })} title="Project settings" data-testid="btn-project-settings">
          <Settings2 size={13} />
          {settings.width}×{settings.height} · {Math.round(settings.fps * 100) / 100} fps
        </Button>
        <IconButton icon={<Sparkles size={15} />} title="AI connections" onClick={() => set({ dialog: 'ai-settings' })} />
        <IconButton icon={<Keyboard size={15} />} title="Keyboard shortcuts" onClick={() => set({ dialog: 'shortcuts' })} />
        <Button variant="primary" onClick={() => set({ dialog: 'export' })} data-testid="btn-export">
          <Download size={14} />
          Export
        </Button>
      </div>
    </div>
  )
}
