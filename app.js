/* ggsel Монтажёр — всё работает в браузере (ffmpeg.wasm), видео никуда не загружается. */
'use strict';

const AN_W = 108;
const ST = { ffmpeg: null, loading: null, logs: [], onLog: null };

// ------------------------------------------------------------------ ffmpeg
async function getFFmpeg(status) {
  if (ST.ffmpeg) return ST.ffmpeg;
  if (ST.loading) return ST.loading;
  ST.loading = (async () => {
    const { FFmpeg } = FFmpegWASM;
    const ff = new FFmpeg();
    ff.on('progress', ({ time }) => { if (ST.onProgress && time > 0) ST.onProgress(time / 1e6); });
    ff.on('log', ({ message }) => {
      ST.logs.push(message);
      if (ST.logs.length > 4000) ST.logs.splice(0, 2000);
      if (ST.onLog) ST.onLog(message);
    });
    // На iPhone/iPad многопоточный движок может зависать в Safari — там берём обычный
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    ST.ios = ios;
    const mt = !ios && self.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
    const base = new URL(mt ? 'core-mt/' : 'core/', location.href).href;
    status && status('Загружаю видеодвижок (≈30 МБ, один раз)…');
    const cfg = { coreURL: base + 'ffmpeg-core.js', wasmURL: base + 'ffmpeg-core.wasm' };
    if (mt) cfg.workerURL = base + 'ffmpeg-core.worker.js';
    await ff.load(cfg);
    ST.ffmpeg = ff;
    ST.multithread = mt;
    return ff;
  })();
  return ST.loading;
}

async function run(args, onLog, onProgress) {
  const ff = ST.ffmpeg;
  ST.logs = [];
  ST.onLog = onLog || null;
  ST.onProgress = onProgress || null;
  const code = await ff.exec(args);
  ST.onLog = null;
  ST.onProgress = null;
  return { code, log: ST.logs.join('\n') };
}

class ProcessError extends Error {}

async function mustRun(args, onLog, onProgress) {
  const r = await run(args, onLog, onProgress);
  if (r.code !== 0) throw new ProcessError(r.log.split('\n').slice(-12).join('\n'));
  return r;
}

async function readAndDelete(name) {
  const d = await ST.ffmpeg.readFile(name);
  await ST.ffmpeg.deleteFile(name).catch(() => {});
  return d;
}

// ------------------------------------------------------------------ сведения о файле
async function probe(name) {
  try {
    await ST.ffmpeg.ffprobe(['-v', 'error', '-show_entries',
      'format=duration:stream=codec_type,width,height,r_frame_rate,avg_frame_rate:stream_tags=rotate:stream_side_data=rotation',
      '-of', 'json', '-i', name, '-o', 'probe.json']);
  } catch (e) { /* код возврата ffprobe в wasm всегда -1 */ }
  let j;
  try { j = JSON.parse(new TextDecoder().decode(await readAndDelete('probe.json'))); }
  catch (e) { throw new ProcessError('Не удалось прочитать файл — это точно видео?'); }
  const streams = j.streams || [];
  const v = streams.find(x => x.codec_type === 'video');
  if (!v) throw new ProcessError('В файле нет видеодорожки.');
  const dur = parseFloat((j.format || {}).duration);
  if (!(dur > 0)) throw new ProcessError('Не удалось узнать длину видео.');
  const rate = r => { const [a, b] = String(r || '0/0').split('/').map(Number); return b ? a / b : 0; };
  let fps = rate(v.avg_frame_rate) || rate(v.r_frame_rate);
  if (!(fps > 0 && fps <= 120)) fps = 30;
  let w = v.width, h = v.height;
  let rot = (v.tags && v.tags.rotate) || 0;
  for (const sd of (v.side_data_list || [])) if (sd.rotation !== undefined) rot = sd.rotation;
  if ([90, 270].includes(Math.abs(+rot))) [w, h] = [h, w];
  return { duration: dur, w, h, fps: Math.round(fps * 1000) / 1000,
           hasAudio: streams.some(x => x.codec_type === 'audio') };
}

async function grayFrames(name, info) {
  const ah = Math.max(2, Math.round(AN_W * info.h / info.w / 2) * 2);
  await mustRun(['-v', 'error', '-i', name, '-vf', `fps=${info.fps},scale=${AN_W}:${ah},format=gray`,
    '-f', 'rawvideo', 'gray.raw']);
  const data = await readAndDelete('gray.raw');
  return { data, n: Math.floor(data.length / (ah * AN_W)), h: ah, w: AN_W };
}

