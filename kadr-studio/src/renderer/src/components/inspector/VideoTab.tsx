import { mediaById } from '@shared/timeline/query'
import type { BlendMode, MaskShape, MediaClip, StickerClip, TextClip } from '@shared/types'
import { FlipHorizontal2, FlipVertical2, Pipette, RotateCcw } from 'lucide-react'
import * as A from '../../lib/actions'
import { useProject } from '../../store/project'
import { useUI } from '../../store/ui'
import { Button, ColorInput, Section, Select, Toggle } from '../ui/kit'
import { Chip, gesture, PSlider, Row, setClip, SSlider } from './common'

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'softLight', label: 'Soft light' },
  { value: 'hardLight', label: 'Hard light' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'add', label: 'Add' },
  { value: 'difference', label: 'Difference' },
  { value: 'colorDodge', label: 'Color dodge' },
  { value: 'colorBurn', label: 'Color burn' }
]

const MASKS: { value: MaskShape; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'rect', label: 'Rectangle' },
  { value: 'ellipse', label: 'Circle' },
  { value: 'linear', label: 'Linear' },
  { value: 'mirror', label: 'Mirror' },
  { value: 'heart', label: 'Heart' },
  { value: 'star', label: 'Star' }
]

type Visual = MediaClip | TextClip | StickerClip

export function TransformSection({ clip }: { clip: Visual }) {
  const settings = useProject((s) => s.project.settings)
  const media = useProject((s) => (clip.type === 'media' ? mediaById(s.project, clip.mediaId) : undefined))
  const W = settings.width
  const H = settings.height
  const fill = () => {
    if (!media?.width) return
    const crop = clip.transform.crop
    const w = media.width * (1 - crop.left - crop.right)
    const h = media.height * (1 - crop.top - crop.bottom)
    setClip(clip.id, 'Fill frame', (c: Visual) => {
      c.transform.scale = Math.max(W / w, H / h) / Math.min(W / w, H / h)
      c.transform.x = 0
      c.transform.y = 0
      delete c.keyframes['transform.scale']
      delete c.keyframes['transform.x']
      delete c.keyframes['transform.y']
    })
  }
  return (
    <Section
      title="Transform"
      testId="sec-transform"
      right={
        <button
          className="text-faint hover:text-text"
          title="Reset transform"
          onClick={() =>
            setClip(clip.id, 'Reset transform', (c: Visual) => {
              const crop = c.transform.crop
              c.transform = { ...c.transform, x: 0, y: 0, scale: c.type === 'sticker' ? 0.35 : 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, flipH: false, flipV: false, crop }
              for (const k of Object.keys(c.keyframes)) if (k.startsWith('transform.')) delete c.keyframes[k]
            })
          }
        >
          <RotateCcw size={12} />
        </button>
      }
    >
      <PSlider clip={clip} path="transform.x" label="Position X" min={-W} max={W} step={1} unit="px" def={0} testId="p-x" />
      <PSlider clip={clip} path="transform.y" label="Position Y" min={-H} max={H} step={1} unit="px" def={0} testId="p-y" />
      <PSlider clip={clip} path="transform.scale" label="Scale" min={1} max={500} step={1} unit="%" factor={100} def={clip.type === 'sticker' ? 35 : 100} testId="p-scale" />
      <PSlider clip={clip} path="transform.scaleX" label="Stretch X" min={10} max={300} step={1} unit="%" factor={100} def={100} />
      <PSlider clip={clip} path="transform.scaleY" label="Stretch Y" min={10} max={300} step={1} unit="%" factor={100} def={100} />
      <PSlider clip={clip} path="transform.rotation" label="Rotation" min={-360} max={360} step={0.5} unit="°" def={0} testId="p-rot" />
      <PSlider clip={clip} path="transform.opacity" label="Opacity" min={0} max={100} step={1} unit="%" factor={100} def={100} testId="p-opacity" />
      <Row label="Flip">
        <Chip active={clip.transform.flipH} onClick={() => setClip(clip.id, 'Flip horizontal', (c: Visual) => void (c.transform.flipH = !c.transform.flipH))} title="Mirror horizontally">
          <FlipHorizontal2 size={12} />
        </Chip>
        <Chip active={clip.transform.flipV} onClick={() => setClip(clip.id, 'Flip vertical', (c: Visual) => void (c.transform.flipV = !c.transform.flipV))} title="Flip vertically">
          <FlipVertical2 size={12} />
        </Chip>
        <Chip onClick={() => setClip(clip.id, 'Rotate 90°', (c: Visual) => void (c.transform.rotation = (((c.transform.rotation + 90 + 180) % 360) + 360) % 360 - 180))}>⟳ 90°</Chip>
        {clip.type === 'media' && (
          <Chip onClick={fill} title="Scale to fill the frame">
            Fill
          </Chip>
        )}
      </Row>
      <Row label="Blend">
        <Select value={clip.blend} onChange={(v) => setClip(clip.id, 'Blend mode', (c: Visual) => void (c.blend = v))} options={BLEND_MODES} testId="blend-mode" />
      </Row>
    </Section>
  )
}

