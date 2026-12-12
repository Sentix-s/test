/** User presets (filters and text styles) stored in the app database. */
import { presetFromColor, type FilterPreset } from '@shared/filters/presets'
import { uid } from '@shared/id'
import type { ColorAdjust, TextStyle } from '@shared/types'
import { create } from 'zustand'
import { setUserFilters } from '../engine/color'

export interface TextPreset {
  id: string
  name: string
  style: TextStyle
}

interface PresetState {
  filters: FilterPreset[]
  texts: TextPreset[]
  load: () => Promise<void>
  saveFilter: (name: string, color: ColorAdjust) => Promise<FilterPreset>
  saveText: (name: string, style: TextStyle) => Promise<void>
  remove: (id: string) => Promise<void>
}

export const usePresets = create<PresetState>((set, get) => ({
  filters: [],
  texts: [],
  load: async () => {
    const [f, t] = await Promise.all([window.api.listPresets('filter'), window.api.listPresets('text')])
    const filters: FilterPreset[] = []
    for (const row of f) {
      try {
        filters.push({ ...(JSON.parse(row.data) as FilterPreset), id: row.id, name: row.name, user: true })
      } catch {
        /* skip corrupt rows */
      }
    }
    const texts: TextPreset[] = []
    for (const row of t) {
      try {
        texts.push({ id: row.id, name: row.name, style: JSON.parse(row.data) })
      } catch {
        /* skip */
      }
    }
    setUserFilters(filters)
    set({ filters, texts })
  },
  saveFilter: async (name, color) => {
    const preset = { ...presetFromColor(uid('uf'), name, color), user: true }
    await window.api.savePreset({ id: preset.id, kind: 'filter', name, data: JSON.stringify(preset), createdAt: Date.now() })
    const filters = [...get().filters, preset]
    setUserFilters(filters)
    set({ filters })
    return preset
  },
  saveText: async (name, style) => {
    const id = uid('ut')
    await window.api.savePreset({ id, kind: 'text', name, data: JSON.stringify(style), createdAt: Date.now() })
    set({ texts: [...get().texts, { id, name, style }] })
  },
  remove: async (id) => {
    await window.api.deletePreset(id)
    const filters = get().filters.filter((f) => f.id !== id)
    setUserFilters(filters)
    set({ filters, texts: get().texts.filter((t) => t.id !== id) })
  }
}))
