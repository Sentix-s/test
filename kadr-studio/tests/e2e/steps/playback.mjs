// Real playback: clock advances, video elements play, audio context runs; proxies; loop.
import { execFileSync } from 'node:child_process'
export default async ({ win, shot, M }) => {
  const errors = []
  win.on('pageerror', (e) => errors.push(e.message))
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const id = await win.evaluate(async (M) => { const { A } = window.__kadr; const it = await A.importFiles([`${M}/clipA.mp4`, `${M}/clipB.mp4`]); A.addMediaToTimeline(it[0].id); A.addMediaToTimeline(it[1].id); return it[0].id }, M)
  await win.waitForTimeout(1500)
  const r = await win.evaluate(async () => {
    const { player, useUI } = window.__kadr
    useUI.getState().setTime(6.5)
    player.play()
    const t0 = performance.now()
    await new Promise((r) => setTimeout(r, 3000))
    const wall = (performance.now() - t0) / 1000
    const s = useUI.getState()
    const vids = [...player.provider.videos.values()].map((v) => ({ paused: v.el.paused, t: +v.el.currentTime.toFixed(2) }))
    const res = { playing: s.playing, time: +s.time.toFixed(2), wall: +wall.toFixed(2), fps: player.fps, audioState: player.audio?.ctx.state, vids }
    player.pause()
    return res
  })
  console.log('playback', JSON.stringify(r))
  const ok = r.playing && Math.abs(r.time - (6.5 + r.wall)) < 0.4
  console.log('clock advanced correctly across the cut:', ok)
  // proxy
  await win.evaluate(async (id) => { await window.__kadr.A.createProxy(id) }, id)
  const px = await win.evaluate((id) => window.__kadr.useProject.getState().project.media.find((m) => m.id === id).proxyPath, id)
  console.log('proxy', px, px ? execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'compact', px]).toString().trim() : '')
  await win.evaluate(() => window.__kadr.useUI.setState({ useProxies: true }))
  await win.evaluate(() => window.__kadr.useUI.getState().setTime(2)); await win.waitForTimeout(1500)
  console.log('preview src with proxies', await win.evaluate(() => [...window.__kadr.player.provider.videos.values()].map((v) => decodeURIComponent(v.el.src).split('/').pop())))
  await shot('proxy.png')
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors')
}