function CropSection({ clip }: { clip: MediaClip | StickerClip }) {
  const media = useProject((s) => (clip.type === 'media' ? mediaById(s.project, clip.mediaId) : undefined))
  const crop = clip.transform.crop
  const ratio = (target: number | null) => {
    setClip(clip.id, 'Crop ratio', (c: MediaClip) => {
      if (target === null) {
        c.transform.crop = { left: 0, top: 0, right: 0, bottom: 0 }
        return
      }
      const w = media?.width || 1920
      const h = media?.height || 1080
      const r = w / h
      if (r > target) {
        const keep = target / r
        c.transform.crop = { left: (1 - keep) / 2, right: (1 - keep) / 2, top: 0, bottom: 0 }
      } else {
        const keep = r / target
        c.transform.crop = { top: (1 - keep) / 2, bottom: (1 - keep) / 2, left: 0, right: 0 }
      }
    })
  }
  const side = (k: keyof typeof crop, label: string) => (
    <SSlider
      clipId={clip.id}
      label={label}
      value={crop[k]}
      factor={100}
      min={0}
      max={95}
      step={0.5}
      unit="%"
      def={0}
      apply={(c, v) => {
        const opp = k === 'left' ? 'right' : k === 'right' ? 'left' : k === 'top' ? 'bottom' : 'top'
        c.transform.crop[k] = Math.min(v, 0.98 - c.transform.crop[opp])
      }}
    />
  )
  return (
    <Section title="Crop" defaultOpen={crop.left + crop.right + crop.top + crop.bottom > 0} testId="sec-crop">
      <Row label="Ratio">
        <Chip onClick={() => ratio(null)}>Free</Chip>
        <Chip onClick={() => ratio(16 / 9)}>16:9</Chip>
        <Chip onClick={() => ratio(9 / 16)}>9:16</Chip>
        <Chip onClick={() => ratio(1)}>1:1</Chip>
        <Chip onClick={() => ratio(4 / 5)}>4:5</Chip>
        <Chip onClick={() => ratio(2.39)}>2.39:1</Chip>
      </Row>
      {side('left', 'Left')}
      {side('right', 'Right')}
      {side('top', 'Top')}
      {side('bottom', 'Bottom')}
    </Section>
  )
}

function MaskSection({ clip }: { clip: Visual }) {
  const m = clip.mask
  return (
    <Section title="Mask" defaultOpen={m.shape !== 'none'} testId="sec-mask">
      <div className="flex flex-wrap gap-1 pb-1">
        {MASKS.map((s) => (
          <Chip key={s.value} active={m.shape === s.value} onClick={() => setClip(clip.id, 'Mask shape', (c: Visual) => void (c.mask.shape = s.value))} testId={`mask-${s.value}`}>
            {s.label}
          </Chip>
        ))}
      </div>
      {m.shape !== 'none' && (
        <>
          <PSlider clip={clip} path="mask.cx" label="Centre X" min={-50} max={150} step={0.5} unit="%" factor={100} def={50} />
          <PSlider clip={clip} path="mask.cy" label="Centre Y" min={-50} max={150} step={0.5} unit="%" factor={100} def={50} />
          {m.shape !== 'linear' && m.shape !== 'mirror' && <PSlider clip={clip} path="mask.width" label="Width" min={1} max={200} step={0.5} unit="%" factor={100} def={60} />}
          <PSlider clip={clip} path="mask.height" label={m.shape === 'mirror' ? 'Band' : m.shape === 'linear' ? 'Size' : 'Height'} min={1} max={200} step={0.5} unit="%" factor={100} def={60} />
          <PSlider clip={clip} path="mask.rotation" label="Rotation" min={-180} max={180} step={0.5} unit="°" def={0} />
          <PSlider clip={clip} path="mask.feather" label="Feather" min={0} max={100} step={1} unit="%" factor={100} def={5} />
          {m.shape === 'rect' && <SSlider clipId={clip.id} label="Roundness" value={m.roundness} factor={100} min={0} max={100} unit="%" def={0} apply={(c, v) => (c.mask.roundness = v)} />}
          <Toggle checked={m.invert} onChange={(v) => setClip(clip.id, 'Invert mask', (c: Visual) => void (c.mask.invert = v))} label="Invert" />
        </>
      )}
    </Section>
  )
}

