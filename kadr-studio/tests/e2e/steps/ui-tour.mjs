// Clicks through every library tab and inspector tab; fails on console/page errors.
export default async ({ win, shot, M }) => {
  const errors = []
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(e.message))
  await win.evaluate(async (M) => {
    const { A, useUI } = window.__kadr
    const it = await A.importFiles([`${M}/clipA.mp4`, `${M}/clipB.mp4`])
    A.addMediaToTimeline(it[0].id); A.addMediaToTimeline(it[1].id)
    useUI.getState().setTime(1)
  }, M)
  for (const t of ['media', 'audio', 'text', 'stickers', 'effects', 'transitions', 'filters', 'captions', 'ai']) {
    await win.click(`[data-testid=tab-${t}]`)
    await win.waitForTimeout(t === 'effects' || t === 'filters' ? 2500 : 600)
    await shot(`tab-${t}.png`)
  }
  // select the first clip and walk the inspector tabs
  await win.evaluate(() => { const { useProject, useUI } = window.__kadr; const c = Object.values(useProject.getState().project.clips).sort((a, b) => a.start - b.start)[0]; useUI.getState().select([c.id]) })
  for (const name of ['video', 'audio', 'speed', 'color', 'animation', 'effects']) {
    await win.click(`[data-testid=itab-${name}]`, { timeout: 3000 }).catch((e) => errors.push(`no inspector tab ${name}: ${e.message.split('\n')[0]}`))
    await win.waitForTimeout(400)
    await shot(`insp-${name}.png`)
  }
  for (const d of ['export', 'settings', 'projects', 'history', 'shortcuts', 'ai-settings']) {
    await win.evaluate((d) => window.__kadr.useUI.getState().set({ dialog: d }), d)
    await win.waitForTimeout(700)
    await shot(`dlg-${d}.png`)
    await win.evaluate(() => window.__kadr.useUI.getState().set({ dialog: null }))
  }
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors')
}
