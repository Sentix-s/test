import { curveAverage, SPEED_PRESETS } from '@shared/speed'
import * as ops from '@shared/timeline/ops'
import { mediaById } from '@shared/timeline/query'
import type { MediaClip, SpeedPoint } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import * as A from '../../lib/actions'
import { useProject } from '../../store/project'
import { Button, NumberField, Section, Select, Toggle } from '../ui/kit'
import { Chip, gesture, PSlider, Row, setClip, SSlider } from './common'

// ------------------------------------------------------------------ speed

const LOG_MIN = Math.log(0.1)
const LOG_MAX = Math.log(10)
const sToY = (s: number, h: number) => h - ((Math.log(s) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * h
const yToS = (y: number, h: number) => Math.exp(LOG_MIN + (1 - y / h) * (LOG_MAX - LOG_MIN))

/** Speed-ramp curve editor: drag points, double-click to add, right-click to delete. */
function SpeedCurveEditor({ clip }: { clip: MediaClip }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const pts = clip.speedCurve!
  const [drag, setDrag] = useState<number | null>(null)
  const W = 280
  const H = 120
  useEffect(() => {
    const c = ref.current!
    const g = c.getContext('2d')!
    c.width = W * 2
    c.height = H * 2
    g.scale(2, 2)
    g.clearRect(0, 0, W, H)
    g.strokeStyle = '#2b2e3b'
    for (const s of [0.25, 0.5, 1, 2, 4]) {
      const y = sToY(s, H)
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(W, y)
      g.stroke()
      g.fillStyle = '#5b6070'
      g.font = '9px Inter'
      g.fillText(`${s}×`, 3, y - 2)
    }
    g.strokeStyle = '#6d5efc'
    g.lineWidth = 2
    g.beginPath()
    pts.forEach((p, i) => (i ? g.lineTo(p.p * W, sToY(p.s, H)) : g.moveTo(p.p * W, sToY(p.s, H))))
    g.stroke()
    for (const p of pts) {
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(p.p * W, sToY(p.s, H), 4, 0, Math.PI * 2)
      g.fill()
    }
  }, [pts])

  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H))] as const
  }
  const apply = (next: SpeedPoint[]) => setClip(clip.id, 'Speed curve', (c: MediaClip, d) => ops.setSpeedCurve(d, c.id, next))

  return (
    <canvas
      ref={ref}
      style={{ width: '100%', height: H }}
      className="rounded bg-panel3 border border-line cursor-crosshair"
      onPointerDown={(e) => {
        const [x, y] = local(e)
        const i = pts.findIndex((p) => Math.abs(p.p - x) < 0.04 && Math.abs(sToY(p.s, H) - y) < 10)
        if (e.button === 2) return
        if (i >= 0) {
          ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
          gesture.begin('Speed curve')
          setDrag(i)
        }
      }}
      onPointerMove={(e) => {
        if (drag === null) return
        const [x, y] = local(e)
        const next = pts.map((p) => ({ ...p }))
        const lo = drag === 0 ? 0 : next[drag - 1].p + 0.02
        const hi = drag === next.length - 1 ? 1 : next[drag + 1].p - 0.02
        next[drag].p = drag === 0 ? 0 : drag === next.length - 1 ? 1 : Math.max(lo, Math.min(hi, x))
        next[drag].s = Math.round(yToS(y, H) * 100) / 100
        apply(next)
      }}
      onPointerUp={() => {
        if (drag !== null) gesture.end()
        setDrag(null)
      }}
      onDoubleClick={(e) => {
        const [x, y] = local(e)
        const next = [...pts, { p: x, s: Math.round(yToS(y, H) * 100) / 100 }].sort((a, b) => a.p - b.p)
        apply(next)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        const [x, y] = local(e)
        const i = pts.findIndex((p) => Math.abs(p.p - x) < 0.04 && Math.abs(sToY(p.s, H) - y) < 10)
        if (i > 0 && i < pts.length - 1) apply(pts.filter((_, j) => j !== i))
      }}
    />
  )
}

