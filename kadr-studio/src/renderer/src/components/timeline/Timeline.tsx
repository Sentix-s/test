import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Scissors,
  Trash2,
  Copy,
  Snowflake,
  Undo,
  FlipHorizontal2,
  RotateCw,
  Unlink,
  Group,
  Ungroup,
  Magnet,
  SeparatorVertical,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Plus,
  Lock,
  Unlock,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  Film,
  Music,
  Type,
  Wand2,
  GripVertical,
  X,
  ArrowLeftToLine,
  ArrowRightToLine,
  Bookmark
} from 'lucide-react'
import { uid } from '@shared/id'
import * as ops from '@shared/timeline/ops'
import { clipEnd, mainTrack, projectDuration, snapPoints, compatibleKinds } from '@shared/timeline/query'
import type { Clip, Project, Track, TrackKind } from '@shared/types'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { player } from '../../engine/player'
import * as A from '../../lib/actions'
import { useContextMenu } from '../ui/ContextMenu'
import { cx, IconButton } from '../ui/kit'
import { ClipView } from './ClipView'

const HEADER_W = 168
const RULER_H = 26
const ROW_H: Record<TrackKind, number> = { video: 62, audio: 50, text: 34, effect: 34 }

function trackIcon(kind: TrackKind) {
  if (kind === 'video') return <Film size={12} />
  if (kind === 'audio') return <Music size={12} />
  if (kind === 'text') return <Type size={12} />
  return <Wand2 size={12} />
}

type Drag =
  | { kind: 'move'; ids: string[]; anchor: string; x0: number; y0: number; anchorTrack: string; moved: boolean }
  | { kind: 'trim'; id: string; side: 'start' | 'end'; x0: number; edge0: number }
  | { kind: 'scrub' }
  | { kind: 'marquee'; x0: number; y0: number; x1: number; y1: number; additive: boolean }
  | { kind: 'track'; trackId: string; y0: number; targetIndex: number }
  | { kind: 'kf'; clipId: string; t0: number; x0: number }

function niceStep(zoom: number, fps: number): [number, number] {
  const cands = [1 / fps, 2 / fps, 5 / fps, 10 / fps, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200]
  for (const c of cands) if (c * zoom >= 90) return [c, c >= 1 ? (c >= 10 ? 5 : c >= 2 ? 4 : 5) : Math.max(1, Math.round(c * fps))]
  return [cands[cands.length - 1], 4]
}

