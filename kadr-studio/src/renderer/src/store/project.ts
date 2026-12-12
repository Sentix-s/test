/**
 * Project store: the single source of truth for the document, with
 * undo/redo history (immutable snapshots with structural sharing via immer).
 * Continuous gestures (dragging, slider scrubbing) are coalesced into one
 * history entry with begin()/commit().
 */
import { produce, setAutoFreeze } from 'immer'
import { create } from 'zustand'
import { newProject } from '@shared/project/defaults'
import type { Project } from '@shared/types'

setAutoFreeze(true)

const MAX_HISTORY = 200

export interface HistoryEntry {
  project: Project
  label: string
  at: number
}

interface ProjectState {
  project: Project
  path: string | null
  dirty: boolean
  past: HistoryEntry[]
  future: HistoryEntry[]
  /** Label of the change that produced the current state. */
  currentLabel: string
  /** Snapshot taken at gesture start (null when no gesture). */
  gesture: { base: Project; label: string } | null
  /** Bumped on every change; cheap dependency for effects. */
  version: number

  edit: (label: string, recipe: (draft: Project) => void) => void
  /** Apply without creating a history entry (inside a gesture). */
  live: (recipe: (draft: Project) => void) => void
  /** Inside a gesture: recompute the project from the gesture's base state. */
  fromBase: (recipe: (draft: Project) => void) => void
  begin: (label: string) => void
  commit: () => void
  cancelGesture: () => void
  undo: () => void
  redo: () => void
  jumpTo: (index: number) => void
  load: (project: Project, path: string | null, dirty?: boolean) => void
  markSaved: (path: string) => void
}

/**
 * Invariants applied after every committed edit (e.g. the magnetic main track).
 * Not applied to live gesture frames, so a drag can pass through gaps freely.
 */
let normalizer: ((d: Project) => void) | null = null
export function setEditNormalizer(fn: ((d: Project) => void) | null) {
  normalizer = fn
}

export const useProject = create<ProjectState>((set, get) => ({
  project: newProject(),
  path: null,
  dirty: false,
  past: [],
  future: [],
  currentLabel: 'New project',
  gesture: null,
  version: 0,

  edit: (label, recipe) => {
    const s = get()
    if (s.gesture) {
      s.live(recipe)
      return
    }
    const next = produce(s.project, (d) => {
      recipe(d)
      normalizer?.(d)
      d.updatedAt = Date.now()
    })
    if (next === s.project) return
    const past = [...s.past, { project: s.project, label: s.currentLabel, at: Date.now() }].slice(-MAX_HISTORY)
    set({ project: next, past, future: [], dirty: true, currentLabel: label, version: s.version + 1 })
  },

  live: (recipe) => {
    const s = get()
    const next = produce(s.project, recipe)
    if (next !== s.project) set({ project: next, dirty: true, version: s.version + 1 })
  },

  fromBase: (recipe) => {
    const s = get()
    if (!s.gesture) return s.live(recipe)
    const next = produce(s.gesture.base, recipe)
    set({ project: next, dirty: true, version: s.version + 1 })
  },

  begin: (label) => {
    const s = get()
    if (s.gesture) return
    set({ gesture: { base: s.project, label } })
  },

  commit: () => {
    const s = get()
    if (!s.gesture) return
    const { base, label } = s.gesture
    if (base === s.project) {
      set({ gesture: null })
      return
    }
    const past = [...s.past, { project: base, label: s.currentLabel, at: Date.now() }].slice(-MAX_HISTORY)
    const project = produce(s.project, (d) => {
      normalizer?.(d)
      d.updatedAt = Date.now()
    })
    set({ gesture: null, past, future: [], currentLabel: label, project, version: s.version + 1 })
  },

  cancelGesture: () => {
    const s = get()
    if (!s.gesture) return
    set({ project: s.gesture.base, gesture: null, version: s.version + 1 })
  },

  undo: () => {
    const s = get()
    if (s.gesture || !s.past.length) return
    const prev = s.past[s.past.length - 1]
    set({
      project: prev.project,
      past: s.past.slice(0, -1),
      future: [{ project: s.project, label: s.currentLabel, at: Date.now() }, ...s.future],
      currentLabel: prev.label,
      dirty: true,
      version: s.version + 1
    })
  },

  redo: () => {
    const s = get()
    if (s.gesture || !s.future.length) return
    const next = s.future[0]
    set({
      project: next.project,
      future: s.future.slice(1),
      past: [...s.past, { project: s.project, label: s.currentLabel, at: Date.now() }],
      currentLabel: next.label,
      dirty: true,
      version: s.version + 1
    })
  },

  /** Jump to a history position: index into past (0..past.length-1) or past.length = current. */
  jumpTo: (index) => {
    const s = get()
    const n = s.past.length
    if (index === n) return
    if (index < n) {
      const times = n - index
      for (let i = 0; i < times; i++) get().undo()
    } else {
      const times = index - n
      for (let i = 0; i < times; i++) get().redo()
    }
  },

  load: (project, path, dirty = false) =>
    set((s) => ({ project, path, dirty, past: [], future: [], currentLabel: 'Opened project', gesture: null, version: s.version + 1 })),

  markSaved: (path) => set({ path, dirty: false })
}))

export const getProject = () => useProject.getState().project
export const edit = (label: string, recipe: (d: Project) => void) => useProject.getState().edit(label, recipe)