export function SpeedTab({ clip }: { clip: MediaClip }) {
  const media = useProject((s) => mediaById(s.project, clip.mediaId))
  const projectFps = useProject((s) => s.project.settings.fps)
  const curve = clip.speedCurve
  const preset = curve ? SPEED_PRESETS.find((p) => JSON.stringify(p.points) === JSON.stringify(curve))?.id ?? 'custom' : null
  return (
    <>
      <Section title="Speed" testId="sec-speed">
        <div className="flex gap-1 pb-1">
          <Chip active={!curve} onClick={() => curve && setClip(clip.id, 'Constant speed', (c: MediaClip, d) => ops.setSpeedCurve(d, c.id, null))}>
            Constant
          </Chip>
          <Chip active={!!curve} onClick={() => !curve && setClip(clip.id, 'Speed curve', (c: MediaClip, d) => ops.setSpeedCurve(d, c.id, [{ p: 0, s: c.speed }, { p: 0.5, s: c.speed }, { p: 1, s: c.speed }]))}>
            Curve (ramp)
          </Chip>
        </div>
        {!curve ? (
          <>
            <SSlider
              clipId={clip.id}
              label="Speed"
              value={clip.speed}
              min={0.1}
              max={10}
              step={0.05}
              unit="×"
              def={1}
              apply={(c, v, d) => ops.setSpeed(d, c.id, Math.max(0.1, Math.min(10, v)))}
              testId="speed"
            />
            <Row label="Presets">
              {[0.25, 0.5, 1, 1.5, 2, 4].map((s) => (
                <Chip key={s} active={Math.abs(clip.speed - s) < 1e-3} onClick={() => setClip(clip.id, `Speed ${s}×`, (c: MediaClip, d) => ops.setSpeed(d, c.id, s))}>
                  {s}×
                </Chip>
              ))}
            </Row>
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-1 pb-2">
              {SPEED_PRESETS.map((p) => (
                <Chip key={p.id} active={preset === p.id} onClick={() => setClip(clip.id, `Speed: ${p.name}`, (c: MediaClip, d) => ops.setSpeedCurve(d, c.id, p.points.map((x) => ({ ...x }))))}>
                  {p.name}
                </Chip>
              ))}
            </div>
            <SpeedCurveEditor clip={clip} />
            <div className="text-[10px] text-faint mt-1">Drag points · double-click to add · right-click to remove. Average {curveAverage(curve).toFixed(2)}×.</div>
          </>
        )}
        {media?.hasAudio && (
          <Toggle checked={clip.audio.pitchPreserve} onChange={(v) => setClip(clip.id, 'Preserve pitch', (c: MediaClip) => void (c.audio.pitchPreserve = v))} label="Keep audio pitch" />
        )}
      </Section>
      {media?.hasVideo && (
        <Section title="Smooth slow motion">
          <div className="text-[10.5px] text-faint mb-1.5 leading-snug">Slow footage looks choppy when frames repeat. Interpolation creates the in-between frames with motion estimation.</div>
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => void A.bakeClip(clip.id, { op: 'interpolate', fps: Math.min(240, Math.round(projectFps / Math.min(1, clip.speedCurve ? Math.min(...clip.speedCurve.map((p) => p.s)) : clip.speed))) }, 'Smooth slow motion')}>
              Generate in-between frames
            </Button>
          </div>
        </Section>
      )}
    </>
  )
}

// ------------------------------------------------------------------ audio

const EQ_LABELS = ['Low', 'Low-mid', 'Mid', 'Presence', 'Air']

