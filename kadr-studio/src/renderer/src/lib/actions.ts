/**
 * High-level editor commands used by the UI, menus and keyboard shortcuts.
 */
import { uid } from '@shared/id'
import { newAdjustmentClip, newMediaClip, newProject, newStickerClip, newTextClip } from '@shared/project/defaults'
import { sourceSpan, sourceTime } from '@shared/speed'
import * as ops from '@shared/timeline/ops'
import { clipEnd, clipsAt, mainTrack, mediaById, projectDuration, trackById } from '@shared/timeline/query'
import { templateStyle, type TextTemplate } from '@shared/text/presets'
import type { BakeOp } from '@shared/ipc'
import type { Clip, MediaClip, MediaItem, Project, TrackKind } from '@shared/types'
import { edit, getProject, useProject } from '../store/project'
import { useUI } from '../store/ui'
import { runJob } from './jobs'
import { mediaUrl } from './media-url'

const ui = () => useUI.getState()

// ------------------------------------------------------------------ media import

/** Can Chromium decode this file natively? (otherwise a proxy is required) */
function canPlay(path: string, kind: 'video' | 'audio'): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.createElement(kind)
    el.muted = true
    el.preload = 'metadata'
    const done = (ok: boolean) => {
      clearTimeout(timer)
      el.removeAttribute('src')
      el.load()
      resolve(ok)
    }
    const timer = setTimeout(() => done(false), 8000)
    el.onloadeddata = () => done(kind === 'audio' || (el as HTMLVideoElement).videoWidth > 0)
    el.onerror = () => done(false)
    el.preload = 'auto'
    el.src = mediaUrl(path)
  })
}

export async function importFiles(paths: string[], folderId: string | null = null): Promise<MediaItem[]> {
  const added: MediaItem[] = []
  for (const path of paths) {
    const existing = getProject().media.find((m) => m.path === path && !m.derivedFrom)
    if (existing) {
      added.push(existing)
      continue
    }
    try {
      const info = await window.api.probe(path)
      if (!info.hasVideo && !info.hasAudio) throw new Error('no audio or video streams')
      const name = await pathBase(path)
      const item: MediaItem = {
        id: uid('m'),
        kind: info.kind,
        name,
        path,
        size: info.size,
        mtimeMs: info.mtimeMs,
        duration: info.duration,
        width: info.width,
        height: info.height,
        fps: info.fps,
        hasAudio: info.hasAudio,
        hasVideo: info.hasVideo,
        hasAlpha: info.hasAlpha,
        videoCodec: info.videoCodec,
        audioCodec: info.audioCodec,
        sampleRate: info.sampleRate,
        channels: info.channels,
        rotation: info.rotation,
        folderId,
        proxyPath: null,
        needsProxy: false,
        derivedFrom: null,
        addedAt: Date.now()
      }
      if (item.kind !== 'image') {
        const ok = await canPlay(path, item.hasVideo ? 'video' : 'audio')
        if (!ok) item.needsProxy = true
      }
      edit(`Import ${name}`, (d) => {
        d.media.push(item)
      })
      added.push(item)
      if (item.needsProxy) void createProxy(item.id)
    } catch (e: any) {
      ui().toast(`Could not import ${path}: ${e?.message ?? e}`, 'error')
    }
  }
  return added
}

async function pathBase(p: string) {
  return p.split(/[\\/]/).pop() ?? p
}

export async function createProxy(mediaId: string) {
  const m = mediaById(getProject(), mediaId)
  if (!m || m.kind !== 'video') return
  const height = Math.min(720, m.height || 720)
  const proxy = await runJob(`Proxy: ${m.name}`, (jobId) => window.api.proxy(jobId, m.path, m.duration, height))
  if (proxy) {
    edit(`Proxy for ${m.name}`, (d) => {
      const x = d.media.find((y) => y.id === mediaId)
      if (x) x.proxyPath = proxy
    })
  }
}

export async function relinkMedia(mediaId: string) {
  const m = mediaById(getProject(), mediaId)
  if (!m) return
  const path = await window.api.locateFile(m.name)
  if (!path) return
  const info = await window.api.probe(path)
  edit(`Relink ${m.name}`, (d) => {
    const x = d.media.find((y) => y.id === mediaId)
    if (!x) return
    x.path = path
    x.missing = false
    x.size = info.size
    x.mtimeMs = info.mtimeMs
    x.duration = info.duration || x.duration
  })
}

export function removeMedia(mediaId: string) {
  edit('Remove media', (d) => {
    const ids = Object.values(d.clips).filter((c) => c.type === 'media' && c.mediaId === mediaId).map((c) => c.id)
    ops.deleteClips(d, ids)
    d.media = d.media.filter((m) => m.id !== mediaId)
  })
}

