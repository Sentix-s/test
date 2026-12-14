/*
  New Year decorations. Active automatically from 1 December to 14 January
  (Armenia celebrates until Old New Year). Force on/off for testing: ?holiday=1 / ?holiday=0
  Remove this file and css/holiday.css to drop the feature entirely.
*/
(function () {
  'use strict';

  const now = new Date();
  const q = new URLSearchParams(location.search).get('holiday');
  const inSeason = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 14);
  if (q === '0' || (!inSeason && q !== '1')) return;

  const root = document.documentElement;
  root.classList.add('holiday');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };
  const $ = (s, r = document) => r.querySelector(s);

  // New Year in Yerevan (UTC+4)
  const nyYear = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  const target = Date.parse(`${nyYear}-01-01T00:00:00+04:00`);

  const T = {
    en: { before: `Countdown to ${nyYear}`, after: `Happy New Year ${nyYear}!`, d: 'd', h: 'h', m: 'm', snow: 'Toggle snowfall' },
    ru: { before: `До Нового ${nyYear} года`, after: `С Новым ${nyYear} годом!`, d: 'д', h: 'ч', m: 'м', snow: 'Включить или выключить снег' },
    hy: { before: `Մինչև ${nyYear} Նոր տարի`, after: `Շնորհավոր Նոր ${nyYear} տարի`, d: 'օր', h: 'ժ', m: 'ր', snow: 'Միացնել կամ անջատել ձյունը' }
  };
  let lang = 'en';

  const FLAKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.6 10.3L7 9.3 6 5.9M20.4 13.7L17 14.7l1 3.4M3.6 13.7L7 14.7 6 18.1M20.4 10.3L17 9.3l1-3.4"/></svg>';

  /* ---------- greeting pill + countdown ---------- */
  const heroContent = $('.hero-content');
  const pill = document.createElement('div');
  pill.className = 'ny-pill reveal';
  pill.innerHTML = `${FLAKE.replace('<svg', '<svg class="flake"')}<span class="ny-text"></span><span class="ny-sep"></span><span class="ny-count"></span>`;
  pill.querySelector('.flake').setAttribute('aria-hidden', 'true');
  if (heroContent) heroContent.prepend(pill);

  const pad = n => String(n).padStart(2, '0');
  function tick() {
    const t = T[lang], left = target - Date.now();
    pill.querySelector('.ny-text').textContent = left > 0 ? t.before : t.after;
    const c = pill.querySelector('.ny-count'), sep = pill.querySelector('.ny-sep');
    if (left > 0) {
      const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60;
      c.innerHTML = `<span><b>${d}</b><span>${t.d}</span></span><span><b>${pad(h)}</b><span>${t.h}</span></span><span><b>${pad(m)}</b><span>${t.m}</span></span>`;
      c.style.display = sep.style.display = '';
    } else {
      c.style.display = sep.style.display = 'none';
    }
  }
  setInterval(tick, 30000);

  /* ---------- hanging ornaments ---------- */
  const hero = $('#hero');
  if (hero) {
    const orns = [
      { x: 4, len: 60, s: 58, c: 'ball-silver', sw: 5.5, dl: 0 },
      { x: 32, len: 160, s: 84, c: 'ball-teal', sw: 6.5, dl: -1.2 },
      { x: 18, len: 30, s: 54, c: 'star', sw: 5, dl: -2.4 },
      { x: 48, len: 90, s: 70, c: 'ball-ribbed', sw: 7, dl: -0.6 },
      { x: 62, len: 230, s: 56, c: 'flake', sw: 8, dl: -1.8 },
      { x: 78, len: 70, s: 76, c: 'ball-peach', sw: 6, dl: -3.1 },
      { x: 92, len: 160, s: 46, c: 'star', sw: 5.4, dl: -0.9 }
    ];
    const wrap = document.createElement('div');
    wrap.className = 'ornaments';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = orns.map(o =>
      `<div class="orn ${o.c}" style="left:${o.x}%;--len:${o.len}px;--s:${o.s}px;--sw:${o.sw}s;--dl:${o.dl}s"><i>${o.c === 'flake' ? FLAKE : ''}</i></div>`
    ).join('');
    hero.appendChild(wrap);
  }

  /* ---------- garland under the header ---------- */
  const header = $('#header');
  const garland = document.createElement('div');
  garland.className = 'garland';
  garland.setAttribute('aria-hidden', 'true');
  if (header) header.appendChild(garland);
  function drawGarland() {
    const w = header.clientWidth, seg = w < 600 ? 100 : 150, n = Math.ceil(w / seg);
    let path = '', bulbs = '';
    const kinds = ['s', 'p', 'm'];
    let k = 0;
    for (let i = 0; i < n; i++) {
      const x0 = i * seg, x1 = x0 + seg, cx = x0 + seg / 2;
      path += `${i ? '' : `M${x0},1 `}Q${cx},30 ${x1},1 `;
      [0.2, 0.4, 0.6, 0.8].forEach((tt, j) => {
        const x = (1 - tt) * (1 - tt) * x0 + 2 * (1 - tt) * tt * cx + tt * tt * x1;
        const y = (1 - tt) * (1 - tt) * 1 + 2 * (1 - tt) * tt * 30 + tt * tt * 1;
        bulbs += `<ellipse class="bulb ${kinds[k++ % 3]}" cx="${x.toFixed(1)}" cy="${(y + 6).toFixed(1)}" rx="4" ry="5.6" style="animation-delay:${((i * 4 + j) % 7) * -0.45}s"/>`;
      });
    }
    garland.innerHTML = `<svg width="${w}" height="44" viewBox="0 0 ${w} 44"><path class="wire" d="${path}"/>${bulbs}</svg>`;
  }

  /* ---------- snow caps on program cards & drift above footer ---------- */
  const capPath = 'M0,14 C8,4 18,3 28,9 C38,15 46,4 60,6 C74,8 80,15 94,10 C106,6 116,2 130,8 C142,13 150,5 164,6 C178,7 186,14 200,9 L200,22 L0,22 Z';
  document.querySelectorAll('.package').forEach(p => {
    const s = document.createElement('span');
    s.className = 'snowcap';
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = `<svg viewBox="0 0 200 22" preserveAspectRatio="none"><path d="${capPath}" fill="#fff"/></svg>`;
    p.prepend(s);
  });
  const footer = $('footer');
  if (footer) {
    const d = document.createElement('div');
    d.className = 'drift';
    d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<svg viewBox="0 0 1200 46" preserveAspectRatio="none"><path fill="#fbfaf8" d="M0,0 H1200 V18 C1130,40 1060,30 990,22 C920,14 860,38 780,36 C700,34 650,16 570,20 C490,24 440,44 350,40 C260,36 220,14 140,18 C80,21 40,34 0,30 Z"/><path fill="#fff" opacity=".5" d="M0,0 H1200 V10 C1100,26 1000,16 900,14 C800,12 720,28 600,24 C480,20 400,8 300,14 C200,20 100,28 0,18 Z"/></svg>';
    footer.prepend(d);
  }

  /* ---------- snowfall ---------- */
  const cv = document.createElement('canvas');
  cv.id = 'snow';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'snow-toggle';
  toggle.innerHTML = FLAKE;
  document.body.appendChild(toggle);

  let snowOn = store.get('longevitySnow') !== 'off';
  root.classList.toggle('no-snow', !snowOn);
  toggle.setAttribute('aria-pressed', String(snowOn));

  const ctx = cv.getContext && cv.getContext('2d');
  let W = 0, H = 0, flakes = [], raf = 0, wind = 0, windT = 0;
  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(W < 600 ? 50 : 110, (W * H) / 12000));
    flakes = Array.from({ length: n }, () => mk(true));
  }
  function mk(anywhere) {
    const crystal = Math.random() < 0.24;
    const r = crystal ? 7 + Math.random() * 8 : 1.2 + Math.random() * 3.2;
    return {
      x: Math.random() * W, y: anywhere ? Math.random() * H : -12, r, crystal,
      vy: crystal ? 0.35 + Math.random() * 0.4 : 0.3 + r * 0.22,
      ph: Math.random() * 6.28, amp: 0.3 + Math.random() * 0.7,
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.01,
      a: 0.55 + Math.random() * 0.4
    };
  }
  function drawCrystal(f) {
    ctx.save();
    ctx.translate(f.x, f.y); ctx.rotate(f.rot);
    ctx.strokeStyle = `rgba(120,175,171,${f.a * 0.55})`; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      if (pass) { ctx.strokeStyle = `rgba(255,255,255,${f.a})`; ctx.lineWidth = 1.4; }
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(0, -f.r);
        ctx.moveTo(0, -f.r * 0.55); ctx.lineTo(f.r * 0.28, -f.r * 0.8);
        ctx.moveTo(0, -f.r * 0.55); ctx.lineTo(-f.r * 0.28, -f.r * 0.8);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function frame() {
    ctx.clearRect(0, 0, W, H);
    windT += 0.003; wind = Math.sin(windT) * 0.35;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.ph += 0.012; f.rot += f.vr;
      f.y += f.vy; f.x += Math.sin(f.ph) * f.amp * 0.5 + wind;
      if (f.y > H + 12 || f.x < -20 || f.x > W + 20) { flakes[i] = mk(false); continue; }
      if (f.crystal) { drawCrystal(f); continue; }
      ctx.fillStyle = `rgba(110,165,161,${f.a * 0.35})`;
      ctx.beginPath(); ctx.arc(f.x, f.y + 0.6, f.r + 0.9, 0, 6.283); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${f.a})`;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (ctx && !reduce && snowOn && !raf && !document.hidden) raf = requestAnimationFrame(frame); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; if (ctx) ctx.clearRect(0, 0, W, H); };

  toggle.addEventListener('click', () => {
    snowOn = !snowOn;
    store.set('longevitySnow', snowOn ? 'on' : 'off');
    root.classList.toggle('no-snow', !snowOn);
    toggle.setAttribute('aria-pressed', String(snowOn));
    snowOn ? start() : stop();
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  /* ---------- language ---------- */
  document.addEventListener('langchange', e => {
    lang = T[e.detail] ? e.detail : 'en';
    toggle.setAttribute('aria-label', T[lang].snow);
    toggle.title = T[lang].snow;
    tick();
  });

  /* ---------- init ---------- */
  tick();
  toggle.setAttribute('aria-label', T.en.snow);
  const setHH = () => { if (header && !header.classList.contains('scrolled')) root.style.setProperty('--hh', header.offsetHeight + 'px'); };
  setHH(); addEventListener('resize', setHH);
  if (header) { drawGarland(); addEventListener('resize', drawGarland); }
  if (ctx) { resize(); addEventListener('resize', resize); start(); }
})();
