import { memo, useEffect, useRef } from 'react'
import { Gauge, Link2, Snowflake, Sparkles, Type, VolumeX, Wand2, Smile } from 'lucide-react'
import { allKeyframeTimes } from '@shared/keyframes'
import { sourceTime } from '@shared/speed'
import type { Clip, MediaItem, Track } from '@shared/types'
import { useMediaCache } from '../../store/media-cache'
import { stickerDataUrl } from '../../engine/sources/stickers'
import { cx } from '../ui/kit'

const COLORS: Record<string, string> = {
  video: 'bg-clip-video',
  audio: 'bg-clip-audio',
  text: 'bg-clip-text',
  sticker: 'bg-clip-sticker',
  effect: 'bg-clip-effect'
}

function Waveform({ media, clip, width, height }: { media: MediaItem; clip: Clip & { type: 'media' }; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const wave = useMediaCache((s) => s.waves[media.path])
  const request = useMediaCache((s) => s.requestWave)
  useEffect(() => {
    if (!wave) request(media.path)
  }, [wave, media.path, request])
  useEffect(() => {
    const c = ref.current
    if (!c || !wave) return
    const w = Math.max(1, Math.min(4000, Math.floor(width)))
    c.width = w
    c.height = height
    const g = c.getContext('2d')!
    g.clearRect(0, 0, w, height)
    g.fillStyle = 'rgba(160, 255, 210, 0.75)'
    const vol = clip.audio.muted ? 0.15 : Math.min(2, clip.audio.volume)
    const mid = height / 2
    for (let x = 0; x < w; x++) {
      const t0 = sourceTime(clip, (x / w) * clip.duration)
      const t1 = sourceTime(clip, ((x + 1) / w) * clip.duration)
      const i0 = Math.floor(Math.min(t0, t1) * wave.rate)
      const i1 = Math.max(i0 + 1, Math.ceil(Math.max(t0, t1) * wave.rate))
      let peak = 0
      for (let i = i0; i < i1 && i < wave.peaks.length; i++) peak = Math.max(peak, wave.peaks[i])
      const h = (peak / 255) * mid * vol
      g.fillRect(x, mid - h, 1, Math.max(1, h * 2))
    }
  }, [wave, width, height, clip])
  return <canvas ref={ref} className="absolute left-0 bottom-0 pointer-events-none" style={{ width, height }} />
}

function Filmstrip({ media, clip, width, height }: { media: MediaItem; clip: Clip & { type: 'media' }; width: number; height: number }) {
  const strip = useMediaCache((s) => s.strips[media.path])
  const request = useMediaCache((s) => s.requestStrip)
  useEffect(() => {
    if (!strip) request(media.path, media.duration, media.kind === 'image')
  }, [strip, media, request])
  if (!strip) return null
  const aspect = media.width && media.height ? media.width / media.height : 16 / 9
  const tileW = Math.max(24, height * aspect)
  const n = Math.min(200, Math.ceil(width / tileW))
  const tiles = []
  for (let i = 0; i < n; i++) {
    const local = ((i + 0.5) * tileW / width) * clip.duration
    const st = media.kind === 'image' ? 0 : sourceTime(clip, Math.min(clip.duration, local))
    const idx = media.kind === 'image' ? 0 : Math.min(strip.frames.length - 1, Math.max(0, Math.floor(st / strip.interval)))
    // nearest available frame
    let url = strip.frames[idx]
    for (let d = 1; !url && d < 20; d++) url = strip.frames[idx - d] ?? strip.frames[idx + d] ?? null
    tiles.push(
      <div
        key={i}
        className="absolute top-0 bg-cover bg-center"
        style={{ left: i * tileW, width: tileW, height, backgroundImage: url ? `url("${url}")` : undefined, opacity: 0.9 }}
      />
    )
  }
  return <div className="absolute inset-0 overflow-hidden pointer-events-none">{tiles}</div>
}

export const ClipView = memo(function ClipView({
  clip,
  media,
  track,
  zoom,
  height,
  selected,
  hasTransitionIn,
  hasTransitionOut
}: {
  clip: Clip
  media?: MediaItem
  track: Track
  zoom: number
  height: number
  selected: boolean
  hasTransitionIn: boolean
  hasTransitionOut: boolean
}) {
  const width = Math.max(2, clip.duration * zoom)
  const kind = clip.type === 'media' ? (track.kind === 'audio' ? 'audio' : 'video') : clip.type === 'text' ? 'text' : clip.type === 'sticker' ? 'sticker' : 'effect'
  const kfTimes = selected ? allKeyframeTimes(clip) : []
  const isMediaVideo = clip.type === 'media' && media && media.kind !== 'audio' && track.kind === 'video'
  const showWave = clip.type === 'media' && media?.hasAudio && (track.kind === 'audio' || !clip.audio.muted)
  const waveH = track.kind === 'audio' ? height - 14 : Math.min(18, height * 0.3)
  const speed = clip.type === 'media' ? (clip.speedCurve ? 'curve' : clip.speed !== 1 ? `${Math.round(clip.speed * 100) / 100}x` : null) : null
  const fx = 'effects' in clip ? clip.effects.length : 0
  return (
    <div
      data-clip-id={clip.id}
      data-testid="timeline-clip"
      className={cx(
        'absolute top-0 rounded-[5px] overflow-hidden border',
        COLORS[kind],
        selected ? 'border-white ring-1 ring-white/70 z-10' : 'border-black/40',
        media?.missing && 'opacity-60'
      )}
      style={{ left: clip.start * zoom, width, height }}
    >
      {isMediaVideo && media && <Filmstrip media={media} clip={clip as any} width={width} height={height} />}
      {clip.type === 'sticker' && (
        <div className="absolute inset-0 flex">
          {Array.from({ length: Math.min(60, Math.ceil(width / height)) }, (_, i) => (
            <img key={i} src={stickerDataUrl(clip.stickerId)} className="h-full p-1 opacity-80" style={{ width: height }} />
          ))}
        </div>
      )}
      {showWave && media && <Waveform media={media} clip={clip as any} width={width} height={waveH} />}
      {clip.type === 'media' && track.kind === 'audio' && (clip.audio.fadeIn > 0 || clip.audio.fadeOut > 0) && (
        <svg className="absolute inset-0 pointer-events-none" width={width} height={height}>
          {clip.audio.fadeIn > 0 && <path d={`M0 ${height} L${clip.audio.fadeIn * zoom} 0 L0 0 Z`} fill="rgba(0,0,0,0.35)" />}
          {clip.audio.fadeOut > 0 && <path d={`M${width} ${height} L${width - clip.audio.fadeOut * zoom} 0 L${width} 0 Z`} fill="rgba(0,0,0,0.35)" />}
        </svg>
      )}
      <div className="absolute left-0 top-0 right-0 flex items-center gap-1 px-1.5 h-4 text-[10px] text-white/95 bg-gradient-to-b from-black/50 to-transparent pointer-events-none">
        {clip.groupId && <Link2 size={9} />}
        {clip.type === 'text' && <Type size={9} />}
        {clip.type === 'sticker' && <Smile size={9} />}
        {clip.type === 'adjustment' && <Wand2 size={9} />}
        {clip.type === 'media' && clip.freeze && <Snowflake size={9} />}
        <span className="truncate">{clip.type === 'text' ? clip.text : clip.name}</span>
        {speed && (
          <span className="ml-auto flex items-center gap-0.5 bg-black/40 rounded px-0.5">
            <Gauge size={9} />
            {speed}
          </span>
        )}
        {fx > 0 && (
          <span className={cx('flex items-center gap-0.5 bg-black/40 rounded px-0.5', !speed && 'ml-auto')}>
            <Sparkles size={9} />
            {fx}
          </span>
        )}
        {clip.type === 'media' && clip.audio.muted && track.kind === 'audio' && <VolumeX size={9} />}
      </div>
      {media?.missing && <div className="absolute inset-0 flex items-center justify-center text-[10px] text-err bg-black/50">Media offline</div>}
      {kfTimes.map((t) => (
        <div key={t} className="absolute bottom-0.5 w-2 h-2 -ml-1 rotate-45 bg-cyan border border-black/50 pointer-events-none" style={{ left: t * zoom }} />
      ))}
      {/* trim handles */}
      <div data-handle="start" className={cx('absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize', selected && 'bg-white/30')} />
      <div data-handle="end" className={cx('absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize', selected && 'bg-white/30')} />
      {hasTransitionIn && <div className="absolute left-0 top-0 bottom-0 w-1 bg-cyan/70 pointer-events-none" />}
      {hasTransitionOut && <div className="absolute right-0 top-0 bottom-0 w-1 bg-cyan/70 pointer-events-none" />}
    </div>
  )
})