function ChromaSection({ clip }: { clip: MediaClip | StickerClip }) {
  const k = clip.chroma
  const pick = async () => {
    const ED = (window as any).EyeDropper
    if (!ED) return useUI.getState().toast('Colour picking is not supported on this system — type the colour instead.')
    try {
      const r = await new ED().open()
      setClip(clip.id, 'Key colour', (c: MediaClip) => {
        c.chroma.color = r.sRGBHex
        c.chroma.enabled = true
      })
    } catch {
      /* cancelled */
    }
  }
  return (
    <Section title="Chroma key" defaultOpen={k.enabled} testId="sec-chroma">
      <Toggle checked={k.enabled} onChange={(v) => setClip(clip.id, 'Chroma key', (c: MediaClip) => void (c.chroma.enabled = v))} label="Remove a colour (green screen)" testId="chroma-toggle" />
      <Row label="Key colour">
        <ColorInput value={k.color} onBegin={() => gesture.begin('Key colour')} onEnd={gesture.end} onChange={(v) => setClip(clip.id, 'Key colour', (c: MediaClip) => void (c.chroma.color = v))} />
        <Chip onClick={() => void pick()} title="Pick a colour from the screen">
          <Pipette size={12} />
        </Chip>
        <Chip onClick={() => setClip(clip.id, 'Key colour', (c: MediaClip) => void (c.chroma.color = '#00b140'))}>Green</Chip>
        <Chip onClick={() => setClip(clip.id, 'Key colour', (c: MediaClip) => void (c.chroma.color = '#0047bb'))}>Blue</Chip>
      </Row>
      <SSlider clipId={clip.id} label="Similarity" value={k.similarity} factor={100} min={0} max={100} unit="%" def={40} apply={(c, v) => (c.chroma.similarity = v)} disabled={!k.enabled} />
      <SSlider clipId={clip.id} label="Smoothness" value={k.smoothness} factor={100} min={0} max={100} unit="%" def={8} apply={(c, v) => (c.chroma.smoothness = v)} disabled={!k.enabled} />
      <SSlider clipId={clip.id} label="Spill" value={k.spill} factor={100} min={0} max={100} unit="%" def={50} apply={(c, v) => (c.chroma.spill = v)} disabled={!k.enabled} />
    </Section>
  )
}

function VideoToolsSection({ clip }: { clip: MediaClip }) {
  const media = useProject((s) => mediaById(s.project, clip.mediaId))
  const hasVideo = !!media?.hasVideo && media.kind === 'video'
  return (
    <Section title="Video tools" testId="sec-tools">
      <div className="grid grid-cols-2 gap-1.5">
        <Button size="sm" disabled={!hasVideo} onClick={() => void A.bakeClip(clip.id, { op: 'stabilize', strength: 0.6 }, 'Stabilize')} title="Two-pass video stabilisation (vid.stab)" data-testid="tool-stabilize">
          Stabilize
        </Button>
        <Button size="sm" disabled={!hasVideo} onClick={() => void A.reverseClip(clip.id)} data-testid="tool-reverse">
          Reverse
        </Button>
        <Button size="sm" disabled={!hasVideo} onClick={A.freezeFrame} title="Insert a still of the frame under the playhead">
          Freeze frame
        </Button>
        <Button size="sm" disabled={!media?.hasAudio || !hasVideo} onClick={A.detachAudio}>
          Detach audio
        </Button>
        <Button size="sm" disabled={!hasVideo} onClick={() => void A.bakeClip(clip.id, { op: 'interpolate', fps: 60 }, 'Interpolate 60 fps')} title="Motion-compensated frame interpolation to 60 fps">
          Interpolate 60fps
        </Button>
        <Button size="sm" disabled={!hasVideo} onClick={() => void A.bakeClip(clip.id, { op: 'motionBlur', frames: 4 }, 'Motion blur')} title="Blends neighbouring frames (shutter blur)">
          Motion blur
        </Button>
      </div>
      <div className="text-[10px] text-faint mt-1.5 leading-snug">These tools render a new file in the background (see the jobs panel) and swap the clip to it; undo restores the original.</div>
    </Section>
  )
}

export function VideoTab({ clip }: { clip: Visual }) {
  return (
    <>
      <TransformSection clip={clip} />
      {(clip.type === 'media' || clip.type === 'sticker') && <CropSection clip={clip} />}
      <MaskSection clip={clip} />
      {(clip.type === 'media' || clip.type === 'sticker') && <ChromaSection clip={clip} />}
      {clip.type === 'media' && <VideoToolsSection clip={clip} />}
    </>
  )
}