async function audioRms(name, hasAudio, nBins) {
  const out = new Float32Array(nBins);
  if (!hasAudio) return out;
  await mustRun(['-v', 'error', '-i', name, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', 'a.raw']);
  const raw = await readAndDelete('a.raw');
  const a = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 2));
  const n = Math.min(nBins, Math.floor(a.length / 200));
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * 200; k < i * 200 + 200; k++) s += a[k] * a[k];
    out[i] = Math.sqrt(s / 200);
  }
  return out;
}

async function meanVolume(name) {
  // средняя громкость (как volumedetect): RMS по всем отсчётам, в дБ
  const r = await run(['-v', 'error', '-i', name, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', 'mv.raw']);
  if (r.code !== 0) return null;
  const raw = await readAndDelete('mv.raw');
  const a = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 2));
  if (!a.length) return null;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * a[i];
  const rms = Math.sqrt(s / a.length) / 32768;
  return rms > 0 ? 20 * Math.log10(rms) : -91;
}

// ------------------------------------------------------------------ поиск чужой рекламы
function regionStats(fr, y0, y1, x0, x1) {
  const { data, n, h, w } = fr;
  const fs = h * w, size = (y1 - y0) * (x1 - x0);
  const bright = new Float32Array(n), d = new Float32Array(Math.max(0, n - 1));
  for (let f = 0; f < n; f++) {
    let s = 0, sd = 0;
    const o = f * fs, p = (f + 1) * fs;
    const hasNext = f < n - 1;
    for (let y = y0; y < y1; y++) {
      const row = y * w;
      for (let x = x0; x < x1; x++) {
        const v = data[o + row + x];
        s += v;
        if (hasNext) sd += Math.abs(data[p + row + x] - v);
      }
    }
    bright[f] = s / size;
    if (hasNext) d[f] = sd / size;
  }
  return { bright, d };
}

function regionCorr(fr, a, b, y0, y1, x0, x1) {
  const { data, h, w } = fr;
  const fs = h * w;
  let sa = 0, sb = 0, cnt = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    sa += data[a * fs + y * w + x]; sb += data[b * fs + y * w + x]; cnt++;
  }
  const ma = sa / cnt, mb = sb / cnt;
  let num = 0, da = 0, db = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const va = data[a * fs + y * w + x] - ma, vb = data[b * fs + y * w + x] - mb;
    num += va * vb; da += va * va; db += vb * vb;
  }
  const den = Math.sqrt(da * db);
  return den > 0 ? num / den : 0;
}

function findPausedIn(fr, fps, y0, y1, x0, x1) {
  const { bright, d } = regionStats(fr, y0, y1, x0, x1);
  const found = [], minLen = Math.floor(2.5 * fps);
  let i = 0;
  while (i < d.length) {
    if (!(d[i] < 0.8)) { i++; continue; }
    let j = i;
    while (j < d.length && d[j] < 0.8) j++;
    let s = i;
    const e = j;
    if (e - s + 1 >= minLen && s >= 3) {
      let ref = 0, c = 0;
      for (let k = Math.max(0, s - 12); k < s - 1; k++) { ref += bright[k]; c++; }
      ref /= Math.max(1, c);
      let mean = 0;
      for (let k = s; k <= e; k++) mean += bright[k];
      mean /= (e - s + 1);
      let corr = -1;
      for (let k = Math.max(0, s - 6); k < s; k++) corr = Math.max(corr, regionCorr(fr, e, k, y0, y1, x0, x1));
      if (ref > 8 && mean < 0.85 * ref && corr > 0.6) {
        const lim = s - Math.floor(fps * 0.3);
        while (s > 1 && s > lim && bright[s - 1] < 0.9 * ref) s--;
        found.push([s, e + 1]);
      }
    }
    i = j;
  }
  return found;
}

function findPausedAds(fr, fps) {
  const { h, w } = fr;
  const a = findPausedIn(fr, fps, Math.floor(h * 0.03), Math.floor(h * 0.33), 0, w);
  const b = findPausedIn(fr, fps, Math.floor(h * 0.03), Math.floor(h * 0.97), 0, Math.max(4, Math.floor(w * 0.09)));
  const all = a.concat(b).sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const [s, e] of all) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1] + 2) { last[0] = Math.min(last[0], s); last[1] = Math.max(last[1], e); }
    else merged.push([s, e]);
  }
  return merged;
}

