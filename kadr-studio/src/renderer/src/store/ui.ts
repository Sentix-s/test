import { create } from 'zustand'
import type { Clip } from '@shared/types'

export type LeftTab = 'media' | 'audio' | 'text' | 'stickers' | 'effects' | 'transitions' | 'filters' | 'captions' | 'ai'
export type PreviewQuality = 1 | 0.5 | 0.25

export interface Job {
  id: string
  label: string
  progress: number
  stage?: string
  cancellable: boolean
  error?: string
}

interface UIState {
  time: number
  playing: boolean
  selection: string[]
  selectedTransition: string | null
  leftTab: LeftTab
  inspectorTab: string
  /** Timeline zoom in px per second. */
  zoom: number
  scrollX: number
  snapping: boolean
  /** Main track magnet: the main track never has gaps (clips close up after every edit). */
  magnetMain: boolean
  quality: PreviewQuality
  lowPower: boolean
  useProxies: boolean
  loop: boolean
  clipboard: Clip[]
  jobs: Job[]
  toasts: { id: number; text: string; kind: 'info' | 'error' | 'success' }[]
  /** Region in/out for range export / loop */
  rangeIn: number | null
  rangeOut: number | null
  previewZoom: number // 0 = fit
  showSafeZones: boolean
  dialog: null | 'export' | 'settings' | 'projects' | 'shortcuts' | 'history' | 'ai-settings'
  masterVolume: number

  set: (p: Partial<UIState>) => void
  select: (ids: string[], additive?: boolean) => void
  setTime: (t: number) => void
  addJob: (j: Job) => void
  updateJob: (id: string, p: Partial<Job>) => void
  removeJob: (id: string) => void
  toast: (text: string, kind?: 'info' | 'error' | 'success') => void
}

let toastId = 0

export const useUI = create<UIState>((set, get) => ({
  time: 0,
  playing: false,
  selection: [],
  selectedTransition: null,
  leftTab: 'media',
  inspectorTab: 'video',
  zoom: 60,
  scrollX: 0,
  snapping: true,
  magnetMain: true,
  quality: 0.5,
  lowPower: false,
  useProxies: false,
  loop: false,
  clipboard: [],
  jobs: [],
  toasts: [],
  rangeIn: null,
  rangeOut: null,
  previewZoom: 0,
  showSafeZones: false,
  dialog: null,
  masterVolume: 1,

  set: (p) => set(p),
  select: (ids, additive = false) => {
    if (additive) {
      const cur = new Set(get().selection)
      for (const id of ids) {
        if (cur.has(id)) cur.delete(id)
        else cur.add(id)
      }
      set({ selection: [...cur], selectedTransition: null })
    } else set({ selection: ids, selectedTransition: null })
  },
  setTime: (t) => set({ time: Math.max(0, t) }),
  addJob: (j) => set((s) => ({ jobs: [...s.jobs.filter((x) => x.id !== j.id), j] })),
  updateJob: (id, p) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...p } : j)) })),
  removeJob: (id) => set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) })),
  toast: (text, kind = 'info') => {
    const id = ++toastId
    set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 7000 : 3500)
  }
}))
