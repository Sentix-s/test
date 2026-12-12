import { uid } from '@shared/id'
import type { MediaItem } from '@shared/types'
import { AlertTriangle, AudioLines, Film, FolderPlus, Image as ImageIcon, Plus, Search, Upload, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import * as A from '../../lib/actions'
import { usePoster } from '../../lib/use-thumb'
import { edit } from '../../store/project'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { useContextMenu, type MenuItem } from '../ui/ContextMenu'
import { Button, cx, Empty, fmtTime } from '../ui/kit'

export function MediaPanel({ audioOnly = false }: { audioOnly?: boolean }) {
  const media = useProject((s) => s.project.media)
  const folders = useProject((s) => s.project.folders)
  const clips = useProject((s) => s.project.clips)
  const [folder, setFolder] = useState<string | 'all'>('all')
  const [query, setQuery] = useState('')
  const [dragOver, setDragOver] = useState(false)

  const used = useMemo(() => {
    const s = new Set<string>()
    for (const c of Object.values(clips)) if (c.type === 'media') s.add(c.mediaId)
    return s
  }, [clips])

  const list = media.filter(
    (m) =>
      (audioOnly ? m.kind === 'audio' : true) &&
      (folder === 'all' || (m.folderId ?? null) === folder) &&
      (!query || m.name.toLowerCase().includes(query.toLowerCase()))
  )

  const importDialog = async () => {
    const paths = await window.api.openMediaDialog()
    if (paths.length) await A.importFiles(paths, folder === 'all' ? null : folder)
  }

  const newFolder = () => {
    const id = uid('f')
    edit('New folder', (d) => {
      d.folders.push({ id, name: `Folder ${d.folders.length + 1}` })
    })
    setFolder(id)
  }

  return (
    <div
      className={cx('flex flex-col h-full min-h-0', dragOver && 'ring-2 ring-accent ring-inset')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragOver(true)
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={async (e) => {
        e.preventDefault()
        setDragOver(false)
        const paths = [...e.dataTransfer.files].map((f) => window.api.pathForFile(f)).filter(Boolean)
        if (paths.length) await A.importFiles(paths, folder === 'all' ? null : folder)
      }}
    >
      <div className="p-2 flex gap-1.5 shrink-0">
        <Button variant="primary" className="flex-1" onClick={() => void importDialog()} data-testid="btn-import">
          <Upload size={14} /> Import
        </Button>
        {!audioOnly && (
          <Button onClick={newFolder} title="New folder">
            <FolderPlus size={14} />
          </Button>
        )}
      </div>
      <div className="px-2 pb-2 shrink-0">
        <div className="flex items-center gap-1.5 h-7 px-2 rounded bg-panel3 border border-line">
          <Search size={12} className="text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search media" className="bg-transparent outline-none text-[11px] flex-1 min-w-0" onKeyDown={(e) => e.stopPropagation()} />
        </div>
      </div>
      {!audioOnly && (folders.length > 0 || folder !== 'all') && (
        <div className="px-2 pb-2 flex flex-wrap gap-1 shrink-0">
          <FolderChip active={folder === 'all'} label="All" onClick={() => setFolder('all')} />
          {folders.map((f) => (
            <FolderChip key={f.id} id={f.id} active={folder === f.id} label={f.name} onClick={() => setFolder(f.id)} />
          ))}
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2">
        {list.length === 0 ? (
          <Empty>
            {audioOnly && !query ? (
              'No audio files in the project yet. Import music or voice-over here.'
            ) : media.length === 0 ? (
              <>
                Drop video, audio or image files here
                <br />
                or click Import.
              </>
            ) : (
              'Nothing matches.'
            )}
          </Empty>
        ) : (
          <div className="grid grid-cols-2 gap-2" data-testid="media-grid">
            {list.map((m) => (
              <MediaCard key={m.id} m={m} used={used.has(m.id)} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function FolderChip({ id, label, active, onClick }: { id?: string; label: string; active: boolean; onClick: () => void }) {
  const openMenu = useContextMenu((s) => s.open)
  const [renaming, setRenaming] = useState(false)
  if (renaming && id)
    return (
      <input
        autoFocus
        defaultValue={label}
        className="h-6 px-2 rounded bg-panel3 border border-accent text-[11px] outline-none w-24"
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        onBlur={(e) => {
          const v = e.target.value.trim()
          if (v) edit('Rename folder', (d) => void (d.folders.find((f) => f.id === id)!.name = v))
          setRenaming(false)
        }}
      />
    )
  return (
    <button
      className={cx('h-6 px-2 rounded text-[11px] border', active ? 'bg-accent/20 border-accent text-text' : 'border-line text-dim hover:text-text')}
      onClick={onClick}
      onDoubleClick={() => id && setRenaming(true)}
      onDragOver={(e) => id !== undefined && e.dataTransfer.types.includes('application/x-kadr-media') && e.preventDefault()}
      onDrop={(e) => {
        const mid = e.dataTransfer.getData('application/x-kadr-media')
        if (mid) edit('Move to folder', (d) => void (d.media.find((m) => m.id === mid)!.folderId = id ?? null))
      }}
      onContextMenu={(e) => {
        if (!id) return
        e.preventDefault()
        openMenu(e.clientX, e.clientY, [
          { label: 'Rename', onClick: () => setRenaming(true) },
          {
            label: 'Delete folder (keep media)',
            danger: true,
            onClick: () =>
              edit('Delete folder', (d) => {
                d.folders = d.folders.filter((f) => f.id !== id)
                for (const m of d.media) if (m.folderId === id) m.folderId = null
              })
          }
        ])
      }}
    >
      {label}
    </button>
  )
}

function MediaCard({ m, used }: { m: MediaItem; used: boolean }) {
  const poster = usePoster(m.hasVideo && !m.missing ? m.path : null, Math.min(1, m.duration / 3), m.kind === 'image')
  const openMenu = useContextMenu((s) => s.open)
  const folders = useProject((s) => s.project.folders)
  const job = useUI((s) => s.jobs.find((j) => j.label === `Proxy: ${m.name}`))
  const Icon = m.kind === 'audio' ? AudioLines : m.kind === 'image' ? ImageIcon : Film

  const menu = (e: React.MouseEvent) => {
    e.preventDefault()
    const items: MenuItem[] = [
      { label: 'Add to timeline', onClick: () => A.addMediaToTimeline(m.id) },
      { label: 'Add at playhead', onClick: () => A.addMediaToTimeline(m.id, useUI.getState().time) },
      { separator: true, label: '' },
      { label: m.proxyPath ? 'Rebuild proxy' : 'Create proxy', disabled: m.kind !== 'video', onClick: () => void A.createProxy(m.id) },
      { label: 'Relink file…', onClick: () => void A.relinkMedia(m.id) },
      { label: 'Show in folder', onClick: () => void window.api.showItem(m.path) },
      ...(folders.length
        ? [
            { separator: true, label: '' },
            { label: 'Move to: (no folder)', onClick: () => edit('Move to folder', (d) => void (d.media.find((x) => x.id === m.id)!.folderId = null)) },
            ...folders.map((f) => ({ label: `Move to: ${f.name}`, onClick: () => edit('Move to folder', (d) => void (d.media.find((x) => x.id === m.id)!.folderId = f.id)) }))
          ]
        : []),
      { separator: true, label: '' },
      { label: used ? 'Remove (also deletes its clips)' : 'Remove from project', danger: true, onClick: () => A.removeMedia(m.id) }
    ]
    openMenu(e.clientX, e.clientY, items)
  }

  return (
    <div
      className="group relative rounded-md overflow-hidden bg-panel3 border border-line hover:border-line2 cursor-grab"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-kadr-media', m.id)
        e.dataTransfer.effectAllowed = 'copy'
      }}
      onDoubleClick={() => A.addMediaToTimeline(m.id)}
      onContextMenu={menu}
      title={`${m.name}\n${m.width ? `${m.width}×${m.height} · ` : ''}${m.fps ? `${m.fps.toFixed(2)} fps · ` : ''}${m.videoCodec ?? m.audioCodec ?? ''}\n${m.path}`}
      data-testid="media-card"
    >
      <div className="aspect-video bg-black/60 flex items-center justify-center checker">
        {poster ? <img src={poster} className="w-full h-full object-cover" draggable={false} /> : <Icon size={22} className="text-faint" />}
      </div>
      <div className="px-1.5 py-1 flex items-center gap-1">
        <Icon size={11} className="text-faint shrink-0" />
        <span className="text-[10.5px] truncate flex-1">{m.name}</span>
      </div>
      {m.kind !== 'image' && <span className="absolute top-1 right-1 text-[9.5px] px-1 rounded bg-black/70 tabular-nums">{fmtTime(m.duration, 30, false)}</span>}
      <div className="absolute top-1 left-1 flex gap-1">
        {used && <span className="w-1.5 h-1.5 rounded-full bg-ok mt-1" title="Used on the timeline" />}
        {m.missing && (
          <span className="text-[9px] px-1 rounded bg-err text-white flex items-center gap-0.5" title="File missing — right-click → Relink">
            <AlertTriangle size={9} /> missing
          </span>
        )}
        {m.proxyPath && <span className="text-[9px] px-1 rounded bg-cyan/80 text-black" title="Proxy available">P</span>}
        {m.needsProxy && !m.proxyPath && <span className="text-[9px] px-1 rounded bg-warn text-black" title="Needs a proxy for preview">proxy…</span>}
        {m.derivedFrom && (
          <span className="text-[9px] px-1 rounded bg-accent/80 text-white flex items-center" title={`Generated: ${m.derivedFrom.operation}`}>
            <Zap size={8} />
          </span>
        )}
      </div>
      {job && (
        <div className="absolute bottom-6 left-1 right-1 h-1 rounded bg-black/60 overflow-hidden">
          <div className="h-full bg-cyan" style={{ width: `${job.progress * 100}%` }} />
        </div>
      )}
      <button
        className="absolute bottom-7 right-1 w-6 h-6 rounded-full bg-accent text-white items-center justify-center hidden group-hover:flex shadow"
        title="Add to timeline"
        onClick={(e) => {
          e.stopPropagation()
          A.addMediaToTimeline(m.id)
        }}
        data-testid="media-add"
      >
        <Plus size={14} />
      </button>
    </div>
  )
}
