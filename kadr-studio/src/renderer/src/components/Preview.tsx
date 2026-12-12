import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Maximize, Pause, Play, Repeat, SkipBack, SkipForward, StepBack, StepForward, Grid3x3, Volume2, VolumeX } from 'lucide-react'
import { hasKeyframes, upsertKeyframe, setStaticParam, param } from '@shared/keyframes'
import { projectDuration, clipEnd } from '@shared/timeline/query'
import type { VisualClip } from '@shared/types'
import { player, type LayerBox } from '../engine/player'
import { useProject } from '../store/project'
import { useUI } from '../store/ui'
import { cx, fmtTime, IconButton, Select } from './ui/kit'

function Gizmo({ scale, offsetX, offsetY }: { scale: number; offsetX: number; offsetY: number }) {
  const project = useProject((s) => s.project)
  const selection = useUI((s) => s.selection)
  const time = useUI((s) => s.time)
  const playing = useUI((s) => s.playing)
  const clip = selection.length === 1 ? (project.clips[selection[0]] as VisualClip | undefined) : undefined
  if (!clip || clip.type === ('adjustment' as any) || playing) return null
  if (time < clip.start || time >= clipEnd(clip)) return null
  const track = project.tracks.find((t) => t.id === clip.trackId)
  if (!track || track.kind === 'audio' || track.locked) return null
  const box: LayerBox | null = player.layerBox(project, clip, time)
  if (!box) return null
  const local = time - clip.start

  const setParams = (vals: Record<string, number>) => {
    useProject.getState().live((d) => {
      const c = d.clips[clip.id]
      if (!c) return
      for (const [path, v] of Object.entries(vals)) {
        if (hasKeyframes(c, path)) upsertKeyframe(c.keyframes, path, local, v)
        else setStaticParam(c, path, v)
      }
    })
  }

  const startDrag = (e: React.PointerEvent, mode: 'move' | 'scale' | 'rotate') => {
    e.stopPropagation()
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    useProject.getState().begin(mode === 'move' ? 'Move' : mode === 'scale' ? 'Scale' : 'Rotate')
    const sx = e.clientX
    const sy = e.clientY
    const x0 = param(clip, 'transform.x', local)
    const y0 = param(clip, 'transform.y', local)
    const s0 = param(clip, 'transform.scale', local)
    const r0 = param(clip, 'transform.rotation', local)
    const rect = (el.closest('[data-gizmo-root]') as HTMLElement).getBoundingClientRect()
    const cxScreen = rect.left + offsetX + box.cx * scale
    const cyScreen = rect.top + offsetY + box.cy * scale
    const d0 = Math.hypot(sx - cxScreen, sy - cyScreen)
    const a0 = Math.atan2(sy - cyScreen, sx - cxScreen)
    const W = project.settings.width
    const H = project.settings.height
    const move = (ev: PointerEvent) => {
      if (mode === 'move') {
        let nx = x0 + (ev.clientX - sx) / scale
        let ny = y0 + (ev.clientY - sy) / scale
        // snap to centre / edges
        const th = 8 / scale
        if (Math.abs(nx) < th) nx = 0
        if (Math.abs(ny) < th) ny = 0
        const hw = box.w / 2
        const hh = box.h / 2
        if (Math.abs(nx - hw + W / 2) < th) nx = hw - W / 2
        if (Math.abs(nx + hw - W / 2) < th) nx = W / 2 - hw
        if (Math.abs(ny - hh + H / 2) < th) ny = hh - H / 2
        if (Math.abs(ny + hh - H / 2) < th) ny = H / 2 - hh
        setParams({ 'transform.x': Math.round(nx), 'transform.y': Math.round(ny) })
      } else if (mode === 'scale') {
        const d = Math.hypot(ev.clientX - cxScreen, ev.clientY - cyScreen)
        setParams({ 'transform.scale': Math.max(0.01, Math.round(s0 * (d / Math.max(1, d0)) * 1000) / 1000) })
      } else {
        const a = Math.atan2(ev.clientY - cyScreen, ev.clientX - cxScreen)
        let r = r0 + ((a - a0) * 180) / Math.PI
        if (ev.shiftKey) r = Math.round(r / 15) * 15
        else for (const snap of [-180, -90, 0, 90, 180]) if (Math.abs(r - snap) < 3) r = snap
        setParams({ 'transform.rotation': Math.round(r * 10) / 10 })
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      useProject.getState().commit()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const w = Math.abs(box.w * scale)
  const h = Math.abs(box.h * scale)
  const handle = 'absolute w-2.5 h-2.5 bg-white border border-accent rounded-sm'
  return (
    <div
      data-testid="gizmo"
      className="absolute border border-cyan/90 cursor-move"
      style={{
        left: offsetX + box.cx * scale - w / 2,
        top: offsetY + box.cy * scale - h / 2,
        width: w,
        height: h,
        transform: `rotate(${box.rotation}deg)`
      }}
      onPointerDown={(e) => startDrag(e, 'move')}
    >
      {(['-left-1.5 -top-1.5 cursor-nwse-resize', '-right-1.5 -top-1.5 cursor-nesw-resize', '-left-1.5 -bottom-1.5 cursor-nesw-resize', '-right-1.5 -bottom-1.5 cursor-nwse-resize'] as const).map((pos) => (
        <div key={pos} className={cx(handle, pos)} onPointerDown={(e) => startDrag(e, 'scale')} />
      ))}
      <div className="absolute left-1/2 -top-6 w-px h-5 bg-cyan/80" />
      <div className="absolute left-1/2 -top-8 -ml-1.5 w-3 h-3 rounded-full bg-white border border-accent cursor-grab" title="Rotate (Shift = 15° steps)" onPointerDown={(e) => startDrag(e, 'rotate')} />
    </div>
  )
}

export function Preview() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 640, h: 360 })
  const settings = useProject((s) => s.project.settings)
  const duration = useProject((s) => projectDuration(s.project))
  const { time, playing, quality, loop, showSafeZones, masterVolume, lowPower } = useUI()
  const set = useUI((s) => s.set)
  const [stats, setStats] = useState({ fps: 0, ms: 0 })

  useEffect(() => {
    if (canvasRef.current) player.attach(canvasRef.current)
    let last = 0
    player.onStats = (s) => {
      const now = performance.now()
      if (now - last > 500) {
        last = now
        setStats(s)
      }
    }
  }, [])

  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const ar = settings.width / settings.height
  const pad = 16
  let dispW = size.w - pad * 2
  let dispH = dispW / ar
  if (dispH > size.h - pad * 2) {
    dispH = size.h - pad * 2
    dispW = dispH * ar
  }
  dispW = Math.max(10, dispW)
  dispH = Math.max(10, dispH)
  const offX = (size.w - dispW) / 2
  const offY = (size.h - dispH) / 2
  const scale = dispW / settings.width
  const fps = settings.fps

  const step = (frames: number) => player.seek(Math.max(0, Math.round((time + frames / fps) * fps) / fps))

  return (
    <div className="flex flex-col h-full min-w-0 bg-bg">
      <div ref={wrapRef} data-gizmo-root className="relative flex-1 min-h-0 overflow-hidden" onPointerDown={() => useUI.getState().select([])}>
        <canvas
          ref={canvasRef}
          data-testid="preview-canvas"
          className="absolute shadow-lg"
          style={{ left: offX, top: offY, width: dispW, height: dispH, background: '#000' }}
        />
        {player.error && (
          <div className="absolute inset-0 flex items-center justify-center text-err text-[12px] p-6 text-center">
            GPU rendering unavailable: {player.error}
          </div>
        )}
        {showSafeZones && (
          <div className="absolute pointer-events-none" style={{ left: offX, top: offY, width: dispW, height: dispH }}>
            <div className="absolute border border-dashed border-white/40" style={{ inset: '5%' }} />
            <div className="absolute border border-dashed border-yellow-300/50" style={{ inset: '10%' }} />
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/20" />
            <div className="absolute top-1/2 left-0 right-0 h-px bg-white/20" />
          </div>
        )}
        <Gizmo scale={scale} offsetX={offX} offsetY={offY} />
      </div>
      <div className="h-10 shrink-0 flex items-center px-3 gap-1 border-t border-line">
        <div className="text-[11px] tabular-nums w-[150px]" data-testid="timecode">
          <span className="text-cyan">{fmtTime(time, fps)}</span>
          <span className="text-faint"> / {fmtTime(duration, fps)}</span>
        </div>
        <div className="flex-1 flex items-center justify-center gap-0.5">
          <IconButton icon={<SkipBack size={15} />} title="Go to start (Home)" onClick={() => player.seek(0)} />
          <IconButton icon={<StepBack size={15} />} title="Previous frame (←)" onClick={() => step(-1)} />
          <IconButton
            icon={playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            title="Play / Pause (Space)"
            size={34}
            className="text-text"
            onClick={() => player.toggle()}
            data-testid="btn-play"
          />
          <IconButton icon={<StepForward size={15} />} title="Next frame (→)" onClick={() => step(1)} />
          <IconButton icon={<SkipForward size={15} />} title="Go to end (End)" onClick={() => player.seek(duration)} />
          <IconButton icon={<Repeat size={14} />} title="Loop playback" active={loop} onClick={() => set({ loop: !loop })} />
        </div>
        <div className="flex items-center gap-1 w-[340px] justify-end">
          <span className="text-[10px] text-faint tabular-nums w-[70px] text-right" title="Preview frames per second / render time">
            {stats.fps} fps · {stats.ms.toFixed(1)}ms
          </span>
          <IconButton
            icon={masterVolume > 0 ? <Volume2 size={14} /> : <VolumeX size={14} />}
            title="Mute preview"
            onClick={() => set({ masterVolume: masterVolume > 0 ? 0 : 1 })}
          />
          <IconButton icon={<Grid3x3 size={14} />} title="Safe zones / guides" active={showSafeZones} onClick={() => set({ showSafeZones: !showSafeZones })} />
          <Select
            testId="quality-select"
            value={quality}
            onChange={(v) => set({ quality: v })}
            options={[
              { value: 1, label: 'Full' },
              { value: 0.5, label: '1/2' },
              { value: 0.25, label: '1/4' }
            ]}
          />
          <IconButton icon={<span className="text-[9px] font-bold">ECO</span>} title="Resource saver: lower preview resolution, skip heaviest effects" active={lowPower} onClick={() => set({ lowPower: !lowPower })} />
          <IconButton
            icon={<Maximize size={14} />}
            title="Fullscreen preview"
            onClick={() => {
              const el = wrapRef.current?.parentElement
              if (el) void (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen())
            }}
          />
        </div>
      </div>
    </div>
  )
}
