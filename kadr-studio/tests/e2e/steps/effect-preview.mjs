export default async ({ win, shot, M }) => {
  await win.evaluate(async (M) => { const { A } = window.__kadr; const it = await A.importFiles([`${M}/clipA.mp4`]); A.addMediaToTimeline(it[0].id); window.__kadr.useUI.getState().setTime(2); A.addEffect('vignetteFx', { amount: 0.8, size: 0.6, softness: 0.4 }) }, M)
  await win.waitForTimeout(3000)
  await shot('probe3.png')
}
