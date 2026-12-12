import { useEffect } from 'react'
import { create } from 'zustand'

export interface MenuItem {
  label: string
  shortcut?: string
  onClick?: () => void
  disabled?: boolean
  danger?: boolean
  separator?: boolean
}

interface MenuState {
  x: number
  y: number
  items: MenuItem[] | null
  open: (x: number, y: number, items: MenuItem[]) => void
  close: () => void
}

export const useContextMenu = create<MenuState>((set) => ({
  x: 0,
  y: 0,
  items: null,
  open: (x, y, items) => set({ x, y, items }),
  close: () => set({ items: null })
}))

export function ContextMenuHost() {
  const { x, y, items, close } = useContextMenu()
  useEffect(() => {
    if (!items) return
    const h = () => close()
    window.addEventListener('pointerdown', h)
    window.addEventListener('blur', h)
    return () => {
      window.removeEventListener('pointerdown', h)
      window.removeEventListener('blur', h)
    }
  }, [items, close])
  if (!items) return null
  const h = items.length * 26
  const top = Math.min(y, window.innerHeight - h - 10)
  const left = Math.min(x, window.innerWidth - 230)
  return (
    <div data-testid="context-menu" className="fixed z-[60] w-[220px] py-1 rounded-lg bg-panel2 border border-line2 shadow-2xl" style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
      {items.map((it, i) =>
        it.separator ? (
          <div key={i} className="h-px bg-line my-1" />
        ) : (
          <button
            key={i}
            disabled={it.disabled}
            className={`w-full flex items-center h-[26px] px-3 text-left text-[12px] hover:bg-accent/30 disabled:opacity-35 disabled:hover:bg-transparent ${it.danger ? 'text-err' : ''}`}
            onClick={() => {
              close()
              it.onClick?.()
            }}
          >
            <span className="flex-1">{it.label}</span>
            {it.shortcut && <span className="text-faint text-[10px]">{it.shortcut}</span>}
          </button>
        )
      )}
    </div>
  )
}