// ------------------------------------------------------------------ adding clips

export function addMediaToTimeline(mediaId: string, at?: number, trackId?: string) {
  const p = getProject()
  const m = mediaById(p, mediaId)
  if (!m) return
  let newId = ''
  edit(`Add ${m.name}`, (d) => {
    // First clip: adopt the media's resolution / frame rate for the project.
    if (Object.keys(d.clips).length === 0 && m.kind === 'video' && m.width && m.height) {
      d.settings.width = m.width % 2 ? m.width + 1 : m.width
      d.settings.height = m.height % 2 ? m.height + 1 : m.height
      d.settings.fps = Math.round(m.fps) === 0 ? 30 : Math.min(120, Math.round(m.fps * 100) / 100)
      const r = d.settings.width / d.settings.height
      d.settings.aspect = Math.abs(r - 16 / 9) < 0.02 ? '16:9' : Math.abs(r - 9 / 16) < 0.02 ? '9:16' : Math.abs(r - 1) < 0.02 ? '1:1' : 'Custom'
    }
    let target = trackId ? trackById(d, trackId) : undefined
    const kind: TrackKind = m.kind === 'audio' || !m.hasVideo ? 'audio' : 'video'
    if (!target || target.kind !== kind) {
      target = kind === 'audio' ? d.tracks.find((t) => t.kind === 'audio' && !t.locked) : mainTrack(d)
      if (!target) target = ops.addTrack(d, kind)
    }
    const main = mainTrack(d)
    let start = at
    if (start === undefined) {
      // append to the main track, or at the playhead for other tracks
      start = target.id === main?.id ? Math.max(0, ...Object.values(d.clips).filter((c) => c.trackId === target!.id).map(clipEnd)) : ui().time
    }
    const clip = newMediaClip(m, target.id, start)
    ops.insertClip(d, clip, { ripple: target.id === main?.id })
    newId = clip.id
  })
  if (newId) ui().select([newId])
}

export function addText(template?: TextTemplate, at?: number) {
  let id = ''
  edit('Add text', (d) => {
    let t = d.tracks.find((x) => x.kind === 'text' && !x.locked)
    if (!t) t = ops.addTrack(d, 'text')
    const clip = newTextClip(t.id, at ?? ui().time, template?.text ?? 'Your text', 4, template ? templateStyle(template) : undefined)
    if (template?.animation) clip.animation = { in: null, out: null, loop: null, ...template.animation }
    if (template?.y) clip.transform.y = template.y * d.settings.height
    if (template?.category === 'Captions') clip.wordAnimation = template.id === 'cap-karaoke' ? 'highlight' : 'none'
    clip.trackId = ops.findFreeTrack(d, 'text', clip.start, clip.duration, new Set(), t.id).id
    ops.insertClip(d, clip)
    id = clip.id
  })
  ui().select([id])
}

export function addSticker(stickerId: string, at?: number) {
  let id = ''
  edit('Add sticker', (d) => {
    const start = at ?? ui().time
    const tr = ops.findFreeTrack(d, 'text', start, 3)
    const clip = newStickerClip(tr.id, start, stickerId)
    ops.insertClip(d, clip)
    id = clip.id
  })
  ui().select([id])
}

/** Apply an effect to the selected visual clips, or add an effect clip on an effects track. */
export function addEffect(type: string, params: Record<string, number>, asLayer = false) {
  const sel = ui().selection.map((id) => getProject().clips[id]).filter((c) => c && c.type !== 'adjustment' && 'effects' in c)
  if (!asLayer && sel.length) {
    edit('Add effect', (d) => {
      for (const c of sel) {
        const dc = d.clips[c.id] as any
        dc.effects.push({ id: uid('e'), type, enabled: true, params: { ...params } })
      }
    })
    ui().set({ inspectorTab: 'effects' })
    return
  }
  let id = ''
  edit('Add effect layer', (d) => {
    const start = ui().time
    const tr = ops.findFreeTrack(d, 'effect', start, 3)
    const clip = newAdjustmentClip(tr.id, start, 3)
    clip.effects.push({ id: uid('e'), type, enabled: true, params: { ...params } })
    clip.name = type
    ops.insertClip(d, clip)
    id = clip.id
  })
  ui().select([id])
  ui().set({ inspectorTab: 'effects' })
}

export function applyFilter(presetId: string, asLayer = false) {
  const sel = ui().selection.map((id) => getProject().clips[id]).filter((c) => c && 'filter' in c)
  if (!asLayer && sel.length) {
    edit('Apply filter', (d) => {
      for (const c of sel) (d.clips[c.id] as any).filter = { presetId, intensity: 1 }
    })
    return
  }
  let id = ''
  edit('Add filter layer', (d) => {
    const start = ui().time
    const tr = ops.findFreeTrack(d, 'effect', start, 5)
    const clip = newAdjustmentClip(tr.id, start, 5)
    clip.filter = { presetId, intensity: 1 }
    clip.name = presetId
    ops.insertClip(d, clip)
    id = clip.id
  })
  ui().select([id])
}

