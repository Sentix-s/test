export default async ({ win, shot, M }) => {
  await win.evaluate(async (M) => { const { A } = window.__kadr; const it = await A.importFiles([`${M}/speech.mp4`]); A.addMediaToTimeline(it[0].id) }, M)
  const t0 = Date.now()
  const r = await win.evaluate(async () => {
    const { AI, useProject, useUI } = window.__kadr
    await AI.autoCaptions({ language: 'en', model: 'onnx-community/whisper-tiny_timestamped', provider: 'local', templateId: 'cap-karaoke', maxChars: 32, selectionOnly: false })
    const p = useProject.getState().project
    return { toasts: useUI.getState().toasts.map((t) => t.text ?? t.message), caps: Object.values(p.clips).filter((c) => c.type === 'text').map((c) => [c.start.toFixed(2), c.duration.toFixed(2), c.text, (c.words ?? []).length]) }
  })
  console.log('captions in', (Date.now() - t0) / 1000, 's', JSON.stringify(r, null, 1))
  await win.evaluate(() => window.__kadr.useUI.getState().setTime(3))
  await win.waitForTimeout(2500)
  await shot('captions.png')
  console.log(await win.evaluate(() => window.__kadr.AI.toSrt(window.__kadr.AI.captionClips(window.__kadr.useProject.getState().project))))
}