export function AudioTab({ clip }: { clip: MediaClip }) {
  const a = clip.audio
  return (
    <>
      <Section title="Basic" testId="sec-audio">
        <PSlider clip={clip} path="audio.volume" label="Volume" min={0} max={400} step={1} unit="%" factor={100} def={100} testId="volume" />
        <Toggle checked={a.muted} onChange={(v) => setClip(clip.id, v ? 'Mute clip' : 'Unmute clip', (c: MediaClip) => void (c.audio.muted = v))} label="Mute" />
        <SSlider clipId={clip.id} label="Fade in" value={a.fadeIn} min={0} max={Math.min(10, clip.duration / 2)} step={0.05} unit="s" def={0} apply={(c, v) => (c.audio.fadeIn = v)} testId="fade-in" />
        <SSlider clipId={clip.id} label="Fade out" value={a.fadeOut} min={0} max={Math.min(10, clip.duration / 2)} step={0.05} unit="s" def={0} apply={(c, v) => (c.audio.fadeOut = v)} />
        <SSlider clipId={clip.id} label="Pan" value={a.pan} factor={100} min={-100} max={100} step={1} def={0} apply={(c, v) => (c.audio.pan = v)} />
        <Row label="Ducking">
          <Select
            value={a.duckRole}
            onChange={(v) => setClip(clip.id, 'Ducking role', (c: MediaClip) => void (c.audio.duckRole = v))}
            options={[
              { value: 'none', label: 'Off' },
              { value: 'voice', label: 'Voice (lowers music)' },
              { value: 'music', label: 'Music (ducked by voice)' }
            ]}
          />
        </Row>
      </Section>
      <Section title="Equalizer" defaultOpen={a.eq.enabled}>
        <Toggle checked={a.eq.enabled} onChange={(v) => setClip(clip.id, 'EQ', (c: MediaClip) => void (c.audio.eq.enabled = v))} label="Enabled" testId="eq-toggle" />
        <div className="flex gap-1 py-1 flex-wrap">
          {(
            [
              ['Flat', [0, 0, 0, 0, 0]],
              ['Voice', [-6, -2, 1, 4, 2]],
              ['Warm', [3, 2, 0, -1, -2]],
              ['Bright', [-1, 0, 1, 3, 5]],
              ['Bass boost', [6, 3, 0, 0, 0]],
              ['Telephone', [-24, -6, 6, 3, -24]]
            ] as [string, number[]][]
          ).map(([n, g]) => (
            <Chip key={n} onClick={() => setClip(clip.id, `EQ: ${n}`, (c: MediaClip) => {
              c.audio.eq.enabled = true
              c.audio.eq.bands.forEach((b, i) => (b.gain = g[i]))
            })}>
              {n}
            </Chip>
          ))}
        </div>
        {a.eq.bands.map((b, i) => (
          <div key={i} className="flex items-center gap-1">
            <div className="flex-1">
              <SSlider clipId={clip.id} label={EQ_LABELS[i] ?? `Band ${i + 1}`} value={b.gain} min={-24} max={24} step={0.5} unit="dB" def={0} apply={(c, v) => (c.audio.eq.bands[i].gain = v)} disabled={!a.eq.enabled} />
            </div>
            <NumberField value={b.freq} min={20} max={20000} step={10} unit="Hz" width={64} onBegin={() => gesture.begin('EQ frequency')} onEnd={gesture.end} onChange={(v) => setClip(clip.id, 'EQ frequency', (c: MediaClip) => void (c.audio.eq.bands[i].freq = v))} />
          </div>
        ))}
      </Section>
      <Section title="Compressor" defaultOpen={a.compressor.enabled}>
        <Toggle checked={a.compressor.enabled} onChange={(v) => setClip(clip.id, 'Compressor', (c: MediaClip) => void (c.audio.compressor.enabled = v))} label="Enabled" />
        <SSlider clipId={clip.id} label="Threshold" value={a.compressor.threshold} min={-60} max={0} step={0.5} unit="dB" def={-24} apply={(c, v) => (c.audio.compressor.threshold = v)} disabled={!a.compressor.enabled} />
        <SSlider clipId={clip.id} label="Ratio" value={a.compressor.ratio} min={1} max={20} step={0.1} unit=":1" def={4} apply={(c, v) => (c.audio.compressor.ratio = v)} disabled={!a.compressor.enabled} />
        <SSlider clipId={clip.id} label="Attack" value={a.compressor.attack * 1000} min={0} max={500} step={1} unit="ms" def={10} apply={(c, v) => (c.audio.compressor.attack = v / 1000)} disabled={!a.compressor.enabled} />
        <SSlider clipId={clip.id} label="Release" value={a.compressor.release * 1000} min={10} max={2000} step={5} unit="ms" def={250} apply={(c, v) => (c.audio.compressor.release = v / 1000)} disabled={!a.compressor.enabled} />
        <SSlider clipId={clip.id} label="Knee" value={a.compressor.knee} min={0} max={40} step={0.5} unit="dB" def={6} apply={(c, v) => (c.audio.compressor.knee = v)} disabled={!a.compressor.enabled} />
        <SSlider clipId={clip.id} label="Makeup" value={a.compressor.makeup} min={0} max={24} step={0.5} unit="dB" def={0} apply={(c, v) => (c.audio.compressor.makeup = v)} disabled={!a.compressor.enabled} />
      </Section>
      <Section title="Reverb" defaultOpen={a.reverb.enabled}>
        <Toggle checked={a.reverb.enabled} onChange={(v) => setClip(clip.id, 'Reverb', (c: MediaClip) => void (c.audio.reverb.enabled = v))} label="Enabled" />
        <SSlider clipId={clip.id} label="Mix" value={a.reverb.mix} factor={100} min={0} max={100} unit="%" def={25} apply={(c, v) => (c.audio.reverb.mix = v)} disabled={!a.reverb.enabled} />
        <SSlider clipId={clip.id} label="Decay" value={a.reverb.decay} min={0.2} max={8} step={0.1} unit="s" def={1.8} apply={(c, v) => (c.audio.reverb.decay = v)} disabled={!a.reverb.enabled} />
        <SSlider clipId={clip.id} label="Pre-delay" value={a.reverb.preDelay * 1000} min={0} max={200} step={1} unit="ms" def={20} apply={(c, v) => (c.audio.reverb.preDelay = v / 1000)} disabled={!a.reverb.enabled} />
      </Section>
      <Section title="Clean up">
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" onClick={() => void A.bakeClip(clip.id, { op: 'denoise', strength: 12 }, 'Denoise')} data-testid="tool-denoise">
            Reduce noise
          </Button>
          <Button size="sm" onClick={() => void A.bakeClip(clip.id, { op: 'voiceEnhance' }, 'Voice enhance')}>
            Enhance voice
          </Button>
        </div>
      </Section>
    </>
  )
}