export function applyTransition(type: string, params: Record<string, number>) {
  const p = getProject()
  // a selected clip, else the cut nearest to the playhead on the main track
  let fromId: string | null = null
  const sel = ui().selection[0]
  if (sel && p.clips[sel]) {
    const { right, left } = ops.adjacentPair(p, sel)
    if (right) fromId = sel
    else if (left) fromId = left.id
  }
  if (!fromId) {
    const t = ui().time
    let best = Number.POSITIVE_INFINITY
    for (const c of Object.values(p.clips)) {
      const { right } = ops.adjacentPair(p, c.id)
      if (!right) continue
      const d = Math.abs(clipEnd(c) - t)
      if (d < best) {
        best = d
        fromId = c.id
      }
    }
  }
  if (!fromId) {
    ui().toast('Place two clips next to each other on a track to add a transition between them.', 'info')
    return
  }
  edit('Add transition', (d) => {
    const tr = ops.setTransition(d, fromId!, type, 0.8, params)
    if (tr) useUI.setState({ selectedTransition: tr.id, selection: [] })
  })
}

// ------------------------------------------------------------------ editing

export function splitAtPlayhead() {
  const t = ui().time
  const sel = ui().selection
  const p = getProject()
  const under = clipsAt(p, t).filter((c) => !trackById(p, c.trackId)?.locked)
  const targets = sel.length ? under.filter((c) => sel.includes(c.id)) : under
  if (!targets.length) return
  edit('Split', (d) => {
    ops.splitAt(d, t, targets.map((c) => c.id))
  })
}

export function deleteSelection(ripple = false) {
  const { selection, selectedTransition } = ui()
  if (selectedTransition) {
    edit('Delete transition', (d) => ops.removeTransition(d, selectedTransition))
    ui().set({ selectedTransition: null })
    return
  }
  if (!selection.length) return
  edit(ripple ? 'Ripple delete' : 'Delete', (d) => ops.deleteClips(d, ops.expandGroups(d, selection), ripple))
  ui().select([])
}

export function duplicateSelection() {
  const sel = ui().selection
  if (!sel.length) return
  let ids: string[] = []
  edit('Duplicate', (d) => {
    ids = ops.duplicateClips(d, ops.expandGroups(d, sel))
  })
  ui().select(ids)
}

export function copySelection() {
  const p = getProject()
  const ids = ops.expandGroups(p, ui().selection)
  ui().set({ clipboard: ids.map((id) => p.clips[id]).filter(Boolean) })
}

export function cutSelection() {
  copySelection()
  deleteSelection()
}

export function paste() {
  const clips = ui().clipboard
  if (!clips.length) return
  let ids: string[] = []
  edit('Paste', (d) => {
    ids = ops.pasteClips(d, clips, ui().time)
  })
  ui().select(ids)
}

export function groupSelection() {
  if (ui().selection.length < 2) return
  edit('Group', (d) => void ops.groupClips(d, ui().selection))
}

export function ungroupSelection() {
  edit('Ungroup', (d) => ops.ungroupClips(d, ui().selection))
}

export function freezeFrame() {
  const p = getProject()
  const t = ui().time
  const c = (ui().selection.map((id) => p.clips[id]).find((x) => x?.type === 'media') ??
    clipsAt(p, t).find((x) => x.type === 'media' && trackById(p, x.trackId)?.kind === 'video')) as MediaClip | undefined
  if (!c) return ui().toast('Select a video clip under the playhead to freeze a frame.')
  let id: string | null = null
  edit('Freeze frame', (d) => {
    id = ops.freezeFrame(d, c.id, Math.min(Math.max(t, c.start), clipEnd(c) - 0.01))
  })
  if (id) ui().select([id])
}

export function detachAudio() {
  const p = getProject()
  const ids = ui().selection.filter((id) => p.clips[id]?.type === 'media')
  if (!ids.length) return
  edit('Detach audio', (d) => {
    for (const id of ids) ops.detachAudio(d, id)
  })
}

export function selectAll() {
  ui().select(Object.keys(getProject().clips))
}

export function trimToPlayhead(side: 'start' | 'end') {
  const t = ui().time
  const p = getProject()
  const ids = ui().selection.length ? ui().selection : clipsAt(p, t).map((c) => c.id)
  edit(side === 'start' ? 'Trim start' : 'Trim end', (d) => {
    for (const id of ids) {
      const c = d.clips[id]
      if (!c || t <= c.start || t >= clipEnd(c)) continue
      if (side === 'start') ops.trimStart(d, id, t)
      else ops.trimEnd(d, id, t)
    }
  })
}

