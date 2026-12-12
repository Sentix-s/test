/** Captions panel (speech recognition, editing, SRT) and the AI tools panel. */
import { templateStyle, TEXT_TEMPLATES } from '@shared/text/presets'
import * as ops from '@shared/timeline/ops'
import { clipEnd } from '@shared/timeline/query'
import type { AiSettings } from '@shared/ipc'
import type { TextClip } from '@shared/types'
import { Captions, Copy, Crop, Download, Film, Mic2, Move, Scissors, Sparkles, Star, Upload, UserRoundX, Volume2, VolumeX, Wand2, ZoomIn } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { LANGUAGES, WHISPER_MODELS } from '../../ai/client'
import * as AI from '../../ai/tools'
import * as A from '../../lib/actions'
import { edit, useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { Button, cx, Empty, Field, fmtTime, Select, Toggle } from '../ui/kit'

function useAiSettings() {
  const [s, setS] = useState<AiSettings | null>(null)
  const dialog = useUI((u) => u.dialog)
  useEffect(() => {
    void window.api.aiSettings().then(setS)
  }, [dialog])
  return s
}

const capTemplates = TEXT_TEMPLATES.filter((t) => t.category === 'Captions')

// ------------------------------------------------------------------ captions

export function CaptionsPanel() {
  const ai = useAiSettings()
  const [lang, setLang] = useState('auto')
  const [model, setModel] = useState(WHISPER_MODELS[1].id)
  const [tpl, setTpl] = useState(capTemplates[0]?.id ?? 'cap-classic')
  const [maxChars, setMaxChars] = useState(32)
  const [selOnly, setSelOnly] = useState(false)
  const [provider, setProvider] = useState<'local' | 'api'>('local')
  const running = useUI((s) => s.jobs.some((j) => j.label === 'Auto captions'))
  const clips = useProject((s) => s.project.clips)
  const fps = useProject((s) => s.project.settings.fps)
  const captions = useMemo(() => Object.values(clips).filter((c): c is TextClip => c.type === 'text' && !!c.isCaption).sort((a, b) => a.start - b.start), [clips])

  useEffect(() => {
    void window.api.getSetting('captions', { lang: 'auto', model: WHISPER_MODELS[1].id, tpl: 'cap-classic', maxChars: 32 }).then((s: any) => {
      setLang(s.lang)
      setModel(s.model)
      setTpl(s.tpl)
      setMaxChars(s.maxChars)
    })
  }, [])
  useEffect(() => {
    if (ai) setProvider(ai.sttProvider === 'openai' && ai.hasSttKey ? 'api' : 'local')
  }, [ai])

  const run = () => {
    void window.api.setSetting('captions', { lang, model, tpl, maxChars })
    void AI.autoCaptions({ language: lang, model, provider, templateId: tpl, maxChars, selectionOnly: selOnly })
  }

  const applyStyleToAll = () => {
    const t = TEXT_TEMPLATES.find((x) => x.id === tpl)
    if (!t) return
    edit('Caption style', (d) => {
      for (const c of captions) {
        const dc = d.clips[c.id] as TextClip
        dc.style = templateStyle(t)
        dc.wordAnimation = t.id === 'cap-karaoke' ? 'highlight' : t.id === 'cap-bold' ? 'pop' : 'none'
        if (t.y !== undefined) dc.transform.y = t.y * d.settings.height
      }
    })
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-2 space-y-2 border-b border-line shrink-0">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Language">
            <Select value={lang} onChange={setLang} options={LANGUAGES} testId="cap-lang" />
          </Field>
          <Field label="Engine">
            <Select
              value={provider}
              onChange={setProvider}
              options={[
                { value: 'local', label: 'Local (Whisper)' },
                { value: 'api', label: ai?.hasSttKey ? 'Cloud API' : 'Cloud API (no key)' }
              ]}
            />
          </Field>
          {provider === 'local' && (
            <Field label="Model">
              <Select value={model} onChange={setModel} options={WHISPER_MODELS.map((m) => ({ value: m.id, label: m.label }))} />
            </Field>
          )}
          <Field label="Style">
            <Select value={tpl} onChange={setTpl} options={capTemplates.map((t) => ({ value: t.id, label: t.name.replace('Caption ', '') }))} />
          </Field>
          <Field label="Max chars / line">
            <Select value={maxChars} onChange={setMaxChars} options={[16, 24, 32, 42, 56].map((v) => ({ value: v, label: String(v) }))} />
          </Field>
        </div>
        <Toggle checked={selOnly} onChange={setSelOnly} label="Only selected clips" />
        {provider === 'api' && !ai?.hasSttKey && (
          <div className="text-[10.5px] text-warn">
            Add a speech-to-text API key in{' '}
            <button className="underline" onClick={() => useUI.getState().set({ dialog: 'ai-settings' })}>
              AI settings
            </button>
            .
          </div>
        )}
        <Button variant="primary" className="w-full" disabled={running || (provider === 'api' && !ai?.hasSttKey)} onClick={run} data-testid="btn-captions">
          <Captions size={14} /> {running ? 'Recognising…' : 'Generate captions'}
        </Button>
        {provider === 'local' && <div className="text-[10px] text-faint leading-snug">Runs on this computer. The model downloads once (from huggingface.co) and is cached; audio never leaves the device.</div>}
        <div className="flex gap-1.5">
          <Button size="sm" className="flex-1" onClick={() => void AI.importSrt(tpl)}>
            <Upload size={12} /> Import SRT
          </Button>
          <Button size="sm" className="flex-1" onClick={() => void AI.exportSrt()} data-testid="btn-export-srt">
            <Download size={12} /> Export SRT
          </Button>
        </div>
      </div>
      <div className="flex items-center justify-between px-2 py-1.5 shrink-0">
        <span className="text-[11px] font-semibold text-dim">Captions ({captions.length})</span>
        {captions.length > 0 && (
          <div className="flex gap-2">
            <button className="text-[10.5px] text-dim hover:text-text" onClick={applyStyleToAll}>
              Apply style to all
            </button>
            <button
              className="text-[10.5px] text-err/80 hover:text-err"
              onClick={() => edit('Delete captions', (d) => ops.deleteClips(d, captions.map((c) => c.id)))}
            >
              Delete all
            </button>
          </div>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 space-y-1" data-testid="caption-list">
        {captions.length === 0 ? <Empty>No captions yet.</Empty> : captions.map((c) => <CaptionRow key={c.id} c={c} fps={fps} />)}
      </div>
    </div>
  )
}

function CaptionRow({ c, fps }: { c: TextClip; fps: number }) {
  const active = useUI((s) => s.time >= c.start && s.time < clipEnd(c))
  const selected = useUI((s) => s.selection.includes(c.id))
  const commit = (text: string) => {
    if (text === c.text) return
    edit('Edit caption', (d) => {
      const dc = d.clips[c.id] as TextClip
      const words = text.split(/\s+/).filter(Boolean)
      const old = dc.words ?? []
      if (old.length === words.length) ops.setCaptionWords(dc, old.map((w, i) => ({ ...w, text: words[i] })))
      else {
        // word count changed: spread the new words evenly over the caption
        const step = dc.duration / Math.max(1, words.length)
        ops.setCaptionWords(dc, words.map((w, i) => ({ text: w, start: i * step, end: (i + 1) * step })))
      }
    })
  }
  return (
    <div
      className={cx('rounded border px-2 py-1', selected ? 'border-accent bg-accent/10' : active ? 'border-line2 bg-panel3' : 'border-line bg-panel2')}
      onClick={() => {
        useUI.getState().select([c.id])
        useUI.getState().setTime(c.start)
      }}
    >
      <div className="text-[9.5px] text-faint tabular-nums">
        {fmtTime(c.start, fps)} → {fmtTime(clipEnd(c), fps)}
      </div>
      <textarea
        defaultValue={c.text}
        key={c.text}
        rows={Math.min(3, Math.ceil(c.text.length / 34) || 1)}
        className="w-full bg-transparent outline-none text-[11.5px] resize-none"
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            ;(e.target as HTMLTextAreaElement).blur()
          }
        }}
        onBlur={(e) => commit(e.target.value.trim())}
      />
    </div>
  )
}

