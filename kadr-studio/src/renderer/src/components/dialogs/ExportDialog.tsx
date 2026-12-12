import {
  CONTAINER_CODECS,
  defaultAudioCodec,
  dimsFor,
  HARDWARE_ENCODERS,
  PLATFORM_PRESETS,
  QUALITY_PRESETS,
  RESOLUTION_PRESETS,
  SOFTWARE_ENCODER,
  type Container,
  type ExportSettings,
  type VideoCodec
} from '@shared/export/presets'
import type { ExportProgress, HwInfo } from '@shared/ipc'
import { projectDuration } from '@shared/timeline/query'
import { Cpu, FolderOpen, Gauge, Play, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { getProject, useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { Button, cx, Field, fmtTime, Modal, NumberField, Select, SliderRow, Toggle } from '../ui/kit'

let hwCache: HwInfo | null = null

const CODEC_LABEL: Record<VideoCodec, string> = { h264: 'H.264 (AVC)', hevc: 'H.265 (HEVC)', vp9: 'VP9', av1: 'AV1', prores: 'Apple ProRes 422' }

function fmtEta(s?: number) {
  if (s === undefined || !Number.isFinite(s)) return '—'
  const m = Math.floor(s / 60)
  return m ? `${m} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useProject((s) => s.project)
  const rangeIn = useUI((s) => s.rangeIn)
  const rangeOut = useUI((s) => s.rangeOut)
  const duration = projectDuration(project)
  const [hw, setHw] = useState<HwInfo | null>(hwCache)
  const [short, setShort] = useState<number | 'project'>('project')
  const [s, setS] = useState<ExportSettings>(() => ({
    path: '',
    container: 'mp4',
    codec: 'h264',
    encoder: 'libx264',
    width: project.settings.width,
    height: project.settings.height,
    fps: project.settings.fps,
    rateControl: 'quality',
    quality: 82,
    bitrateKbps: 12000,
    audioCodec: 'aac',
    audioBitrateKbps: 256,
    sampleRate: 48000,
    range: null,
    hardware: true
  }))
  const [useRange, setUseRange] = useState(rangeIn !== null && rangeOut !== null && rangeOut > rangeIn)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [platform, setPlatform] = useState<string>('')

  useEffect(() => {
    if (!hwCache) void window.api.hwInfo().then((h) => setHw((hwCache = h)))
    void window.api.getSetting<Partial<ExportSettings> & { dir?: string }>('export', {}).then((saved) => {
      const dir = saved.dir
      setS((x) => ({ ...x, ...saved, width: x.width, height: x.height, fps: x.fps, range: null, path: dir ? `${dir}/${safeName(project.name)}.${saved.container ?? x.container}` : '' }))
    })
    return window.api.onExportProgress((p) => setProgress(p))
  }, [])

  const dims = useMemo(() => (short === 'project' ? { width: project.settings.width, height: project.settings.height } : dimsFor(project.settings.width, project.settings.height, short)), [short, project.settings])
  const hwEncoder = s.hardware ? HARDWARE_ENCODERS[s.codec].find((e) => hw?.available.includes(e)) : undefined
  const encoder = hwEncoder ?? SOFTWARE_ENCODER[s.codec]
  const range = useRange && rangeIn !== null && rangeOut !== null ? { start: rangeIn, end: rangeOut } : null
  const len = range ? range.end - range.start : duration
  const estMB = useMemo(() => {
    const px = dims.width * dims.height * s.fps
    const vk = s.codec === 'prores' ? px * 0.0055 : s.rateControl === 'bitrate' ? s.bitrateKbps : (px / (1920 * 1080 * 30)) * 9000 * Math.pow(2, (s.quality - 82) / 12) * (s.codec === 'h264' ? 1 : 0.65)
    const ak = s.audioCodec === 'none' ? 0 : s.audioCodec === 'pcm' ? 1536 : s.audioBitrateKbps
    return ((vk + ak) * len) / 8 / 1000
  }, [dims, s, len])

  const set = (p: Partial<ExportSettings>) => setS((x) => ({ ...x, ...p }))
  const setContainer = (c: Container) => {
    const codec = CONTAINER_CODECS[c].includes(s.codec) ? s.codec : CONTAINER_CODECS[c][0]
    const audioCodec = s.audioCodec === 'none' ? 'none' : c === 'webm' ? 'opus' : s.audioCodec === 'opus' && c !== 'mkv' ? defaultAudioCodec(c) : s.audioCodec
    set({ container: c, codec, audioCodec, path: s.path ? s.path.replace(/\.[^.\\/]+$/, `.${c}`) : '' })
  }

  const browse = async () => {
    const p = await window.api.saveFileDialog(`${safeName(project.name)}.${s.container}`, s.container, `${s.container.toUpperCase()} video`)
    if (p) set({ path: p })
  }

  const start = async () => {
    let path = s.path
    if (!path) {
      const p = await window.api.saveFileDialog(`${safeName(project.name)}.${s.container}`, s.container, `${s.container.toUpperCase()} video`)
      if (!p) return
      path = p
    }
    if (duration <= 0) return useUI.getState().toast('The timeline is empty.')
    const settings: ExportSettings = { ...s, path, encoder, width: dims.width, height: dims.height, range }
    const dir = path.replace(/[\\/][^\\/]+$/, '')
    void window.api.setSetting('export', { container: s.container, codec: s.codec, rateControl: s.rateControl, quality: s.quality, bitrateKbps: s.bitrateKbps, audioCodec: s.audioCodec, audioBitrateKbps: s.audioBitrateKbps, sampleRate: s.sampleRate, hardware: s.hardware, dir })
    setProgress({ progress: 0, stage: 'audio' })
    try {
      await window.api.startExport({ project: getProject(), settings })
    } catch (e: any) {
      setProgress({ progress: 0, stage: 'error', message: String(e?.message ?? e) })
    }
  }

  const running = progress && (progress.stage === 'audio' || progress.stage === 'video' || progress.stage === 'finalizing')

  if (progress) {
    return (
      <Modal title="Export" onClose={() => !running && onClose()} width={520} testId="dlg-export">
        <div className="p-5 space-y-4" data-testid="export-progress">
          <div className="text-[13px] font-medium">
            {progress.stage === 'audio' && 'Mixing audio…'}
            {progress.stage === 'video' && 'Rendering and encoding video…'}
            {progress.stage === 'finalizing' && 'Finalizing…'}
            {progress.stage === 'done' && 'Export complete'}
            {progress.stage === 'error' && 'Export failed'}
            {progress.stage === 'cancelled' && 'Export cancelled'}
          </div>
          <div className="h-2.5 rounded-full bg-panel3 overflow-hidden">
            <div className={cx('h-full transition-[width] duration-200', progress.stage === 'error' ? 'bg-err' : progress.stage === 'done' ? 'bg-ok' : 'bg-accent')} style={{ width: `${Math.round((progress.stage === 'done' ? 1 : progress.progress) * 100)}%` }} />
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11.5px] text-dim tabular-nums">
            <div>{Math.round((progress.stage === 'done' ? 1 : progress.progress) * 100)}%</div>
            <div>{progress.fps ? `${progress.fps.toFixed(1)} fps` : ''}</div>
            <div className="text-right">{running ? `ETA ${fmtEta(progress.etaSec)}` : ''}</div>
            {progress.totalFrames ? (
              <div className="col-span-3">
                Frame {progress.frame ?? 0} / {progress.totalFrames}
              </div>
            ) : null}
          </div>
          {progress.message && <div className={cx('text-[11.5px] whitespace-pre-wrap break-words max-h-40 overflow-y-auto', progress.stage === 'error' ? 'text-err' : 'text-dim')}>{progress.message}</div>}
          <div className="flex justify-end gap-2">
            {running ? (
              <Button variant="danger" onClick={() => void window.api.cancelExport()} data-testid="export-cancel">
                <X size={13} /> Cancel
              </Button>
            ) : (
              <>
                {progress.stage === 'done' && progress.outputPath && (
                  <Button onClick={() => void window.api.showItem(progress.outputPath!)}>
                    <FolderOpen size={13} /> Show in folder
                  </Button>
                )}
                <Button variant="ghost" onClick={() => setProgress(null)}>
                  Back to settings
                </Button>
                <Button variant="primary" onClick={onClose} data-testid="export-close">
                  Close
                </Button>
              </>
            )}
          </div>
        </div>
      </Modal>
    )
  }

  const aspectWarn = (() => {
    const pp = PLATFORM_PRESETS.find((x) => x.id === platform)
    if (!pp?.aspect) return null
    const want = pp.aspect[0] / pp.aspect[1]
    const have = project.settings.width / project.settings.height
    return Math.abs(want - have) > 0.02 ? `${pp.label} expects ${pp.aspect[0]}:${pp.aspect[1]}, but the project is ${project.settings.aspect}. Change it in Project settings (and use Smart reframe in AI tools) for a full-frame result.` : null
  })()

  return (
    <Modal
      title="Export"
      onClose={onClose}
      width={640}
      testId="dlg-export"
      footer={
        <>
          <span className="flex-1 text-[11px] text-dim">
            {dims.width}×{dims.height} · {s.fps} fps · {fmtTime(len, s.fps)} · ≈ {estMB < 1 ? estMB.toFixed(1) : Math.round(estMB)} MB
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void start()} disabled={duration <= 0} data-testid="export-start">
            <Play size={13} /> Export
          </Button>
        </>
      }
    >
      <div className="p-4 space-y-4 text-[12px]">
        <Field label="File">
          <div className="flex gap-1.5">
            <input
              value={s.path}
              onChange={(e) => set({ path: e.target.value })}
              placeholder="Choose where to save…"
              className="flex-1 h-8 px-2 rounded bg-panel3 border border-line focus:border-accent outline-none text-[12px]"
              onKeyDown={(e) => e.stopPropagation()}
              data-testid="export-path"
            />
            <Button onClick={() => void browse()}>
              <FolderOpen size={13} /> Browse
            </Button>
          </div>
        </Field>
        <div>
          <div className="text-[11px] text-dim mb-1.5">Preset</div>
          <div className="flex flex-wrap gap-1.5">
            {PLATFORM_PRESETS.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant={platform === p.id ? 'primary' : 'default'}
                onClick={() => {
                  setPlatform(p.id)
                  setContainer(p.container as Container)
                  set({
                    container: p.container as Container,
                    codec: p.codec as VideoCodec,
                    fps: p.fps || project.settings.fps,
                    audioCodec: p.container === 'mov' ? 'pcm' : 'aac',
                    rateControl: p.bitrateKbps ? 'bitrate' : 'quality',
                    bitrateKbps: p.bitrateKbps || s.bitrateKbps,
                    quality: 94
                  })
                  if (p.id !== 'master') setShort(1080)
                }}
              >
                {p.label}
              </Button>
            ))}
          </div>
          {aspectWarn && <div className="text-[11px] text-warn mt-1.5">{aspectWarn}</div>}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field stacked label="Resolution">
            <Select
              value={short}
              onChange={setShort}
              options={[{ value: 'project' as const, label: `Project (${project.settings.width}×${project.settings.height})` }, ...RESOLUTION_PRESETS.map((r) => ({ value: r.short, label: r.label }))]}
              testId="export-res"
            />
          </Field>
          <Field stacked label="Frame rate">
            <Select value={s.fps} onChange={(v) => set({ fps: v })} options={[...new Set([project.settings.fps, 24, 25, 30, 50, 60])].map((v) => ({ value: v, label: `${v} fps` }))} />
          </Field>
          <Field stacked label="Format">
            <Select value={s.container} onChange={setContainer} options={(['mp4', 'mov', 'mkv', 'webm'] as Container[]).map((c) => ({ value: c, label: c.toUpperCase() }))} testId="export-container" />
          </Field>
          <Field stacked label="Codec">
            <Select value={s.codec} onChange={(v) => set({ codec: v })} options={CONTAINER_CODECS[s.container].map((c) => ({ value: c, label: CODEC_LABEL[c] }))} testId="export-codec" />
          </Field>
          <Field stacked label="Rate control">
            <Select
              value={s.rateControl}
              onChange={(v) => set({ rateControl: v })}
              options={[
                { value: 'quality', label: 'Constant quality' },
                { value: 'bitrate', label: 'Target bitrate' }
              ]}
            />
          </Field>
          {s.rateControl === 'bitrate' ? (
            <Field stacked label="Video bitrate">
              <NumberField value={s.bitrateKbps} onChange={(v) => set({ bitrateKbps: Math.round(v) })} min={500} max={200000} step={500} unit="kbps" width={110} />
            </Field>
          ) : (
            <Field stacked label="Quality">
              <Select value={QUALITY_PRESETS.find((q) => q.quality === s.quality)?.id ?? 'custom'} onChange={(v) => v !== 'custom' && set({ quality: QUALITY_PRESETS.find((q) => q.id === v)!.quality })} options={[...QUALITY_PRESETS.map((q) => ({ value: q.id, label: q.label })), { value: 'custom', label: 'Custom' }]} />
            </Field>
          )}
        </div>
        {s.rateControl === 'quality' && <SliderRow label="Quality" value={s.quality} min={10} max={100} onChange={(v) => set({ quality: v })} def={82} />}
        <div className="grid grid-cols-3 gap-3">
          <Field stacked label="Audio">
            <Select
              value={s.audioCodec}
              onChange={(v) => set({ audioCodec: v })}
              options={[
                ...(s.container !== 'webm' ? [{ value: 'aac' as const, label: 'AAC' }] : []),
                ...(s.container === 'webm' || s.container === 'mkv' ? [{ value: 'opus' as const, label: 'Opus' }] : []),
                ...(s.container === 'mov' || s.container === 'mkv' ? [{ value: 'pcm' as const, label: 'PCM (lossless)' }] : []),
                { value: 'none' as const, label: 'No audio' }
              ]}
            />
          </Field>
          <Field stacked label="Audio bitrate">
            <Select value={s.audioBitrateKbps} onChange={(v) => set({ audioBitrateKbps: v })} options={[128, 192, 256, 320].map((v) => ({ value: v, label: `${v} kbps` }))} />
          </Field>
          <Field stacked label="Sample rate">
            <Select value={s.sampleRate} onChange={(v) => set({ sampleRate: v })} options={[44100, 48000].map((v) => ({ value: v, label: `${v} Hz` }))} />
          </Field>
        </div>
        <div className="flex items-center gap-4 flex-wrap">
          <Toggle checked={s.hardware} onChange={(v) => set({ hardware: v })} label="Hardware encoding" />
          <span className="text-[11px] text-dim flex items-center gap-1">
            {hwEncoder ? <Gauge size={12} className="text-ok" /> : <Cpu size={12} />}
            Encoder: <b className="text-text">{encoder}</b>
            {s.hardware && !hwEncoder && hw && ' (no compatible GPU encoder found — using CPU)'}
            {!hw && ' (detecting GPU encoders…)'}
          </span>
        </div>
        <Toggle checked={useRange} onChange={setUseRange} label={rangeIn !== null && rangeOut !== null ? `Export only the in/out range (${fmtTime(rangeIn, s.fps)} – ${fmtTime(rangeOut, s.fps)})` : 'Export only the in/out range (set it with I and O on the timeline)'} />
      </div>
    </Modal>
  )
}

function safeName(n: string) {
  return n.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'export'
}
