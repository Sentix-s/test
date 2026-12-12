import { describe, expect, it } from 'vitest'
import { groupWords, parseSrt, toSrt } from '../../src/shared/text/srt'

describe('SRT', () => {
  it('round-trips timings and text', () => {
    const clips = [
      { start: 0.68, duration: 3.72, text: 'And so my fellow Americans ask' },
      { start: 3661.5, duration: 1.25, text: 'Привет, мир' }
    ]
    const srt = toSrt(clips)
    expect(srt).toContain('00:00:00,680 --> 00:00:04,400')
    expect(srt).toContain('01:01:01,500 --> 01:01:02,750')
    const back = parseSrt(srt)
    expect(back).toHaveLength(2)
    expect(back[0].start).toBeCloseTo(0.68, 3)
    expect(back[0].end).toBeCloseTo(4.4, 3)
    expect(back[1].text).toBe('Привет, мир')
  })

  it('accepts CRLF, dot separators, tags and skips broken blocks', () => {
    const src = '1\r\n00:00:01.5 --> 00:00:02.25\r\n<i>Hello</i>\r\nworld\r\n\r\n2\r\nbroken\r\n\r\n3\r\n00:00:05,000 --> 00:00:04,000\r\nbackwards\r\n'
    const r = parseSrt(src)
    expect(r).toEqual([{ start: 1.5, end: 2.25, text: 'Hello\nworld' }])
  })
})

describe('groupWords', () => {
  const w = (text: string, start: number, end = start + 0.3) => ({ text, start, end })
  it('breaks on length, pauses and sentence ends', () => {
    const words = [w('one', 0), w('two', 0.35), w('three.', 0.7), w('four', 1.1), w('five', 2.5), w('sixsixsix', 2.85), w('seven', 3.2)]
    const lines = groupWords(words, 12).map((l) => l.map((x) => x.text).join(' '))
    expect(lines).toEqual(['one two', 'three.', 'four', 'five', 'sixsixsix', 'seven'])
  })
  it('keeps every word exactly once and in order', () => {
    const words = Array.from({ length: 50 }, (_, i) => w(`w${i}`, i * 0.4))
    const flat = groupWords(words, 20).flat()
    expect(flat.map((x) => x.text)).toEqual(words.map((x) => x.text))
  })
})
