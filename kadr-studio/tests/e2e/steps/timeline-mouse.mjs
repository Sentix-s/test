// Real mouse on the timeline: drag media in, seek on the ruler, move a clip, trim an edge, rubber-band select, undo.
export default async ({ win, shot, M }) => {
  const errors = []
  win.on('pageerror', (e) => errors.push(e.message))
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const state = () => win.evaluate(() => { const { useProject, useUI } = window.__kadr; const p = useProject.getState().project; return { time: +useUI.getState().time.toFixed(2), sel: useUI.getState().selection.length, clips: Object.values(p.clips).sort((a, b) => a.start - b.start).map((c) => [c.name, c.trackId.slice(-3), +c.start.toFixed(2), +c.duration.toFixed(2)]) } })
  await win.evaluate(async (M) => { await window.__kadr.A.importFiles([`${M}/clipA.mp4`, `${M}/clipB.mp4`]) }, M)
  await win.waitForTimeout(800)
  // 1. drag both media cards onto the timeline
  const cards = win.locator('[data-testid=media-grid] > *')
  const tl = win.locator('[data-testid=timeline]')
  const tb = await tl.boundingBox()
  await cards.nth(0).dragTo(tl, { targetPosition: { x: 300, y: tb.height * 0.45 } })
  await cards.nth(1).dragTo(tl, { targetPosition: { x: 900, y: tb.height * 0.45 } })
  console.log('after drag-in', JSON.stringify(await state()))
  // 2. seek on the ruler
  const ruler = await win.locator('[data-testid=ruler]').boundingBox()
  await win.mouse.click(ruler.x + 400, ruler.y + ruler.height / 2)
  console.log('after ruler click', JSON.stringify((await state()).time))
  // 3. move the second clip right by 120 px
  const clips = win.locator('[data-testid=timeline-clip]')
  let b = await clips.nth(1).boundingBox()
  await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await win.mouse.down(); await win.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2, { steps: 5 }); await win.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2, { steps: 5 }); await win.mouse.up()
  console.log('after move', JSON.stringify(await state()))
  // 4. trim the first clip's right edge left by 100 px
  b = await clips.nth(0).boundingBox()
  await win.mouse.move(b.x + b.width - 3, b.y + b.height / 2)
  await win.mouse.down(); await win.mouse.move(b.x + b.width - 50, b.y + b.height / 2, { steps: 5 }); await win.mouse.move(b.x + b.width - 103, b.y + b.height / 2, { steps: 5 }); await win.mouse.up()
  console.log('after trim', JSON.stringify(await state()))
  // 5. rubber-band select over empty area below tracks
  await win.keyboard.press('Escape')
  const tracks = await win.locator('[data-testid=timeline-clip]').first().boundingBox()
  await win.mouse.move(tb.x + tb.width - 20, tracks.y + tracks.height + 30)
  await win.mouse.down(); await win.mouse.move(tb.x + 180, tracks.y - 2, { steps: 10 }); await win.mouse.up()
  console.log('after rubber band, selected', (await state()).sel)
  // 6. undo / redo with the keyboard
  await win.keyboard.press('Control+z'); console.log('after undo', JSON.stringify((await state()).clips))
  await win.keyboard.press('Control+Shift+z'); console.log('after redo', JSON.stringify((await state()).clips))
  await shot('timeline-mouse.png')
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors')
}