// ------------------------------------------------------------------ baked operations

/** Run an FFmpeg operation on a clip's used source range and swap the clip's source to the result. */
export async function bakeClip(clipId: string, bake: BakeOp, label: string) {
  const p = getProject()
  const c = p.clips[clipId]
  if (!c || c.type !== 'media') return
  const m = mediaById(p, c.mediaId)
  if (!m) return
  if (m.kind === 'image') return ui().toast('This operation needs a video or audio clip.')
  const handle = 0
  const start = Math.max(0, c.in - handle)
  const span = Math.min(m.duration - start, sourceSpan(c) + handle * 2)
  const res = await runJob(`${label}: ${c.name}`, (jobId) =>
    window.api.bake({ jobId, mediaPath: m.path, hasAudio: m.hasAudio, hasVideo: m.hasVideo, start, duration: span, bake })
  )
  if (!res) return
  const item = await derivedMedia(m, res.path, label.toLowerCase(), bake.op)
  edit(label, (d) => {
    d.media.push(item)
    const dc = d.clips[clipId] as MediaClip
    if (!dc) return
    const oldIn = dc.in
    dc.mediaId = item.id
    // The baked file covers exactly the clip's source range, so it starts at 0
    // (for reverse the range is mirrored, which also starts at 0).
    dc.in = bake.op === 'reverse' ? 0 : Math.max(0, oldIn - start)
    dc.name = item.name
  })
}

/** Media item for a file generated from `m` (bake, AI matte, upscale...). */
export async function derivedMedia(m: MediaItem, path: string, suffix: string, operation: string): Promise<MediaItem> {
  const info = await window.api.probe(path)
  return {
    ...m,
    id: uid('m'),
    kind: info.kind,
    name: `${m.name} (${suffix})`,
    path,
    size: info.size,
    mtimeMs: info.mtimeMs,
    duration: info.duration,
    width: info.width || m.width,
    height: info.height || m.height,
    fps: info.fps || m.fps,
    hasAudio: info.hasAudio,
    hasVideo: info.hasVideo,
    hasAlpha: info.hasAlpha,
    proxyPath: null,
    needsProxy: false,
    derivedFrom: { mediaId: m.id, operation },
    addedAt: Date.now()
  }
}

export async function reverseClip(clipId: string) {
  await bakeClip(clipId, { op: 'reverse' }, 'Reverse')
}

// ------------------------------------------------------------------ project files

export async function saveProject(saveAs = false): Promise<boolean> {
  const st = useProject.getState()
  let path = st.path
  if (!path || saveAs) {
    path = await window.api.saveProjectDialog(st.project.name)
    if (!path) return false
    const name = path.split(/[\\/]/).pop()!.replace(/\.kadr$/i, '')
    if (st.project.name === 'Untitled project' || saveAs) useProject.getState().live((d) => void (d.name = name))
  }
  await window.api.saveProject(useProject.getState().project, path)
  useProject.getState().markSaved(path)
  ui().toast('Project saved', 'success')
  return true
}

/** Ask to save unsaved changes. Returns false if the user cancelled. */
export async function confirmDiscard(): Promise<boolean> {
  const st = useProject.getState()
  if (!st.dirty || Object.keys(st.project.clips).length === 0) return true
  const r = await window.api.message({
    type: 'question',
    title: 'Unsaved changes',
    message: `Save changes to "${st.project.name}"?`,
    buttons: ['Save', "Don't save", 'Cancel'],
    cancelId: 2,
    defaultId: 0
  })
  if (r === 2) return false
  if (r === 0) return saveProject()
  await window.api.discardAutosave(st.project.id)
  return true
}

export async function openProject(path?: string) {
  if (!(await confirmDiscard())) return
  const p = path ?? (await window.api.openProjectDialog())
  if (!p) return
  try {
    const project = await window.api.openProject(p)
    useProject.getState().load(project, p)
    ui().set({ time: 0, selection: [], dialog: null })
    const missing = project.media.filter((m) => m.missing)
    if (missing.length) ui().toast(`${missing.length} media file(s) are missing — use "Relink" in the Media panel.`, 'error')
  } catch (e: any) {
    ui().toast(`Could not open project: ${e?.message ?? e}`, 'error')
  }
}

export async function newProjectAction(settings?: Partial<Project['settings']>, name?: string) {
  if (!(await confirmDiscard())) return
  useProject.getState().load(newProject(name ?? 'Untitled project', settings ?? {}), null)
  ui().set({ time: 0, selection: [], dialog: null })
}

export function timelineEnd() {
  return projectDuration(getProject())
}

export { sourceTime }
