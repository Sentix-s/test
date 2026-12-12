/** Global keyboard shortcuts. Ignored while typing in inputs. */
import { uid } from '@shared/id'
import { clipEnd, projectDuration } from '@shared/timeline/query'
import { useEffect } from 'react'
import { player } from '../engine/player'
import { getProject, useProject } from '../store/project'
import { useUI } from '../store/ui'
import * as A from './actions'

function typing(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  if (!t) return false
  const tag = t.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable
}

function cuts(): number[] {
  const p = getProject()
  const s = new Set<number>([0])
  for (const c of Object.values(p.clips)) {
    s.add(c.start)
    s.add(clipEnd(c))
  }
  return [...s].sort((a, b) => a - b)
}

export function useShortcuts() {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (typing(e)) return
      const ui = useUI.getState()
      if (ui.dialog) return
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key
      const fps = getProject().settings.fps
      const run = (fn: () => void) => {
        e.preventDefault()
        fn()
      }
      if (ctrl) {
        switch (k.toLowerCase()) {
          case 'z':
            return run(() => (e.shiftKey ? useProject.getState().redo() : useProject.getState().undo()))
          case 'y':
            return run(() => useProject.getState().redo())
          case 's':
            return run(() => void A.saveProject(e.shiftKey))
          case 'o':
            return run(() => void A.openProject())
          case 'n':
            return run(() => ui.set({ dialog: 'projects' }))
          case 'e':
            return run(() => ui.set({ dialog: 'export' }))
          case 'i':
            return run(async () => {
              const paths = await window.api.openMediaDialog()
              if (paths.length) await A.importFiles(paths)
            })
          case 'k':
            return run(() => ui.set({ dialog: 'shortcuts' }))
          case 'b':
            return run(A.splitAtPlayhead)
          case 'c':
            return run(A.copySelection)
          case 'x':
            return run(A.cutSelection)
          case 'v':
            return run(A.paste)
          case 'd':
            return run(A.duplicateSelection)
          case 'a':
            return run(A.selectAll)
          case 'g':
            return run(() => (e.shiftKey ? A.ungroupSelection() : A.groupSelection()))
        }
        return
      }
      if (e.altKey) return
      switch (k) {
        case ' ':
          return run(() => player.toggle())
        case 'k':
        case 'K':
          return run(() => player.pause())
        case 'j':
        case 'J':
          return run(() => player.seek(Math.max(0, ui.time - 1)))
        case 'l':
        case 'L':
          return run(() => player.seek(Math.min(projectDuration(getProject()), ui.time + 1)))
        case 'ArrowLeft':
          return run(() => player.seek(Math.max(0, Math.round((ui.time - (e.shiftKey ? 1 : 1 / fps)) * fps) / fps)))
        case 'ArrowRight':
          return run(() => player.seek(Math.round((ui.time + (e.shiftKey ? 1 : 1 / fps)) * fps) / fps))
        case 'ArrowUp':
          return run(() => {
            const c = cuts().filter((t) => t < ui.time - 1e-4)
            player.seek(c.length ? c[c.length - 1] : 0)
          })
        case 'ArrowDown':
          return run(() => {
            const c = cuts().find((t) => t > ui.time + 1e-4)
            if (c !== undefined) player.seek(c)
          })
        case 'Home':
          return run(() => player.seek(0))
        case 'End':
          return run(() => player.seek(projectDuration(getProject())))
        case 'Delete':
        case 'Backspace':
          return run(() => {
            if (ui.selectedTransition && !ui.selection.length) {
              useProject.getState().edit('Remove transition', (d) => void (d.transitions = d.transitions.filter((t) => t.id !== ui.selectedTransition)))
              ui.set({ selectedTransition: null })
            } else A.deleteSelection(e.shiftKey)
          })
        case 's':
        case 'S':
          return run(A.splitAtPlayhead)
        case 'q':
        case 'Q':
          return run(() => A.trimToPlayhead('start'))
        case 'w':
        case 'W':
          return run(() => A.trimToPlayhead('end'))
        case 'i':
        case 'I':
          return run(() => ui.set({ rangeIn: ui.time, rangeOut: ui.rangeOut !== null && ui.rangeOut > ui.time ? ui.rangeOut : null }))
        case 'o':
        case 'O':
          return run(() => ui.set({ rangeOut: ui.time, rangeIn: ui.rangeIn !== null && ui.rangeIn < ui.time ? ui.rangeIn : null }))
        case 'x':
        case 'X':
          return run(() => ui.set({ rangeIn: null, rangeOut: null }))
        case 'm':
        case 'M':
          return run(() => useProject.getState().edit('Add marker', (d) => void d.markers.push({ id: uid('mk'), time: ui.time, label: 'Marker', color: '#f59e0b' })))
        case 'n':
        case 'N':
          return run(() => ui.set({ snapping: !ui.snapping }))
        case 'f':
        case 'F':
          return run(A.freezeFrame)
        case '+':
        case '=':
          return run(() => window.dispatchEvent(new CustomEvent('kadr:zoom', { detail: 1.25 })))
        case '-':
        case '_':
          return run(() => window.dispatchEvent(new CustomEvent('kadr:zoom', { detail: 0.8 })))
        case 'Z':
          if (e.shiftKey) return run(() => window.dispatchEvent(new Event('kadr:fit')))
          return
        case 'Escape':
          return run(() => ui.set({ selection: [], selectedTransition: null }))
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
}