// ------------------------------------------------------------------ выбор места вставки
function planTargets(rules, cleanDur, adLen) {
  if (rules === 'topskin') {
    if (cleanDur < 60) return [[cleanDur / 2, cleanDur / 2 - 2, cleanDur / 2 + 2]];
    const out = [];
    for (let k = 0; k < Math.floor(cleanDur / 60); k++) {
      const t = 30 + 60 * k - k * adLen;
      out.push([t, t - 2, t + 2]);
    }
    return out;
  }
  const mid = cleanDur / 2;
  const out = [cleanDur > 60 ? [Math.min(mid, 37), 10, 39.5] : [mid, mid - 2.5, mid + 2.5]];
  if (cleanDur >= 180) {
    const t = 150 - adLen;
    out.push([t, 120 - adLen, 179 - 2 * adLen]);
  }
  return out;
}

function frameDiff(fr, a, b) {
  const fs = fr.h * fr.w, d = fr.data;
  let s = 0;
  for (let i = 0; i < fs; i++) s += Math.abs(d[a * fs + i] - d[b * fs + i]);
  return s / fs;
}

function choosePoints(fr, rms, fps, keepMap, seams, targets) {
  const nClean = keepMap.length;
  let tot = 0;
  for (const v of rms) tot += v * v;
  const overall = Math.sqrt(tot / Math.max(1, rms.length)) || 1;
  const seamSet = new Set(seams);
  const chosen = [];
  for (const [tgt, lo, hi] of targets) {
    let best = null, bestCost = 1e9;
    const a = Math.max(1, Math.floor(lo * fps));
    const b = Math.min(nClean - Math.floor(fps), Math.floor(hi * fps));
    for (let c = a; c <= b; c++) {
      if (chosen.some(p => Math.abs(c - p) < fps * 8)) continue;
      const o = keepMap[c];
      const k = Math.floor(o / fps / 0.025);
      let q = 1;
      if (k < rms.length) {
        let s = 0, cnt = 0;
        for (let i = Math.max(0, k - 1); i < Math.min(rms.length, k + 2); i++) { s += rms[i]; cnt++; }
        q = s / cnt / overall;
      }
      const cut = frameDiff(fr, o, keepMap[c - 1]) > 30;
      let cost = Math.abs(c / fps - tgt) * 0.6 + q * 3 - (cut ? 0.6 : 0);
      if (seamSet.has(c)) cost -= 1.5;
      if (cost < bestCost) { best = c; bestCost = cost; }
    }
    if (best === null) best = Math.floor(Math.min(Math.max(tgt, 1), nClean / fps - 1) * fps);
    chosen.push(best);
  }
  return chosen.sort((x, y) => x - y);
}

