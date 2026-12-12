/** Toasts and the background jobs panel. */
import { CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react'
import { cancelJob } from '../lib/jobs'
import { useUI } from '../store/ui'
import { cx } from './ui/kit'

export function Toasts() {
  const toasts = useUI((s) => s.toasts)
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col items-center gap-2 pointer-events-none" data-testid="toasts">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cx(
            'pointer-events-auto max-w-[560px] px-3 py-2 rounded-lg shadow-xl border text-[12px] flex items-start gap-2 bg-panel2',
            t.kind === 'error' ? 'border-err/60' : t.kind === 'success' ? 'border-ok/50' : 'border-line2'
          )}
          data-testid={`toast-${t.kind}`}
        >
          {t.kind === 'error' ? <XCircle size={14} className="text-err shrink-0 mt-px" /> : t.kind === 'success' ? <CheckCircle2 size={14} className="text-ok shrink-0 mt-px" /> : <Info size={14} className="text-cyan shrink-0 mt-px" />}
          <span className="whitespace-pre-wrap">{t.text}</span>
          <button className="text-faint hover:text-text ml-1" onClick={() => useUI.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) }))}>
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}

export function JobsPanel() {
  const jobs = useUI((s) => s.jobs)
  if (!jobs.length) return null
  return (
    <div className="fixed right-3 bottom-3 z-[55] w-72 rounded-lg border border-line2 bg-panel2 shadow-2xl p-2 space-y-2" data-testid="jobs">
      {jobs.map((j) => (
        <div key={j.id} className="text-[11.5px]">
          <div className="flex items-center gap-1.5">
            <Loader2 size={12} className="animate-spin text-accent shrink-0" />
            <span className="flex-1 truncate" title={j.label}>
              {j.label}
            </span>
            <span className="tabular-nums text-dim">{Math.round(j.progress * 100)}%</span>
            {j.cancellable && (
              <button className="text-faint hover:text-err" title="Cancel" onClick={() => cancelJob(j.id)}>
                <X size={12} />
              </button>
            )}
          </div>
          {j.stage && <div className="text-[10.5px] text-faint truncate pl-[18px]">{j.stage}</div>}
          <div className="h-1 mt-1 rounded bg-panel3 overflow-hidden">
            <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.max(2, j.progress * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}