// ------------------------------------------------------------------ AI tools

function Tool({ icon, title, desc, children, badge }: { icon: React.ReactNode; title: string; desc: string; children: React.ReactNode; badge?: string }) {
  return (
    <div className="rounded-md border border-line bg-panel2 p-2.5" data-testid="ai-tool">
      <div className="flex items-center gap-2">
        <span className="w-7 h-7 rounded-md bg-accent/15 text-accent flex items-center justify-center shrink-0">{icon}</span>
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-medium flex items-center gap-1.5">
            {title}
            {badge && <span className="text-[9px] px-1 rounded bg-panel3 text-faint border border-line">{badge}</span>}
          </div>
          <div className="text-[10.5px] text-faint leading-snug">{desc}</div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 items-center">{children}</div>
    </div>
  )
}

export function AiPanel() {
  const ai = useAiSettings()
  const set = useUI((s) => s.set)
  const [threshold, setThreshold] = useState(0.3)
  const [noise, setNoise] = useState(-35)
  const [shortLen, setShortLen] = useState(30)
  const [titles, setTitles] = useState<AI.TitleResult | null>(null)
  const [titleLang, setTitleLang] = useState('auto')
  const selClip = useUI((s) => s.selection[0])
  const clip = useProject((s) => (selClip ? s.project.clips[selClip] : undefined))
  const isMedia = clip?.type === 'media'

  return (
    <div className="h-full overflow-y-auto p-2 space-y-2">
      <div className="text-[10.5px] text-faint leading-snug">
        All tools do real processing. Local models download once and run on your GPU/CPU. Text generation uses the language model you configure.{' '}
        <button className="underline text-dim" onClick={() => set({ dialog: 'ai-settings' })}>
          AI settings
        </button>
      </div>
      {!isMedia && <div className="text-[10.5px] text-warn">Most tools work on the selected clip — select a video or audio clip on the timeline.</div>}

      <Tool icon={<Captions size={15} />} title="Auto captions" desc="Speech recognition with word timing (Whisper), in many languages." badge="local / API">
        <Button size="sm" onClick={() => set({ leftTab: 'captions' })}>
          Open captions
        </Button>
      </Tool>

      <Tool icon={<UserRoundX size={15} />} title="Remove background" desc="Cuts people out of the selected clip (MODNet portrait matting). Produces a new video with transparency." badge="local AI">
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => void AI.removeBackground()} data-testid="ai-bg">
          Remove background
        </Button>
      </Tool>

      <Tool icon={<Crop size={15} />} title="Smart reframe" desc="Fills a vertical/square frame with a horizontal clip and pans to follow the subject (motion, faces, detail).">
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => void AI.smartReframe()}>
          Reframe clip
        </Button>
        <Button
          size="sm"
          onClick={() => {
            useProject.getState().edit('Aspect 9:16', (d) => {
              const long = Math.max(d.settings.width, d.settings.height)
              d.settings.width = Math.round((long * 9) / 16 / 2) * 2
              d.settings.height = long
              d.settings.aspect = '9:16'
            })
          }}
        >
          Set project 9:16
        </Button>
      </Tool>

      <Tool icon={<Move size={15} />} title="Motion tracking" desc="Select a text or sticker placed on an object in the video: it will follow that object (position keyframes).">
        <Button size="sm" variant="primary" disabled={!clip || (clip.type !== 'text' && clip.type !== 'sticker')} onClick={() => void AI.trackMotion()}>
          Track selected overlay
        </Button>
      </Tool>

      <Tool icon={<Scissors size={15} />} title="Scene detection" desc="Finds cuts in the selected clip and splits it into scenes.">
        <Select
          value={threshold}
          onChange={setThreshold}
          options={[
            { value: 0.2, label: 'Sensitive' },
            { value: 0.3, label: 'Normal' },
            { value: 0.45, label: 'Only hard cuts' }
          ]}
        />
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => void AI.detectScenesAndSplit(threshold)} data-testid="ai-scenes">
          Detect & split
        </Button>
      </Tool>

      <Tool icon={<VolumeX size={15} />} title="Remove silence" desc="Deletes pauses from the selected clip and closes the gaps (jump cuts).">
        <Select
          value={noise}
          onChange={setNoise}
          options={[
            { value: -45, label: 'Quiet room' },
            { value: -35, label: 'Normal' },
            { value: -28, label: 'Noisy' }
          ]}
        />
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => void AI.removeSilence(noise)} data-testid="ai-silence">
          Remove pauses
        </Button>
      </Tool>

      <Tool icon={<Star size={15} />} title="Highlight detection" desc="Scores loudness and visual activity and marks the best moments on the ruler.">
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => void AI.markHighlights()}>
          Mark highlights
        </Button>
      </Tool>

      <Tool icon={<Film size={15} />} title="Auto short" desc="Builds a new vertical 9:16 project from the best moments of the selected clip, reframed to the subject.">
        <Select value={shortLen} onChange={setShortLen} options={[15, 30, 45, 60].map((v) => ({ value: v, label: `${v} s` }))} />
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => void AI.autoShort(shortLen)}>
          Create short
        </Button>
      </Tool>

      <Tool icon={<Volume2 size={15} />} title="Audio denoise" desc="Removes steady background noise (FFmpeg spectral denoiser) and swaps the clip to the cleaned audio.">
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => clip && void A.bakeClip(clip.id, { op: 'denoise', strength: 12 }, 'Denoise')}>
          Denoise
        </Button>
        <Button size="sm" disabled={!isMedia} onClick={() => clip && void A.bakeClip(clip.id, { op: 'denoise', strength: 24 }, 'Denoise')}>
          Strong
        </Button>
      </Tool>

      <Tool icon={<Mic2 size={15} />} title="Voice enhance" desc="Cleans and brightens speech: high-pass, denoise, presence EQ, compression and loudness normalisation.">
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => clip && void A.bakeClip(clip.id, { op: 'voiceEnhance' }, 'Voice enhance')}>
          Enhance voice
        </Button>
      </Tool>

      <Tool icon={<ZoomIn size={15} />} title="Upscale ×2" desc="Images: Swin2SR neural super-resolution. Video: high-quality Lanczos scaling with sharpening (not AI).">
        <Button size="sm" variant="primary" disabled={!isMedia} onClick={() => void AI.upscaleSelected()}>
          Upscale selected
        </Button>
      </Tool>

      <Tool icon={<Sparkles size={15} />} title="Title & description" desc="Writes titles, a description and hashtags from your captions with the language model you configured." badge={ai?.llmModel ?? 'LLM'}>
        <Select value={titleLang} onChange={setTitleLang} options={LANGUAGES.map((l) => ({ value: l.value === 'auto' ? 'auto' : l.label, label: l.value === 'auto' ? 'Same as video' : l.label }))} />
        <Button size="sm" variant="primary" onClick={async () => setTitles(await AI.generateTitles(titleLang))}>
          <Wand2 size={12} /> Generate
        </Button>
      </Tool>
      {titles && (
        <div className="rounded-md border border-accent/50 bg-panel2 p-2 space-y-2 text-[11.5px]" data-testid="ai-titles">
          <div className="text-[10.5px] text-faint">Titles (click to copy)</div>
          {titles.titles.map((t, i) => (
            <button key={i} className="block w-full text-left px-2 py-1 rounded bg-panel3 hover:bg-line2" onClick={() => void navigator.clipboard.writeText(t)}>
              {t}
            </button>
          ))}
          <div className="text-[10.5px] text-faint">Description</div>
          <div className="px-2 py-1 rounded bg-panel3 whitespace-pre-wrap">{titles.description}</div>
          <div className="text-[10.5px] text-faint">Hashtags</div>
          <div className="px-2 py-1 rounded bg-panel3">{titles.hashtags.map((h) => `#${h}`).join(' ')}</div>
          <Button size="sm" onClick={() => void navigator.clipboard.writeText(`${titles.titles[0] ?? ''}\n\n${titles.description}\n\n${titles.hashtags.map((h) => `#${h}`).join(' ')}`)}>
            <Copy size={12} /> Copy all
          </Button>
        </div>
      )}
    </div>
  )
}