// ------------------------------------------------------------------ реклама
async function analyseAd(name) {
  const info = await probe(name);
  const sw = Math.floor(info.w / 4), sh = Math.floor(info.h / 4);
  await mustRun(['-v', 'error', '-i', name, '-vf', `fps=5,scale=${sw}:${sh}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'ad.raw']);
  const fr = await readAndDelete('ad.raw');
  const fs = sw * sh * 3, n = Math.floor(fr.length / fs);
  const corners = [];
  for (let f = 0; f < n; f++) for (const [cx, cy] of [[0, 0], [sw - 4, 0], [0, sh - 4], [sw - 4, sh - 4]])
    for (let y = cy; y < cy + 4; y++) for (let x = cx; x < cx + 4; x++) {
      const i = f * fs + (y * sw + x) * 3;
      corners.push([fr[i], fr[i + 1], fr[i + 2]]);
    }
  const med = ch => { const v = corners.map(c => c[ch]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const key = [med(0), med(1), med(2)];
  let spread = 0;
  for (let ch = 0; ch < 3; ch++) {
    const m = corners.reduce((s, c) => s + c[ch], 0) / corners.length;
    spread += Math.sqrt(corners.reduce((s, c) => s + (c[ch] - m) ** 2, 0) / corners.length);
  }
  spread /= 3;
  const sim = spread < 4 ? 0.08 : 0.16;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let f = 0; f < n; f++) for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const i = f * fs + (y * sw + x) * 3;
    if (Math.abs(fr[i] - key[0]) + Math.abs(fr[i + 1] - key[1]) + Math.abs(fr[i + 2] - key[2]) > 45) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  const bbox = x1 < 0 ? [0, 0, info.w, info.h] : [x0 * 4, y0 * 4, (x1 + 1) * 4, (y1 + 1) * 4];
  const hex = '0x' + key.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  return { info, key: hex, sim, blend: Math.round(sim * 0.75 * 1000) / 1000, bbox };
}

function adLayout(ad, W, H, scale) {
  const { w: aw, h: ah } = ad.info;
  const s = (W / aw) * scale;
  const sw = Math.round(aw * s / 2) * 2, sh = Math.round(ah * s / 2) * 2;
  const [x0, y0, x1, y1] = ad.bbox;
  const cx = (x0 + x1) / 2 * s, cy = (y0 + y1) / 2 * s;
  const ox = Math.round(W * 0.4815 - cx), oy = Math.round(H * 0.4323 - cy);
  return { w: sw, h: sh, x: ox, y: oy, top: Math.floor(oy + y0 * s), bottom: Math.floor(oy + y1 * s) };
}

let fontReady = null;
function loadFont() {
  if (!fontReady) {
    const f = new FontFace('InterX', 'url(assets/Inter-ExtraBold.otf)', { weight: '800' });
    fontReady = f.load().then(ff => { document.fonts.add(ff); }).catch(() => {});
  }
  return fontReady;
}

async function makeBackgrounds(frozenPng, W, H, lay, seconds, idx) {
  await loadFont();
  const bmp = await createImageBitmap(new Blob([frozenPng], { type: 'image/png' }));
  const base = document.createElement('canvas');
  base.width = W; base.height = H;
  const bc = base.getContext('2d');
  const blur = 7 * W / 1080, pad = Math.ceil(blur * 3);
  bc.filter = `blur(${blur}px) brightness(0.42)`;
  bc.drawImage(bmp, -pad, -pad, W + 2 * pad, H + 2 * pad);
  bc.filter = 'none';
  const f1 = Math.round(60 * W / 1080), f2 = Math.round(50 * W / 1080), stroke = Math.max(2, Math.round(4 * W / 1080));
  for (let k = 0; k < seconds; k++) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.drawImage(base, 0, 0);
    x.textAlign = 'center'; x.textBaseline = 'top'; x.lineJoin = 'round';
    const label = (text, y, size) => {
      x.font = `800 ${size}px InterX, "Segoe UI", Arial, sans-serif`;
      x.lineWidth = stroke * 2; x.strokeStyle = '#000'; x.strokeText(text, W / 2, y);
      x.fillStyle = '#fff'; x.fillText(text, W / 2, y);
    };
    label('Видео на паузе', Math.max(10, lay.top - Math.round(96 * W / 1080)) + f1 * 0.12, f1);
    label(`Видео продолжится через ${seconds - k}`, lay.bottom + Math.round(31 * W / 1080) + f2 * 0.12, f2);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    await ST.ffmpeg.writeFile(`bg${idx}_${String(k).padStart(3, '0')}.png`, new Uint8Array(await blob.arrayBuffer()));
  }
  return `bg${idx}_%03d.png`;
}

// ------------------------------------------------------------------ главная функция
async function processVideo(file, settings, adFile, progress) {
  const ff = await getFFmpeg(m => progress(1, m));
  const ext = (file.name.match(/\.[a-z0-9]+$/i) || ['.mp4'])[0].toLowerCase();
  const IN = 'input' + ext, AD = 'ad.mp4', OUT = 'output.mp4';
  const created = [IN, AD, OUT];
  try {
    progress(2, 'Читаю видео');
    await ff.writeFile(IN, new Uint8Array(await file.arrayBuffer()));
    const adBytes = adFile ? new Uint8Array(await adFile.arrayBuffer())
      : new Uint8Array(await (await fetch('assets/ad_ggsel.mp4')).arrayBuffer());
    await ff.writeFile(AD, adBytes);

    const rules = settings.rules, scale = settings.scale / 100;
    const speed = rules === 'ggsel' ? 1 : settings.speed;
    const info = await probe(IN);
    const fps = info.fps, W = info.w - (info.w % 2), H = info.h - (info.h % 2);
    progress(5, 'Разбираю кадры');
    const fr = await grayFrames(IN, info);
    const n = fr.n;
    if (n < fps * 5) throw new ProcessError('Видео слишком короткое.');
    const rms = await audioRms(IN, info.hasAudio, Math.floor(n / fps / 0.025) + 2);

    progress(10, 'Ищу чужую рекламу');
    const removed = settings.remove_ads ? findPausedAds(fr, fps) : [];
    const keep = new Uint8Array(n).fill(1);
    for (const [s, e] of removed) keep.fill(0, s, e);
    const keepMap = [];
    for (let i = 0; i < n; i++) if (keep[i]) keepMap.push(i);
    const lowerBound = v => { let lo = 0, hi = keepMap.length; while (lo < hi) { const m = (lo + hi) >> 1; if (keepMap[m] < v) lo = m + 1; else hi = m; } return lo; };
    const seams = removed.map(([, e]) => lowerBound(e)).filter(c => c > 0 && c < keepMap.length);
    const cleanDur = keepMap.length / fps;

    progress(13, 'Разбираю рекламу');
    const ad = await analyseAd(AD);
    const adDur = ad.info.duration / speed;
    const lay = adLayout(ad, W, H, scale);

    progress(16, 'Выбираю место вставки');
    const points = choosePoints(fr, rms, fps, keepMap, seams, planTargets(rules, cleanDur, adDur));

    const warnings = [];
    let gain = 0;
    const mvMain = info.hasAudio ? await meanVolume(IN) : null;
    const mvAd = ad.info.hasAudio ? await meanVolume(AD) : null;
    if (mvMain !== null && mvAd !== null && mvAd - mvMain > 8) {
      if (settings.fix_volume) gain = Math.round((mvAd - 3 - mvMain) * 10) / 10;
      else warnings.push(`Видео тише рекламы на ${Math.round(mvAd - mvMain)} дБ — реклама будет резко громче. Можно включить «Поднять громкость тихого видео».`);
    }

    const pieces = [];
    const cuts = [0, ...points, keepMap.length];
    for (let i = 0; i < cuts.length - 1; i++) {
      const seg = keepMap.slice(cuts[i], cuts[i + 1]);
      let st = 0;
      for (let k = 1; k <= seg.length; k++) {
        if (k === seg.length || seg[k] !== seg[k - 1] + 1) { pieces.push(['v', seg[st], seg[k - 1] + 1]); st = k; }
      }
      if (i < points.length) pieces.push(['ad', keepMap[points[i] - 1]]);
    }

    progress(20, 'Готовлю паузу');
    const seconds = Math.max(1, Math.ceil(adDur - 0.05));
    const inputs = ['-i', IN, '-i', AD];
    let nIn = 2;
    const bgIdx = [];
    let j = 0;
    for (const p of pieces) {
      if (p[0] !== 'ad') continue;
      const fz = `frozen${j}.png`;
      await mustRun(['-v', 'error', '-i', IN, '-vf', `fps=${fps},select=eq(n\\,${p[1]}),scale=${W}:${H}`, '-frames:v', '1', fz]);
      const png = await readAndDelete(fz);
      const patt = await makeBackgrounds(png, W, H, lay, seconds, j);
      for (let k = 0; k < seconds; k++) created.push(`bg${j}_${String(k).padStart(3, '0')}.png`);
      bgIdx.push(nIn);
      inputs.push('-framerate', '1', '-i', patt);
      nIn++; j++;
    }

    const nv = pieces.filter(p => p[0] === 'v').length, na = pieces.length - nv;
    const af = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
    const g = [`[0:v]fps=${fps},scale=${W}:${H},setsar=1,format=yuv420p,split=${nv}` + [...Array(nv)].map((_, i) => `[sv${i}]`).join('')];
    if (info.hasAudio) g.push(`[0:a]${af},asplit=${nv}` + [...Array(nv)].map((_, i) => `[sa${i}]`).join(''));
    if (na) {
      g.push(`[1:v]setpts=PTS/${speed},fps=${fps},colorkey=${ad.key}:${ad.sim}:${ad.blend},scale=${lay.w}:${lay.h},split=${na}` + [...Array(na)].map((_, i) => `[ak${i}]`).join(''));
      if (ad.info.hasAudio) g.push(`[1:a]${af},atempo=${speed},asplit=${na}` + [...Array(na)].map((_, i) => `[aa${i}]`).join(''));
    }
    let concat = '', vi = 0, ai = 0;
    pieces.forEach((p, k) => {
      if (p[0] === 'v') {
        const [, a, b] = p, ta = a / fps, tb = b / fps, len = tb - ta;
        g.push(`[sv${vi}]trim=start_frame=${a}:end_frame=${b},setpts=PTS-STARTPTS[v${k}]`);
        if (info.hasAudio) {
          const gs = gain ? `,volume=${gain}dB,alimiter=limit=0.97` : '';
          g.push(`[sa${vi}]atrim=${ta.toFixed(6)}:${tb.toFixed(6)},asetpts=PTS-STARTPTS${gs},afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, len - 0.03).toFixed(6)}:d=0.03[a${k}]`);
        } else {
          g.push(`anullsrc=r=48000:cl=stereo,atrim=0:${len.toFixed(6)},asetpts=PTS-STARTPTS[a${k}]`);
        }
        vi++;
      } else {
        g.push(`[${bgIdx[ai]}:v]fps=${fps},trim=duration=${adDur.toFixed(6)},setpts=PTS-STARTPTS,format=yuv420p[bg${k}]`);
        g.push(`[ak${ai}]trim=duration=${adDur.toFixed(6)},setpts=PTS-STARTPTS[akt${k}]`);
        g.push(`[bg${k}][akt${k}]overlay=${lay.x}:${lay.y}:format=auto,format=yuv420p,setsar=1[v${k}]`);
        const src = ad.info.hasAudio ? `[aa${ai}]` : 'anullsrc=r=48000:cl=stereo,';
        g.push(`${src}atrim=0:${adDur.toFixed(6)},asetpts=PTS-STARTPTS,apad=whole_dur=${adDur.toFixed(6)}[a${k}]`);
        ai++;
      }
      concat += `[v${k}][a${k}]`;
    });
    g.push(`${concat}concat=n=${pieces.length}:v=1:a=1[vout][aout]`);

    const total = cleanDur + adDur * na;
    progress(25, 'Монтирую');
    const onTime = t => { if (total > 0) progress(25 + Math.min(70, t / total * 70), 'Монтирую'); };
    await mustRun([...inputs, '-filter_complex', g.join(';'), '-map', '[vout]', '-map', '[aout]',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(fps),
      '-c:a', 'aac', '-b:a', '192k', OUT], msg => {
      const m = msg.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m) onTime(+m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]));
    }, onTime);

    const inserted = [];
    let tOut = 0;
    for (const p of pieces) {
      if (p[0] === 'v') tOut += (p[2] - p[1]) / fps;
      else { inserted.push(Math.round(tOut * 100) / 100); tOut += adDur; }
    }
    progress(96, 'Делаю превью');
    const preview = await makePreview(OUT, inserted, adDur);
    const out = await ff.readFile(OUT);
    return {
      blob: new Blob([out], { type: 'video/mp4' }), preview,
      result: {
        durationClean: cleanDur, durationOut: tOut, gain, warnings,
        removed: removed.map(([s, e]) => [s / fps, e / fps]),
        inserted: inserted.map(t => [t, t + adDur]),
      },
    };
  } finally {
    for (const f of created) await ST.ffmpeg.deleteFile(f).catch(() => {});
  }
}

async function makePreview(out, inserted, adDur) {
  const rows = [];
  for (const t of inserted) {
    const row = [];
    for (const dt of [-0.07, 0.1, adDur * 0.4, adDur - 0.05, adDur + 0.1]) {
      await mustRun(['-v', 'error', '-ss', Math.max(0, t + dt).toFixed(3), '-i', out, '-frames:v', '1', '-vf', 'scale=216:-2', 'pv.jpg']);
      row.push(await createImageBitmap(new Blob([await readAndDelete('pv.jpg')], { type: 'image/jpeg' })));
    }
    rows.push(row);
  }
  if (!rows.length) return null;
  const h = rows[0][0].height;
  const c = document.createElement('canvas');
  c.width = 216 * 5; c.height = h * rows.length;
  const x = c.getContext('2d');
  rows.forEach((row, r) => row.forEach((im, i) => x.drawImage(im, 216 * i, h * r)));
  return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
}

window.GG = { processVideo, getFFmpeg, ProcessError };
