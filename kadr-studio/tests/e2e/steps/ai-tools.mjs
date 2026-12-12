const summary = () => win.evaluate(() => { const { useProject, useUI } = window.__kadr; const p = useProject.getState().project; const ui = useUI.getState(); return JSON.stringify({ clips: Object.values(p.clips).sort((a, b) => a.start - b.start).map((c) => [c.type, c.name, +c.start.toFixed(2), +c.duration.toFixed(2), c.in !== undefined ? +c.in.toFixed(2) : null, Object.keys(c.keyframes ?? {}).map((k) => k + ':' + c.keyframes[k].length).join(' ')]), markers: (p.markers ?? []).map((m) => [+m.time.toFixed(2), m.label ?? m.name]), media: p.media.map((m) => [m.name, m.kind, m.width, m.height, m.hasAlpha ?? '']), toasts: ui.toasts.map((t) => t.text ?? t.message), size: [p.settings.width, p.settings.height] }) })
const fresh = async (files) => win.evaluate(async ({ M, files }) => {
  const { A, useProject, useUI } = window.__kadr
  useProject.setState({ dirty: false }); await A.newProjectAction(); useUI.setState({ toasts: [] })
  const it = await A.importFiles(files.map((f) => `${M}/${f}`)); for (const m of it) A.addMediaToTimeline(m.id)
  const p = useProject.getState().project; useUI.getState().select(Object.keys(p.clips).slice(0, 1))
}, { M, files })
const run = async (label, code) => { const t = Date.now(); try { await win.evaluate(code) } catch (e) { console.log(label, 'THREW', e.message) } console.log(`== ${label} (${((Date.now() - t) / 1000).toFixed(1)}s)`, await summary()) }
export default async ({ win: w, shot, M: m }) => {
  globalThis.win = w; globalThis.M = m
  await fresh(['scenes.mp4'])
  await run('scenes', () => window.__kadr.AI.detectScenesAndSplit(0.3))
  await fresh(['scenes.mp4'])
  await run('silence', () => window.__kadr.AI.removeSilence(-35, 0.6, 0.12))
  await fresh(['clipA.mp4'])
  await run('highlights', () => window.__kadr.AI.markHighlights(2, 2))
  await fresh(['person.mp4'])
  await run('reframe', async () => { const { useProject, AI } = window.__kadr; useProject.getState().edit('9:16', (d) => { d.settings.width = 1080; d.settings.height = 1920; d.settings.aspect = '9:16' }); await AI.smartReframe() })
  await fresh(['person.mp4'])
  await run('track', () => window.__kadr.AI.trackMotion())
  console.log(await win.evaluate(() => { const c = Object.values(window.__kadr.useProject.getState().project.clips)[0]; return JSON.stringify(Object.fromEntries(Object.entries(c.keyframes).map(([k, v]) => [k, v.filter((_, i) => i % 10 === 0).map((x) => [+x.t.toFixed(2), Math.round(x.v)])]))) }))
  await fresh(['green.png'])
  await run('upscale', () => window.__kadr.AI.upscaleSelected())
  await fresh(['person.mp4'])
  await run('bg-remove', () => window.__kadr.AI.removeBackground())
  await win.evaluate(() => window.__kadr.useUI.getState().setTime(1)); await win.waitForTimeout(2000); await shot('bg.png')
}
