/** Modal dialogs: projects / welcome, project settings, history, shortcuts, AI settings. */
import { ASPECT_PRESETS } from '@shared/project/defaults'
import type { AiSettings, RecentProject, RecoveryInfo } from '@shared/ipc'
import { Clock, Copy, FolderOpen, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { newProjectAction, openProject } from '../../lib/actions'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { Button, ColorInput, cx, Empty, Field, Modal, NumberField, Select, Toggle } from '../ui/kit'
import { ExportDialog } from './ExportDialog'

export const recovery = { items: [] as RecoveryInfo[] }

function ago(t: number) {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(t).toLocaleDateString()
}

// ------------------------------------------------------------------ projects

function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const [recent, setRecent] = useState<RecentProject[]>([])
  const [rec, setRec] = useState<RecoveryInfo[]>(recovery.items)
  const [aspect, setAspect] = useState(ASPECT_PRESETS[0].label)
  const [fps, setFps] = useState(30)
  const [name, setName] = useState('Untitled project')
  const refresh = () => void window.api.recentProjects().then(setRecent)
  useEffect(refresh, [])

  const create = () => {
    const a = ASPECT_PRESETS.find((x) => x.label === aspect)!
    void newProjectAction({ width: a.width, height: a.height, fps, aspect: a.label }, name.trim() || 'Untitled project')
  }

  return (
    <Modal title="Projects" onClose={onClose} width={860} testId="dlg-projects">
      <div className="grid grid-cols-[1fr_300px] min-h-[420px]">
        <div className="p-4 border-r border-line space-y-4">
          {rec.length > 0 && (
            <div className="rounded-lg border border-warn/50 bg-warn/10 p-3" data-testid="recovery">
              <div className="text-[12px] font-semibold text-warn mb-1">Recovered after an unexpected exit</div>
              <div className="text-[11px] text-dim mb-2">These projects had unsaved changes. Restore them or discard the backups.</div>
              {rec.map((r) => (
                <div key={r.projectId} className="flex items-center gap-2 py-1">
                  <span className="flex-1 text-[12px] truncate">
                    {r.name} <span className="text-faint">· {ago(r.savedAt)}</span>
                  </span>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      const p = await window.api.recover(r)
                      useProject.getState().load(p, r.path, true)
                      recovery.items = recovery.items.filter((x) => x !== r)
                      useUI.getState().set({ dialog: null, time: 0, selection: [] })
                      useUI.getState().toast(`Restored "${r.name}" — save it to keep the changes.`, 'success')
                    }}
                  >
                    <RotateCcw size={12} /> Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await window.api.discardAutosave(r.projectId)
                      recovery.items = recovery.items.filter((x) => x !== r)
                      setRec(recovery.items)
                    }}
                  >
                    Discard
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between">
            <div className="text-[12px] font-semibold">Recent projects</div>
            <Button size="sm" onClick={() => void openProject()}>
              <FolderOpen size={12} /> Open…
            </Button>
          </div>
          {recent.length === 0 ? (
            <Empty>No recent projects.</Empty>
          ) : (
            <div className="space-y-1 max-h-[340px] overflow-y-auto" data-testid="recent-list">
              {recent.map((r) => (
                <div key={r.path} className="group flex items-center gap-2 px-2 h-10 rounded hover:bg-panel3 cursor-pointer" onClick={() => void openProject(r.path)}>
                  <Clock size={13} className="text-faint" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[12px] truncate">{r.name}</div>
                    <div className="text-[10px] text-faint truncate">{r.path}</div>
                  </div>
                  <span className="text-[10.5px] text-faint">{ago(r.updatedAt)}</span>
                  <button
                    className="opacity-0 group-hover:opacity-100 text-faint hover:text-text"
                    title="Duplicate project"
                    onClick={async (e) => {
                      e.stopPropagation()
                      const p = await window.api.duplicateProject(r.path)
                      if (p) {
                        refresh()
                        useUI.getState().toast('Project duplicated', 'success')
                      }
                    }}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    className="opacity-0 group-hover:opacity-100 text-faint hover:text-err"
                    title="Remove from list (the file is kept)"
                    onClick={async (e) => {
                      e.stopPropagation()
                      await window.api.forgetRecent(r.path)
                      refresh()
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="p-4 space-y-3">
          <div className="text-[12px] font-semibold">New project</div>
          <Field label="Name">
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full h-8 px-2 rounded bg-panel3 border border-line focus:border-accent outline-none text-[12px]" onKeyDown={(e) => e.stopPropagation()} data-testid="new-name" />
          </Field>
          <div className="grid grid-cols-3 gap-1.5">
            {ASPECT_PRESETS.map((a) => (
              <button
                key={a.label}
                onClick={() => setAspect(a.label)}
                className={cx('rounded-md border p-2 flex flex-col items-center gap-1', aspect === a.label ? 'border-accent bg-accent/10' : 'border-line hover:border-line2')}
                title={a.hint}
                data-testid={`aspect-${a.label}`}
              >
                <div className="border-2 border-dim rounded-sm" style={{ width: (a.width / Math.max(a.width, a.height)) * 34, height: (a.height / Math.max(a.width, a.height)) * 34 }} />
                <span className="text-[11px]">{a.label}</span>
              </button>
            ))}
          </div>
          <div className="text-[10.5px] text-faint">{ASPECT_PRESETS.find((a) => a.label === aspect)?.hint}</div>
          <Field label="Frame rate">
            <Select value={fps} onChange={setFps} options={[24, 25, 30, 50, 60].map((v) => ({ value: v, label: `${v} fps` }))} />
          </Field>
          <Button variant="primary" className="w-full" onClick={create} data-testid="btn-create-project">
            <Plus size={14} /> Create project
          </Button>
          <div className="text-[10.5px] text-faint leading-snug">The first video you add can set the resolution and frame rate automatically when the timeline is empty.</div>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ project settings

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useProject((x) => x.project.settings)
  const [w, setW] = useState(s.width)
  const [h, setH] = useState(s.height)
  const [fps, setFps] = useState(s.fps)
  const [sr, setSr] = useState(s.sampleRate)
  const [bg, setBg] = useState(s.background)
  const useProxies = useUI((u) => u.useProxies)
  const lowPower = useUI((u) => u.lowPower)
  const [cacheMsg, setCacheMsg] = useState('')
  const apply = () => {
    const even = (n: number) => Math.max(16, Math.round(n / 2) * 2)
    useProject.getState().edit('Project settings', (d) => {
      d.settings.width = even(w)
      d.settings.height = even(h)
      d.settings.fps = fps
      d.settings.sampleRate = sr
      d.settings.background = bg
      const a = ASPECT_PRESETS.find((x) => Math.abs(x.width / x.height - w / h) < 0.01)
      d.settings.aspect = a?.label ?? 'Custom'
    })
    onClose()
  }
  return (
    <Modal
      title="Project settings"
      onClose={onClose}
      width={520}
      testId="dlg-settings"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={apply} data-testid="settings-apply">
            Apply
          </Button>
        </>
      }
    >
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {ASPECT_PRESETS.map((a) => (
            <Button
              key={a.label}
              size="sm"
              variant={Math.abs(a.width / a.height - w / h) < 0.01 ? 'primary' : 'default'}
              onClick={() => {
                // keep the current short side
                const short = Math.min(w, h)
                if (a.width >= a.height) {
                  setH(short)
                  setW(Math.round((short * a.width) / a.height / 2) * 2)
                } else {
                  setW(short)
                  setH(Math.round((short * a.height) / a.width / 2) * 2)
                }
              }}
            >
              {a.label}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Width">
            <NumberField value={w} onChange={setW} min={16} max={7680} step={2} unit="px" width={90} />
          </Field>
          <Field label="Height">
            <NumberField value={h} onChange={setH} min={16} max={7680} step={2} unit="px" width={90} />
          </Field>
          <Field label="Frame rate">
            <Select value={fps} onChange={setFps} options={[23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120].map((v) => ({ value: v, label: `${v} fps` }))} />
          </Field>
          <Field label="Audio sample rate">
            <Select value={sr} onChange={setSr} options={[44100, 48000].map((v) => ({ value: v, label: `${v} Hz` }))} />
          </Field>
          <Field label="Background">
            <ColorInput value={bg} onChange={setBg} />
          </Field>
        </div>
        <div className="border-t border-line pt-3 space-y-2">
          <div className="text-[12px] font-semibold">Performance</div>
          <Toggle checked={useProxies} onChange={(v) => useUI.getState().set({ useProxies: v })} label="Use proxy files in the preview (export always uses originals)" />
          <Toggle checked={lowPower} onChange={(v) => useUI.getState().set({ lowPower: v })} label="Resource saver: skip the heaviest effects in the preview" />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={async () => {
                await window.api.clearCache()
                setCacheMsg('Cache cleared (thumbnails, waveforms and proxies will be rebuilt).')
              }}
            >
              <Trash2 size={12} /> Clear media cache
            </Button>
            <span className="text-[10.5px] text-faint">{cacheMsg}</span>
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ history

function HistoryDialog({ onClose }: { onClose: () => void }) {
  const past = useProject((s) => s.past)
  const future = useProject((s) => s.future)
  const current = useProject((s) => s.currentLabel)
  const items = [...past.map((p) => ({ label: p.label, at: p.at })), { label: current, at: Date.now() }, ...future.map((f) => ({ label: f.label, at: f.at }))]
  return (
    <Modal title="History" onClose={onClose} width={380} testId="dlg-history">
      <div className="p-2 max-h-[60vh] overflow-y-auto">
        {items.map((it, i) => (
          <button
            key={i}
            onClick={() => useProject.getState().jumpTo(i)}
            className={cx('w-full text-left px-3 h-8 rounded text-[12px] flex items-center', i === past.length ? 'bg-accent/20 text-text' : i > past.length ? 'text-faint hover:bg-panel3' : 'hover:bg-panel3')}
          >
            <span className="w-6 text-faint tabular-nums text-[10.5px]">{i}</span>
            {it.label}
          </button>
        ))}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ shortcuts

export const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / pause'],
  ['J / K / L', 'Back 1 s / pause / forward 1 s'],
  ['← / →', 'Previous / next frame (Shift: 1 second)'],
  ['Home / End', 'Go to start / end'],
  ['↑ / ↓', 'Previous / next cut'],
  ['Ctrl+B or S', 'Split at playhead'],
  ['Q / W', 'Trim start / end to playhead'],
  ['Delete', 'Delete selection'],
  ['Shift+Delete', 'Ripple delete'],
  ['Ctrl+C / Ctrl+X / Ctrl+V', 'Copy / cut / paste at playhead'],
  ['Ctrl+D', 'Duplicate'],
  ['Ctrl+G / Ctrl+Shift+G', 'Group / ungroup'],
  ['Ctrl+A', 'Select all'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'],
  ['Ctrl+S / Ctrl+Shift+S', 'Save / save as'],
  ['Ctrl+O / Ctrl+N', 'Open / projects'],
  ['Ctrl+I', 'Import media'],
  ['Ctrl+E', 'Export'],
  ['I / O', 'Set range in / out'],
  ['M', 'Add marker'],
  ['N', 'Toggle snapping'],
  ['+ / −', 'Zoom timeline'],
  ['Shift+Z', 'Fit timeline'],
  ['F', 'Freeze frame'],
  ['Ctrl+K', 'Keyboard shortcuts']
]

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} width={520} testId="dlg-shortcuts">
      <div className="p-4 grid grid-cols-[170px_1fr] gap-y-1.5 text-[12px]">
        {SHORTCUTS.map(([k, d]) => (
          <div key={k} className="contents">
            <span>
              {k.split(' / ').map((x, i) => (
                <span key={i}>
                  {i > 0 && <span className="text-faint"> / </span>}
                  <kbd className="px-1.5 py-0.5 rounded bg-panel3 border border-line text-[11px]">{x}</kbd>
                </span>
              ))}
            </span>
            <span className="text-dim">{d}</span>
          </div>
        ))}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ AI settings

function AiSettingsDialog({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<AiSettings | null>(null)
  const [llmKey, setLlmKey] = useState('')
  const [sttKey, setSttKey] = useState('')
  const [test, setTest] = useState('')
  const [models, setModels] = useState(0)
  useEffect(() => {
    void window.api.aiSettings().then(setS)
    void window.api.modelsSize().then(setModels)
  }, [])
  if (!s) return null
  const save = async () => {
    await window.api.setAiSettings({
      llmBaseUrl: s.llmBaseUrl,
      llmModel: s.llmModel,
      sttProvider: s.sttProvider,
      sttBaseUrl: s.sttBaseUrl,
      ...(llmKey ? { llmKey } : {}),
      ...(sttKey ? { sttKey } : {})
    })
    onClose()
  }
  const input = (value: string, onChange: (v: string) => void, placeholder?: string, type = 'text', testId?: string) => (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.stopPropagation()}
      className="w-full h-8 px-2 rounded bg-panel3 border border-line focus:border-accent outline-none text-[12px]"
      data-testid={testId}
    />
  )
  return (
    <Modal
      title="AI settings"
      onClose={onClose}
      width={560}
      testId="dlg-ai"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()} data-testid="ai-save">
            Save
          </Button>
        </>
      }
    >
      <div className="p-4 space-y-4 text-[12px]">
        <div className="space-y-2">
          <div className="font-semibold">Language model (titles, descriptions)</div>
          <div className="text-[11px] text-faint">Any OpenAI-compatible endpoint: a local server such as Ollama or LM Studio (no key, stays on your computer), or a cloud provider with your own key.</div>
          <Field label="Base URL">{input(s.llmBaseUrl, (v) => setS({ ...s, llmBaseUrl: v }), 'http://localhost:11434/v1')}</Field>
          <Field label="Model">{input(s.llmModel, (v) => setS({ ...s, llmModel: v }), 'qwen3:8b')}</Field>
          <Field label={`API key ${s.hasLlmKey ? '(saved — leave empty to keep)' : '(optional)'}`}>{input(llmKey, setLlmKey, s.hasLlmKey ? '••••••••' : 'sk-…', 'password')}</Field>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={async () => {
                setTest('Testing…')
                try {
                  await window.api.setAiSettings({ llmBaseUrl: s.llmBaseUrl, llmModel: s.llmModel, ...(llmKey ? { llmKey } : {}) })
                  const r = await window.api.chat([{ role: 'user', content: 'Reply with the single word: ok' }])
                  setTest(`✓ Connected: "${r.trim().slice(0, 40)}"`)
                } catch (e: any) {
                  setTest(`✗ ${String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`)
                }
              }}
            >
              Test connection
            </Button>
            <span className="text-[11px] text-dim truncate">{test}</span>
          </div>
          {s.hasLlmKey && (
            <Button size="sm" variant="ghost" onClick={async () => { await window.api.setAiSettings({ llmKey: null }); setS({ ...s, hasLlmKey: false }) }}>
              Remove saved key
            </Button>
          )}
        </div>
        <div className="space-y-2 border-t border-line pt-3">
          <div className="font-semibold">Speech recognition</div>
          <Field label="Default engine">
            <Select
              value={s.sttProvider}
              onChange={(v) => setS({ ...s, sttProvider: v })}
              options={[
                { value: 'local', label: 'Local Whisper (offline after first download)' },
                { value: 'openai', label: 'OpenAI-compatible API (Whisper)' }
              ]}
            />
          </Field>
          <Field label="API base URL">{input(s.sttBaseUrl, (v) => setS({ ...s, sttBaseUrl: v }), 'https://api.openai.com/v1')}</Field>
          <Field label={`API key ${s.hasSttKey ? '(saved — leave empty to keep)' : ''}`}>{input(sttKey, setSttKey, s.hasSttKey ? '••••••••' : 'sk-…', 'password')}</Field>
          {s.hasSttKey && (
            <Button size="sm" variant="ghost" onClick={async () => { await window.api.setAiSettings({ sttKey: null }); setS({ ...s, hasSttKey: false }) }}>
              Remove saved key
            </Button>
          )}
          <div className="text-[11px] text-faint">Keys are encrypted with the operating system's credential store and never shown again.</div>
        </div>
        <div className="space-y-2 border-t border-line pt-3">
          <div className="font-semibold">Downloaded models</div>
          <div className="flex items-center gap-2">
            <span className="text-dim">{(models / 1e6).toFixed(0)} MB on disk</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await window.api.clearModels()
                setModels(0)
              }}
            >
              Delete models
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

export function DialogHost() {
  const dialog = useUI((s) => s.dialog)
  const close = () => useUI.getState().set({ dialog: null })
  switch (dialog) {
    case 'projects':
      return <ProjectsDialog onClose={close} />
    case 'settings':
      return <SettingsDialog onClose={close} />
    case 'history':
      return <HistoryDialog onClose={close} />
    case 'shortcuts':
      return <ShortcutsDialog onClose={close} />
    case 'ai-settings':
      return <AiSettingsDialog onClose={close} />
    case 'export':
      return <ExportDialog onClose={close} />
    default:
      return null
  }
}
