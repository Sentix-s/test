export default async ({ win, shot, M }) => {
  await win.evaluate(async (M) => {
    const { A, useProject, useUI } = window.__kadr
    const it = await A.importFiles([`${M}/moving.mp4`, `${M}/green.png`]); A.addMediaToTimeline(it[0].id)
    useUI.getState().setTime(0); A.addSticker('smile', 0)
    const p = useProject.getState().project
    const st = Object.values(p.clips).find((c) => c.type === 'sticker')
    // place the sticker on the moving block at t=0 (block centre ≈ (160,200) in 640x360)
    useProject.getState().edit('pos', (d) => { d.clips[st.id].transform.x = -160; d.clips[st.id].transform.y = 0; d.clips[st.id].transform.scale = 0.15 })
    useUI.getState().select([st.id])
    await window.__kadr.AI.trackMotion()
    useUI.getState().setTime(5); A.addMediaToTimeline(it[1].id, 4)
  }, M)
  console.log(await win.evaluate(() => { const c = Object.values(window.__kadr.useProject.getState().project.clips).find((c) => c.type === 'sticker'); return JSON.stringify({ toasts: window.__kadr.useUI.getState().toasts.map((t) => t.text ?? t.message), kf: Object.fromEntries(Object.entries(c.keyframes).map(([k, v]) => [k, v.filter((_, i) => i % 8 === 0).map((x) => [+x.t.toFixed(2), Math.round(x.v)])])) }) }))
  await win.evaluate(() => window.__kadr.useUI.getState().setTime(3)); await win.waitForTimeout(2000); await shot('track.png')
  await win.evaluate(() => window.__kadr.useUI.getState().setTime(5)); await win.waitForTimeout(1500); await shot('image.png')
}
