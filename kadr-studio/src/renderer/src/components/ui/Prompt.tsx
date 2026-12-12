/** In-app text prompt (window.prompt is not available in Electron). */
import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { Button, Modal } from './kit'

interface PromptState {
  req: { title: string; value: string; resolve: (v: string | null) => void } | null
}
const usePrompt = create<PromptState>(() => ({ req: null }))

export function askText(title: string, value = ''): Promise<string | null> {
  return new Promise((resolve) => usePrompt.setState({ req: { title, value, resolve } }))
}

export function PromptHost() {
  const req = usePrompt((s) => s.req)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (req) setTimeout(() => ref.current?.select(), 0)
  }, [req])
  if (!req) return null
  const done = (v: string | null) => {
    usePrompt.setState({ req: null })
    req.resolve(v)
  }
  return (
    <Modal
      title={req.title}
      onClose={() => done(null)}
      width={380}
      footer={
        <>
          <Button variant="ghost" onClick={() => done(null)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => done(ref.current!.value.trim() || null)} data-testid="prompt-ok">
            OK
          </Button>
        </>
      }
    >
      <div className="p-4">
      <input
        ref={ref}
        defaultValue={req.value}
        autoFocus
        className="w-full h-8 px-2 rounded bg-panel3 border border-line focus:border-accent outline-none text-[12px]"
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') done((e.target as HTMLInputElement).value.trim() || null)
          if (e.key === 'Escape') done(null)
        }}
        data-testid="prompt-input"
      />
      </div>
    </Modal>
  )
}