function fmtRuler(t: number, step: number, fps: number) {
  const m = Math.floor(t / 60)
  const s = Math.floor(t % 60)
  if (step < 1) return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(Math.round((t % 1) * fps)).padStart(2, '0')}`
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function Ruler({ zoom, scrollLeft, width, fps, markers }: { zoom: number; scrollLeft: number; width: number; fps: number; markers: Project['markers'] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const rangeIn = useUI((s) => s.rangeIn)
  const rangeOut = useUI((s) => s.rangeOut)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    c.width = Math.max(1, width * dpr)
    c.height = RULER_H * dpr
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    g.clearRect(0, 0, width, RULER_H)
    const [step, sub] = niceStep(zoom, fps)
    const t0 = Math.floor(scrollLeft / zoom / step) * step
    const t1 = (scrollLeft + width) / zoom
    g.font = '10px Inter, sans-serif'
    if (rangeIn !== null || rangeOut !== null) {
      const a = ((rangeIn ?? 0) * zoom) - scrollLeft
      const b = ((rangeOut ?? t1) * zoom) - scrollLeft
      g.fillStyle = 'rgba(109,94,252,0.25)'
      g.fillRect(a, 0, b - a, RULER_H)
    }
    for (let t = t0; t <= t1 + step; t += step) {
      const x = Math.round(t * zoom - scrollLeft) + 0.5
      g.fillStyle = '#5a5c6a'
      g.fillRect(x, 12, 1, RULER_H - 12)
      g.fillStyle = '#8d8fa0'
      g.fillText(fmtRuler(t, step, fps), x + 4, 11)
      for (let i = 1; i < sub; i++) {
        const sx = Math.round((t + (step * i) / sub) * zoom - scrollLeft) + 0.5
        g.fillStyle = '#3d3f4a'
        g.fillRect(sx, 19, 1, RULER_H - 19)
      }
    }
    for (const m of markers) {
      const x = m.time * zoom - scrollLeft
      g.fillStyle = m.color
      g.beginPath()
      g.moveTo(x - 5, 0)
      g.lineTo(x + 5, 0)
      g.lineTo(x + 5, 7)
      g.lineTo(x, 12)
      g.lineTo(x - 5, 7)
      g.fill()
    }
  }, [zoom, scrollLeft, width, fps, markers, rangeIn, rangeOut])
  return <canvas ref={ref} style={{ width, height: RULER_H }} className="block" />
}

function TrackHeader({ track, height, onGrip, isMain }: { track: Track; height: number; onGrip: (e: React.PointerEvent) => void; isMain: boolean }) {
  const [renaming, setRenaming] = useState(false)
  const edit = useProject((s) => s.edit)
  const upd = (label: string, f: (t: Track) => void) =>
    edit(label, (d) => {
      const t = d.tracks.find((x) => x.id === track.id)
      if (t) f(t)
    })
  return (
    <div
      data-testid="track-header"
      data-track-kind={track.kind}
      className="sticky left-0 z-20 shrink-0 flex items-center gap-1 px-1.5 border-r border-b border-line bg-panel group"
      style={{ width: HEADER_W, height }}
    >
      <div className="cursor-grab text-faint hover:text-text" onPointerDown={onGrip} title="Drag to reorder">
        <GripVertical size={12} />
      </div>
      <span className="text-dim">{trackIcon(track.kind)}</span>
      {renaming ? (
        <input
          autoFocus
          defaultValue={track.name}
          className="flex-1 min-w-0 h-5 bg-panel3 border border-accent rounded px-1 text-[11px] outline-none"
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          onBlur={(e) => {
            const v = e.target.value.trim()
            if (v) upd('Rename track', (t) => void (t.name = v))
            setRenaming(false)
          }}
        />
      ) : (
        <span className="flex-1 min-w-0 truncate text-[11px] text-dim" onDoubleClick={() => setRenaming(true)} title={`${track.name}${isMain ? ' (main track)' : ''} — double-click to rename`}>
          {track.name}
        </span>
      )}
      <IconButton size={20} icon={track.locked ? <Lock size={11} /> : <Unlock size={11} />} active={track.locked} title={track.locked ? 'Unlock track' : 'Lock track'} onClick={() => upd(track.locked ? 'Unlock track' : 'Lock track', (t) => void (t.locked = !t.locked))} data-testid="track-lock" />
      {(track.kind === 'audio' || track.kind === 'video') && (
        <IconButton size={20} icon={track.muted ? <VolumeX size={11} /> : <Volume2 size={11} />} active={track.muted} title={track.muted ? 'Unmute track' : 'Mute track'} onClick={() => upd('Mute track', (t) => void (t.muted = !t.muted))} data-testid="track-mute" />
      )}
      {track.kind !== 'audio' && (
        <IconButton size={20} icon={track.hidden ? <EyeOff size={11} /> : <Eye size={11} />} active={track.hidden} title={track.hidden ? 'Show track' : 'Hide track'} onClick={() => upd('Hide track', (t) => void (t.hidden = !t.hidden))} data-testid="track-hide" />
      )}
      {!isMain && (
        <IconButton
          size={20}
          className="opacity-0 group-hover:opacity-100"
          icon={<X size={11} />}
          title="Delete track"
          onClick={() => edit('Delete track', (d) => ops.removeTrack(d, track.id))}
        />
      )}
    </div>
  )
}

export function Timeline() {
  const project = useProject((s) => s.project)
  const ui = useUI()
  const { zoom, selection, time, snapping, selectedTransition, magnetMain } = ui
  const scrollRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ left: 0, width: 800, top: 0, height: 300 })
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const [snapLine, setSnapLine] = useState<number | null>(null)
  const [hoverTrack, setHoverTrack] = useState<string | null>(null)
  const openMenu = useContextMenu((s) => s.open)
  const fps = project.settings.fps
  const duration = projectDuration(project)
  const contentW = Math.max(view.width - HEADER_W, (duration + 30) * zoom)
  const main = mainTrack(project)

  const rows = useMemo(() => {
    let y = RULER_H
    return project.tracks.map((t) => {
      const h = ROW_H[t.kind]
      const r = { track: t, y, h }
      y += h
      return r
    })
  }, [project.tracks])
  const totalH = rows.length ? rows[rows.length - 1].y + rows[rows.length - 1].h : RULER_H

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const upd = () => setView({ left: el.scrollLeft, width: el.clientWidth, top: el.scrollTop, height: el.clientHeight })
    upd()
    const ro = new ResizeObserver(upd)
    ro.observe(el)
    el.addEventListener('scroll', upd)
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', upd)
    }
  }, [])

  // keep the playhead visible while playing
  useEffect(() => {
    if (!ui.playing) return
    const el = scrollRef.current
    if (!el) return
    const x = time * zoom
    if (x > el.scrollLeft + el.clientWidth - HEADER_W - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 60)
  }, [time, ui.playing, zoom])

  const xToTime = useCallback(
    (clientX: number) => {
      const el = scrollRef.current!
      const r = el.getBoundingClientRect()
      return Math.max(0, (clientX - r.left - HEADER_W + el.scrollLeft) / zoom)
    },
    [zoom]
  )
  const yToRow = useCallback(
    (clientY: number) => {
      const el = scrollRef.current!
      const r = el.getBoundingClientRect()
      const y = clientY - r.top + el.scrollTop
      return rows.find((row) => y >= row.y && y < row.y + row.h) ?? null
    },
    [rows]
  )

  const setZoom = (z: number, anchorClientX?: number) => {
    const el = scrollRef.current
    const nz = Math.max(2, Math.min(1200, z))
    if (el) {
      const r = el.getBoundingClientRect()
      const ax = anchorClientX !== undefined ? anchorClientX - r.left - HEADER_W : el.clientWidth / 2
      const t = (el.scrollLeft + ax) / zoom
      useUI.setState({ zoom: nz })
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, t * nz - ax)
      })
    } else useUI.setState({ zoom: nz })
  }

  const fit = () => {
    const el = scrollRef.current
    if (!el) return
    setZoom(Math.max(2, (el.clientWidth - HEADER_W - 40) / Math.max(1, duration)))
    requestAnimationFrame(() => (el.scrollLeft = 0))
  }

  // keyboard shortcuts dispatch these window events
  useEffect(() => {
    const onFit = () => fit()
    const onZoom = (e: Event) => setZoom(useUI.getState().zoom * (e as CustomEvent<number>).detail)
    window.addEventListener('kadr:fit', onFit)
    window.addEventListener('kadr:zoom', onZoom)
    return () => {
      window.removeEventListener('kadr:fit', onFit)
      window.removeEventListener('kadr:zoom', onZoom)
    }
  })

  // ------------------------------------------------------------ pointer handling
  const snapThreshold = 8 / zoom

  const onLanePointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return
    const target = e.target as HTMLElement
    const clipEl = target.closest('[data-clip-id]') as HTMLElement | null
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') as 'start' | 'end' | null
    const additive = e.shiftKey || e.ctrlKey || e.metaKey
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    if (clipEl) {
      const id = clipEl.dataset.clipId!
      const clip = project.clips[id]
      const track = project.tracks.find((t) => t.id === clip.trackId)
      if (additive) {
        useUI.getState().select(ops.expandGroups(project, [id]), true)
        return
      }
      let ids = selection.includes(id) ? selection : ops.expandGroups(project, [id])
      if (!selection.includes(id)) useUI.getState().select(ids)
      if (track?.locked) return
      if (handle) {
        const d: Drag = { kind: 'trim', id, side: handle, x0: e.clientX, edge0: handle === 'start' ? clip.start : clipEnd(clip) }
        dragRef.current = d
        setDrag(d)
        useProject.getState().begin(handle === 'start' ? 'Trim start' : 'Trim end')
        return
      }
      ids = ids.filter((x) => project.tracks.find((t) => t.id === project.clips[x]?.trackId)?.locked !== true)
      const d: Drag = { kind: 'move', ids, anchor: id, x0: e.clientX, y0: e.clientY, anchorTrack: clip.trackId, moved: false }
      dragRef.current = d
      setDrag(d)
      return
    }
    // empty area: seek + marquee
    const t = xToTime(e.clientX)
    player.seek(t)
    const r = scrollRef.current!.getBoundingClientRect()
    const d: Drag = {
      kind: 'marquee',
      x0: e.clientX - r.left + scrollRef.current!.scrollLeft,
      y0: e.clientY - r.top + scrollRef.current!.scrollTop,
      x1: e.clientX - r.left + scrollRef.current!.scrollLeft,
      y1: e.clientY - r.top + scrollRef.current!.scrollTop,
      additive
    }
    if (!additive) useUI.getState().select([])
    dragRef.current = d
    setDrag(d)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d) {
      const row = yToRow(e.clientY)
      setHoverTrack(row?.track.id ?? null)
      return
    }
    const st = useProject.getState()
    if (d.kind === 'scrub') {
      player.seek(xToTime(e.clientX))
      return
    }
    if (d.kind === 'move') {
      const dx = e.clientX - d.x0
      if (!d.moved && Math.abs(dx) < 3 && Math.abs(e.clientY - d.y0) < 4) return
      if (!d.moved) {
        d.moved = true
        st.begin('Move clips')
      }
      const base = st.gesture?.base ?? project
      let delta = dx / zoom
      // snapping
      if (snapping !== e.altKey) {
        const pts = snapPoints(base, new Set(d.ids), useUI.getState().time)
        let best: { off: number; at: number } | null = null
        for (const id of d.ids) {
          const c = base.clips[id]
          if (!c) continue
          for (const edge of [c.start + delta, clipEnd(c) + delta]) {
            for (const p of pts) {
              const off = p - edge
              if (Math.abs(off) <= snapThreshold && (!best || Math.abs(off) < Math.abs(best.off))) best = { off, at: p }
            }
          }
        }
        if (best) {
          delta += best.off
          setSnapLine(best.at)
        } else setSnapLine(null)
      } else setSnapLine(null)
      const row = yToRow(e.clientY)
      let to = d.anchorTrack
      const anchor = base.clips[d.anchor]
      if (row && anchor && compatibleKinds(anchor, base).includes(row.track.kind) && !row.track.locked) to = row.track.id
      st.fromBase((p) => ops.moveClips(p, d.ids, delta, { from: d.anchorTrack, to }))
      return
    }
    if (d.kind === 'trim') {
      const base = st.gesture?.base ?? project
      let edge = d.edge0 + (e.clientX - d.x0) / zoom
      if (snapping !== e.altKey) {
        const pts = snapPoints(base, new Set([d.id]), useUI.getState().time)
        let best: number | null = null
        for (const p of pts) if (Math.abs(p - edge) <= snapThreshold && (best === null || Math.abs(p - edge) < Math.abs(best - edge))) best = p
        if (best !== null) {
          edge = best
          setSnapLine(best)
        } else setSnapLine(null)
      }
      st.fromBase((p) => (d.side === 'start' ? ops.trimStart(p, d.id, edge) : ops.trimEnd(p, d.id, edge)))
      return
    }
    if (d.kind === 'marquee') {
      const r = scrollRef.current!.getBoundingClientRect()
      const nd = { ...d, x1: e.clientX - r.left + scrollRef.current!.scrollLeft, y1: e.clientY - r.top + scrollRef.current!.scrollTop }
      dragRef.current = nd
      setDrag(nd)
      return
    }
    if (d.kind === 'track') {
      const row = yToRow(e.clientY)
      if (row) {
        const idx = project.tracks.findIndex((t) => t.id === row.track.id)
        const nd = { ...d, targetIndex: idx }
        dragRef.current = nd
        setDrag(nd)
      }
      return
    }
    if (d.kind === 'kf') {
      const dt = (e.clientX - d.x0) / zoom
      const st2 = useProject.getState()
      st2.fromBase((p) => {
        const c = p.clips[d.clipId]
        if (!c) return
        const nt = Math.max(0, Math.min(c.duration, d.t0 + dt))
        for (const list of Object.values(c.keyframes)) {
          for (const k of list) if (Math.abs(k.t - d.t0) < 1e-3) k.t = nt
          list.sort((a, b) => a.t - b.t)
        }
      })
    }
  }

  const onPointerUp = () => {
    const d = dragRef.current
    dragRef.current = null
    setDrag(null)
    setSnapLine(null)
    if (!d) return
    const st = useProject.getState()
    if (d.kind === 'move' || d.kind === 'trim' || d.kind === 'kf') {
      if (st.gesture) st.commit()
      return
    }
    if (d.kind === 'marquee') {
      const x0 = Math.min(d.x0, d.x1) - HEADER_W
      const x1 = Math.max(d.x0, d.x1) - HEADER_W
      const y0 = Math.min(d.y0, d.y1)
      const y1 = Math.max(d.y0, d.y1)
      if (x1 - x0 < 4 && y1 - y0 < 4) return
      const hit = Object.values(project.clips).filter((c) => {
        const row = rows.find((r) => r.track.id === c.trackId)
        if (!row) return false
        const cx0 = c.start * zoom
        const cx1 = clipEnd(c) * zoom
        return cx1 > x0 && cx0 < x1 && row.y + row.h > y0 && row.y < y1
      })
      useUI.getState().select(hit.map((c) => c.id), d.additive)
      return
    }
    if (d.kind === 'track') {
      const from = project.tracks.findIndex((t) => t.id === d.trackId)
      if (from !== d.targetIndex) useProject.getState().edit('Reorder tracks', (p) => ops.moveTrack(p, d.trackId, d.targetIndex))
    }
  }

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    const clipEl = (e.target as HTMLElement).closest('[data-clip-id]') as HTMLElement | null
    const t = xToTime(e.clientX)
    if (!clipEl) {
      openMenu(e.clientX, e.clientY, [
        { label: 'Paste', shortcut: 'Ctrl+V', disabled: !useUI.getState().clipboard.length, onClick: A.paste },
        { label: 'Add marker here', shortcut: 'M', onClick: () => useProject.getState().edit('Add marker', (d) => void d.markers.push({ id: uid('mk'), time: t, label: 'Marker', color: '#f59e0b' })) },
        { separator: true, label: '' },
        { label: 'Add video track', onClick: () => useProject.getState().edit('Add track', (d) => void ops.addTrack(d, 'video')) },
        { label: 'Add audio track', onClick: () => useProject.getState().edit('Add track', (d) => void ops.addTrack(d, 'audio')) },
        { label: 'Add text track', onClick: () => useProject.getState().edit('Add track', (d) => void ops.addTrack(d, 'text')) },
        { label: 'Add effects track', onClick: () => useProject.getState().edit('Add track', (d) => void ops.addTrack(d, 'effect')) },
        { separator: true, label: '' },
        { label: 'Close gaps on main track', onClick: () => main && useProject.getState().edit('Close gaps', (d) => ops.closeGaps(d, main.id)) },
        { label: 'Remove empty tracks', onClick: () => useProject.getState().edit('Remove empty tracks', (d) => ops.pruneEmptyTracks(d)) }
      ])
      return
    }
    const id = clipEl.dataset.clipId!
    if (!selection.includes(id)) useUI.getState().select(ops.expandGroups(project, [id]))
    const clip = project.clips[id]
    const isMedia = clip.type === 'media'
    const media = isMedia ? project.media.find((m) => m.id === (clip as any).mediaId) : undefined
    openMenu(e.clientX, e.clientY, [
      { label: 'Split at playhead', shortcut: 'Ctrl+B', onClick: A.splitAtPlayhead },
      { label: 'Copy', shortcut: 'Ctrl+C', onClick: A.copySelection },
      { label: 'Cut', shortcut: 'Ctrl+X', onClick: A.cutSelection },
      { label: 'Paste', shortcut: 'Ctrl+V', disabled: !useUI.getState().clipboard.length, onClick: A.paste },
      { label: 'Duplicate', shortcut: 'Ctrl+D', onClick: A.duplicateSelection },
      { separator: true, label: '' },
      { label: 'Group', shortcut: 'Ctrl+G', disabled: selection.length < 2, onClick: A.groupSelection },
      { label: 'Ungroup', shortcut: 'Ctrl+Shift+G', disabled: !clip.groupId, onClick: A.ungroupSelection },
      { separator: true, label: '' },
      { label: 'Freeze frame', disabled: !isMedia || media?.kind !== 'video', onClick: A.freezeFrame },
      { label: 'Reverse', disabled: !isMedia || media?.kind === 'image', onClick: () => void A.reverseClip(id) },
      { label: 'Detach audio', disabled: !isMedia || !media?.hasAudio, onClick: A.detachAudio },
      { label: 'Create proxy', disabled: media?.kind !== 'video', onClick: () => media && void A.createProxy(media.id) },
      { separator: true, label: '' },
      { label: 'Delete', shortcut: 'Del', danger: true, onClick: () => A.deleteSelection(false) },
      { label: 'Ripple delete', shortcut: 'Shift+Del', danger: true, onClick: () => A.deleteSelection(true) }
    ])
  }

  // ------------------------------------------------------------ drag & drop from library / OS
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    const t = xToTime(e.clientX)
    const row = yToRow(e.clientY)
    const mediaId = e.dataTransfer.getData('application/x-kadr-media')
    if (mediaId) {
      A.addMediaToTimeline(mediaId, t, row?.track.id)
      return
    }
    const sticker = e.dataTransfer.getData('application/x-kadr-sticker')
    if (sticker) {
      A.addSticker(sticker, t)
      return
    }
    const files = [...e.dataTransfer.files].map((f) => window.api.pathForFile(f)).filter(Boolean)
    if (files.length) {
      const items = await A.importFiles(files)
      let at = t
      for (const m of items) {
        A.addMediaToTimeline(m.id, at, row?.track.id)
        at += m.kind === 'image' ? 5 : m.duration
      }
    }
  }

  const visible = (c: Clip) => clipEnd(c) * zoom >= view.left - 200 && c.start * zoom <= view.left + view.width + 200
  const sel = new Set(selection)
  const marquee = drag?.kind === 'marquee' ? drag : null
  const selClip = selection.length === 1 ? project.clips[selection[0]] : undefined
  const canAddTransition = selClip ? !!ops.adjacentPair(project, selClip.id).right : false

  return (
    <div className="flex flex-col h-full min-h-0 bg-panel" data-testid="timeline">
      {/* toolbar */}
      <div className="h-9 shrink-0 flex items-center gap-0.5 px-2 border-b border-line">
        <IconButton icon={<Scissors size={15} />} title="Split at playhead (Ctrl+B)" onClick={A.splitAtPlayhead} data-testid="tl-split" />
        <IconButton icon={<ArrowLeftToLine size={15} />} title="Trim start to playhead (Q)" onClick={() => A.trimToPlayhead('start')} />
        <IconButton icon={<ArrowRightToLine size={15} />} title="Trim end to playhead (W)" onClick={() => A.trimToPlayhead('end')} />
        <IconButton icon={<Trash2 size={15} />} title="Delete (Del) — Shift+Del ripple delete" disabled={!selection.length && !selectedTransition} onClick={() => A.deleteSelection(false)} data-testid="tl-delete" />
        <IconButton icon={<Copy size={15} />} title="Duplicate (Ctrl+D)" disabled={!selection.length} onClick={A.duplicateSelection} data-testid="tl-duplicate" />
        <div className="w-px h-5 bg-line mx-1" />
        <IconButton icon={<Snowflake size={15} />} title="Freeze frame" onClick={A.freezeFrame} data-testid="tl-freeze" />
        <IconButton icon={<Undo size={15} />} title="Reverse clip" disabled={selClip?.type !== 'media'} onClick={() => selClip && void A.reverseClip(selClip.id)} />
        <IconButton
          icon={<FlipHorizontal2 size={15} />}
          title="Mirror"
          disabled={!selClip || selClip.type === 'adjustment'}
          onClick={() => useProject.getState().edit('Mirror', (d) => void ((d.clips[selClip!.id] as any).transform.flipH = !(d.clips[selClip!.id] as any).transform.flipH))}
        />
        <IconButton
          icon={<RotateCw size={15} />}
          title="Rotate 90°"
          disabled={!selClip || selClip.type === 'adjustment'}
          onClick={() => useProject.getState().edit('Rotate', (d) => void ((d.clips[selClip!.id] as any).transform.rotation = (((d.clips[selClip!.id] as any).transform.rotation + 90) % 360)))}
        />
        <IconButton icon={<Unlink size={15} />} title="Detach audio" disabled={selClip?.type !== 'media'} onClick={A.detachAudio} />
        <IconButton icon={<Group size={15} />} title="Group (Ctrl+G)" disabled={selection.length < 2} onClick={A.groupSelection} />
        <IconButton icon={<Ungroup size={15} />} title="Ungroup (Ctrl+Shift+G)" disabled={!selClip?.groupId && selection.length < 2} onClick={A.ungroupSelection} />
        <IconButton
          icon={<Bookmark size={15} />}
          title="Add marker (M)"
          onClick={() => useProject.getState().edit('Add marker', (d) => void d.markers.push({ id: uid('mk'), time, label: 'Marker', color: '#f59e0b' }))}
        />
        {canAddTransition && (
          <button className="ml-2 h-6 px-2 rounded bg-cyan/15 text-cyan text-[11px] hover:bg-cyan/25" onClick={() => A.applyTransition('dissolve', {})}>
            + Transition
          </button>
        )}
        <div className="flex-1" />
        <IconButton
          icon={<Magnet size={15} />}
          title={magnetMain ? 'Main track magnet: on — clips on the main track close up, no gaps' : 'Main track magnet: off — gaps allowed on the main track'}
          active={magnetMain}
          onClick={() => {
            useUI.setState({ magnetMain: !magnetMain })
            if (!magnetMain) useProject.getState().edit('Main track magnet', () => {}) // closes existing gaps
          }}
          data-testid="tl-magnet"
        />
        <IconButton icon={<SeparatorVertical size={15} />} title="Snapping (hold Alt to invert)" active={snapping} onClick={() => useUI.setState({ snapping: !snapping })} data-testid="tl-snap" />
        <div className="relative group">
          <IconButton icon={<Plus size={15} />} title="Add track" />
          <div className="absolute right-0 top-7 hidden group-hover:block z-30 w-40 py-1 rounded-lg bg-panel2 border border-line2 shadow-xl">
            {(['video', 'audio', 'text', 'effect'] as TrackKind[]).map((k) => (
              <button key={k} className="w-full text-left px-3 h-7 text-[12px] hover:bg-accent/30 capitalize" onClick={() => useProject.getState().edit('Add track', (d) => void ops.addTrack(d, k))}>
                {k} track
              </button>
            ))}
          </div>
        </div>
        <div className="w-px h-5 bg-line mx-1" />
        <IconButton icon={<ZoomOut size={15} />} title="Zoom out (-)" onClick={() => setZoom(zoom / 1.4)} />
        <input
          type="range"
          className="slider w-28"
          min={0}
          max={100}
          value={(Math.log(zoom / 2) / Math.log(600)) * 100}
          style={{ ['--fill' as any]: `${(Math.log(zoom / 2) / Math.log(600)) * 100}%` }}
          onChange={(e) => setZoom(2 * Math.pow(600, Number(e.target.value) / 100))}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <IconButton icon={<ZoomIn size={15} />} title="Zoom in (+)" onClick={() => setZoom(zoom * 1.4)} />
        <IconButton icon={<Maximize2 size={14} />} title="Fit timeline (Shift+Z)" onClick={fit} />
      </div>

      {/* tracks */}
      <div
        ref={scrollRef}
        className="relative flex-1 min-h-0 overflow-auto"
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault()
            setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX)
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={(e) => void onDrop(e)}
        onContextMenu={onContextMenu}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="relative" style={{ width: HEADER_W + contentW, height: Math.max(totalH + 60, view.height) }}>
          {/* ruler */}
          <div className="sticky top-0 z-30 flex border-b border-line bg-panel2" style={{ height: RULER_H }}>
            <div className="sticky left-0 z-10 shrink-0 bg-panel2 border-r border-line flex items-center px-2 text-[10px] text-faint" style={{ width: HEADER_W }}>
              {project.tracks.length} tracks
            </div>
            <div
              className="sticky cursor-pointer"
              style={{ left: HEADER_W, width: view.width - HEADER_W }}
              data-testid="ruler"
              onPointerDown={(e) => {
                ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
                dragRef.current = { kind: 'scrub' }
                player.seek(xToTime(e.clientX))
              }}
              onPointerMove={(e) => dragRef.current?.kind === 'scrub' && player.seek(xToTime(e.clientX))}
              onPointerUp={() => (dragRef.current = null)}
            >
              <Ruler zoom={zoom} scrollLeft={view.left} width={Math.max(1, view.width - HEADER_W)} fps={fps} markers={project.markers} />
            </div>
          </div>

          {/* rows */}
          {rows.map(({ track, h }) => (
            <div key={track.id} className={cx('flex', drag?.kind === 'track' && project.tracks[drag.targetIndex]?.id === track.id && 'outline outline-1 outline-accent')}>
              <TrackHeader
                track={track}
                height={h}
                isMain={track.id === main?.id}
                onGrip={(e) => {
                  e.stopPropagation()
                  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
                  const d: Drag = { kind: 'track', trackId: track.id, y0: e.clientY, targetIndex: project.tracks.findIndex((t) => t.id === track.id) }
                  dragRef.current = d
                  setDrag(d)
                }}
              />
              <div
                className={cx('relative border-b border-line/70', track.id === main?.id ? 'bg-panel2/70' : 'bg-bg/40', hoverTrack === track.id && 'bg-panel3/30', track.locked && 'opacity-60')}
                style={{ width: contentW, height: h }}
                data-lane={track.id}
                onPointerDown={onLanePointerDown}
              >
                {Object.values(project.clips)
                  .filter((c) => c.trackId === track.id && visible(c))
                  .map((c) => (
                    <div key={c.id} className="absolute" style={{ top: 3, left: 0, height: h - 6 }}>
                      <ClipView
                        clip={c}
                        media={c.type === 'media' ? project.media.find((m) => m.id === c.mediaId) : undefined}
                        track={track}
                        zoom={zoom}
                        height={h - 6}
                        selected={sel.has(c.id)}
                        hasTransitionIn={project.transitions.some((x) => x.toClipId === c.id)}
                        hasTransitionOut={project.transitions.some((x) => x.fromClipId === c.id)}
                      />
                    </div>
                  ))}
                {/* keyframe drag targets for the selected clip */}
                {selClip?.trackId === track.id &&
                  [...new Set(Object.values(selClip.keyframes).flatMap((l) => l.map((k) => Math.round(k.t * 1000) / 1000)))].map((t) => (
                    <div
                      key={t}
                      className="absolute w-3 h-3 -ml-1.5 cursor-ew-resize z-20"
                      title="Drag to retime keyframe"
                      style={{ left: (selClip.start + t) * zoom, bottom: 2 }}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        ;(e.currentTarget.parentElement as HTMLElement).setPointerCapture(e.pointerId)
                        useProject.getState().begin('Move keyframe')
                        const d: Drag = { kind: 'kf', clipId: selClip.id, t0: t, x0: e.clientX }
                        dragRef.current = d
                        setDrag(d)
                      }}
                    />
                  ))}
                {/* transitions */}
                {project.transitions
                  .filter((x) => x.trackId === track.id && project.clips[x.fromClipId])
                  .map((x) => {
                    const cut = clipEnd(project.clips[x.fromClipId])
                    return (
                      <button
                        key={x.id}
                        data-testid="transition-badge"
                        title={`Transition: ${x.type} (${x.duration.toFixed(2)}s)`}
                        className={cx(
                          'absolute z-20 top-1/2 -translate-y-1/2 h-5 rounded-full border text-[9px] flex items-center justify-center',
                          selectedTransition === x.id ? 'bg-cyan text-black border-white' : 'bg-black/70 text-cyan border-cyan/60'
                        )}
                        style={{ left: (cut - x.duration / 2) * zoom, width: Math.max(18, x.duration * zoom) }}
                        onPointerDown={(e) => {
                          e.stopPropagation()
                          useUI.setState({ selectedTransition: x.id, selection: [], inspectorTab: 'transition' })
                        }}
                      >
                        ⧓
                      </button>
                    )
                  })}
              </div>
            </div>
          ))}
          {/* empty area below tracks also accepts clicks */}
          <div
            className="flex"
            style={{ height: 60 }}
            onPointerDown={onLanePointerDown}
          >
            <div className="sticky left-0 bg-panel border-r border-line" style={{ width: HEADER_W }} />
          </div>

          {/* playhead */}
          <div className="absolute top-0 bottom-0 w-px bg-white z-40 pointer-events-none" style={{ left: HEADER_W + time * zoom }}>
            <div className="absolute -left-[5px] top-0 w-[11px] h-3 bg-white" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 50%, 50% 100%, 0 50%)' }} />
          </div>
          {snapLine !== null && <div className="absolute top-0 bottom-0 w-px bg-yellow-300 z-40 pointer-events-none" style={{ left: HEADER_W + snapLine * zoom }} />}
          {marquee && (
            <div
              className="absolute z-40 border border-accent bg-accent/15 pointer-events-none"
              style={{ left: Math.min(marquee.x0, marquee.x1), top: Math.min(marquee.y0, marquee.y1), width: Math.abs(marquee.x1 - marquee.x0), height: Math.abs(marquee.y1 - marquee.y0) }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
