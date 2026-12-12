/** Caption helpers: SRT read/write and grouping timed words into caption lines. */
import { clipEnd } from '../timeline/query'
import type { TextClip } from '../types'

export interface TimedWord {
  text: string
  start: number
  end: number
}

function srtTime(t: number) {
  const ms = Math.max(0, Math.round(t * 1000))
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const f = ms % 1000
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(f).padStart(3, '0')}`
}

export function toSrt(clips: Pick<TextClip, 'start' | 'duration' | 'text'>[]): string {
  return clips.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(clipEnd(c as TextClip))}\n${c.text.trim()}\n`).join('\n')
}

export function parseSrt(text: string): { start: number; end: number; text: string }[] {
  const out: { start: number; end: number; text: string }[] = []
  const t = (s: string) => {
    const m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(s)
    return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0').slice(0, 3) / 1000 : NaN
  }
  for (const block of text.replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.trim().split('\n')
    const ti = lines.findIndex((l) => l.includes('-->'))
    if (ti < 0) continue
    const [a, b] = lines[ti].split('-->')
    const start = t(a)
    const end = t(b)
    const body = lines.slice(ti + 1).join('\n').replace(/<[^>]+>/g, '').trim()
    if (Number.isFinite(start) && Number.isFinite(end) && end > start && body) out.push({ start, end, text: body })
  }
  return out
}

/** Group words into caption lines: break on punctuation, pauses and length. */
export function groupWords(words: TimedWord[], maxChars: number): TimedWord[][] {
  const lines: TimedWord[][] = []
  let cur: TimedWord[] = []
  let len = 0
  for (const w of words) {
    const gap = cur.length ? w.start - cur[cur.length - 1].end : 0
    if (cur.length && (len + w.text.length + 1 > maxChars || gap > 0.7)) {
      lines.push(cur)
      cur = []
      len = 0
    }
    cur.push(w)
    len += w.text.length + 1
    if (/[.!?…]$/.test(w.text) && len > maxChars * 0.4) {
      lines.push(cur)
      cur = []
      len = 0
    }
  }
  if (cur.length) lines.push(cur)
  return lines
}

