(function () {
  'use strict';

  const I18N = window.I18N, C = window.CONTENT;
  const WA = '37494238651', MAIL = 'goharpetrossian@yahoo.com';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let lang = 'en';
  const t = k => (I18N[lang] && I18N[lang][k]) || I18N.en[k] || k;
  const item = key => (C[lang] && C[lang].items[key]) || C.en.items[key];
  const PKG_DAYS = { detox: 'days5', platinum: 'days7', biohack: 'days3' };
  const groupOf = key => Object.keys(C.order).find(g => C.order[g].includes(key));
  const titleOf = key => item(key).title || C.meta[key].name;
  const brandOf = key => {
    const g = groupOf(key);
    if (g === 'pkg') return t(PKG_DAYS[key]);
    if (g === 'svc') return String(C.order.svc.indexOf(key) + 1).padStart(2, '0') + ' / ' + t('nav_services');
    return C.meta[key].brand;
  };

  /* ---------------- LANGUAGE ---------------- */
  const screen = $('#languageScreen'), current = $('#langCurrent'), switcher = $('#langSwitcher');
  const langMap = { ru: 'RU', en: 'EN', hy: 'HY' };

  function applyLanguage(l, persist = true) {
    lang = I18N[l] ? l : 'en';
    document.documentElement.lang = lang;
    $$('[data-i18n]').forEach(el => { const v = I18N[lang][el.dataset.i18n]; if (v !== undefined) el.textContent = v; });
    $$('[data-i18n-placeholder]').forEach(el => { const v = I18N[lang][el.dataset.i18nPlaceholder]; if (v !== undefined) el.placeholder = v; });
    current.textContent = `${langMap[lang]} ▾`;
    if (persist) store.set('longevityLanguage', lang);
    screen.classList.add('hidden');
    switcher.classList.remove('open');
    renderServices(); renderFaq(); renderSelect();
    if (modalKey) renderModal(modalKey, false);
    document.dispatchEvent(new CustomEvent('langchange', { detail: lang }));
  }

  $$('[data-lang]').forEach(b => b.addEventListener('click', () => applyLanguage(b.dataset.lang)));
  current.addEventListener('click', e => { e.stopPropagation(); switcher.classList.toggle('open'); });
  document.addEventListener('click', e => { if (!switcher.contains(e.target)) switcher.classList.remove('open'); });

  /* ---------------- DYNAMIC LISTS ---------------- */
  function renderServices() {
    $('#servicesList').innerHTML = C.order.svc.map(k =>
      `<button class="service" type="button" data-open="svc:${k}"><span class="label">${esc(titleOf(k))}</span><span class="more"><i></i></span></button>`
    ).join('');
  }
  function renderFaq() {
    const openIdx = $$('.faq-item').findIndex(i => i.classList.contains('open'));
    $('#faqList').innerHTML = (C[lang] || C.en).faq.map(([q, a], i) =>
      `<div class="faq-item${i === openIdx ? ' open' : ''}"><button class="faq-q" type="button" aria-expanded="${i === openIdx}">${esc(q)}</button><div class="faq-a"><div><p>${esc(a)}</p></div></div></div>`
    ).join('');
  }
  $('#faqList').addEventListener('click', e => {
    const q = e.target.closest('.faq-q'); if (!q) return;
    const it = q.parentElement, was = it.classList.contains('open');
    $$('.faq-item').forEach(x => { x.classList.remove('open'); $('.faq-q', x).setAttribute('aria-expanded', 'false'); });
    if (!was) { it.classList.add('open'); q.setAttribute('aria-expanded', 'true'); }
  });
  function renderSelect() {
    const sel = $('#serviceSelect'), val = sel.value;
    const opt = k => `<option value="${k}">${esc(titleOf(k))}</option>`;
    sel.innerHTML = `<option value="">${esc(t('service_placeholder'))}</option>` +
      `<optgroup label="${esc(t('nav_technology'))}">${C.order.tech.map(opt).join('')}</optgroup>` +
      `<optgroup label="${esc(t('nav_services'))}">${C.order.svc.map(opt).join('')}</optgroup>` +
      `<optgroup label="${esc(t('nav_programs'))}">${C.order.pkg.map(opt).join('')}</optgroup>` +
      `<option value="other">${esc(t('service_other'))}</option>`;
    sel.value = val;
  }
  // marquee (language-independent)
  const words = C.order.tech.map(k => C.meta[k].name).concat(['PRP', 'IV THERAPY', 'NAD+', 'EXOSOMES']);
  const half = words.map(w => `<span>${esc(w)}</span>`).join('');
  $('#marquee').innerHTML = half + half;

  /* ---------------- MODAL ---------------- */
  const modal = $('#modal'), panel = $('#modalPanel');
  let modalKey = null, lastFocus = null;

  function factsHtml(f, isPkg) {
    const rows = isPkg
      ? [['f_duration', f.duration], ['f_format', f.format], ['f_price', f.price || t('price_request')]]
      : [['f_session', f.session], ['f_course', f.course], ['f_downtime', f.downtime], ['f_results', f.results]];
    return rows.map(([l, v]) => `<div class="m-fact"><span>${esc(t(l))}</span><b>${esc(v)}</b></div>`).join('');
  }
  const list = arr => `<ul class="m-list">${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const sec = (h, body) => `<div class="m-section"><h4>${esc(t(h))}</h4>${body}</div>`;

  function renderModal(key, animate = true) {
    const d = item(key), g = groupOf(key), isPkg = g === 'pkg';
    $('#mBrand').textContent = brandOf(key);
    $('#mTitle').textContent = titleOf(key);
    $('#mTagline').textContent = d.tag;

    let left = sec('m_what', `<p>${esc(d.what)}</p>`);
    if (isPkg) {
      left += sec('m_includes', list(d.includes));
      left += sec('m_days', `<ol class="m-days">${d.days.map(([a, b]) => `<li><b>${esc(a)}</b>${esc(b)}</li>`).join('')}</ol>`);
    } else {
      left += sec('m_how', `<p>${esc(d.how)}</p>`);
      left += sec('m_for', list(d.for));
    }
    let right = `<div class="m-facts">${factsHtml(d.facts, isPkg)}</div>`;
    if (d.areas) right += sec('m_areas', `<div class="m-chips">${d.areas.map(a => `<span>${esc(a)}</span>`).join('')}</div>`);
    right += sec('m_good', `<p>${esc(d.good)}</p>`);
    const waText = encodeURIComponent(`${t('wa_ask')} ${titleOf(key)}`);
    right += `<div class="m-cta"><button class="btn teal" type="button" data-book="${key}">${esc(t(isPkg ? 'm_book_pkg' : 'm_book'))} <span class="arr">→</span></button>` +
      `<a class="btn wa" href="https://wa.me/${WA}?text=${waText}" target="_blank" rel="noopener">${esc(t('m_ask'))}</a></div>`;
    right += `<p class="m-note">${esc(t('m_note'))}</p>`;
    $('#mBody').innerHTML = `<div>${left}</div><div>${right}</div>`;

    const arr = C.order[g], i = arr.indexOf(key);
    const prev = arr[(i - 1 + arr.length) % arr.length], next = arr[(i + 1) % arr.length];
    $('#mPrev').dataset.key = prev; $('#mNext').dataset.key = next;
    $('#mPrevLabel').textContent = titleOf(prev); $('#mNextLabel').textContent = titleOf(next);

    if (animate) { panel.classList.remove('swap'); void panel.offsetWidth; panel.classList.add('swap'); }
  }

  function openModal(key) {
    if (!C.en.items[key]) return;
    const wasOpen = !!modalKey;
    modalKey = key;
    renderModal(key, wasOpen);
    if (!wasOpen) {
      lastFocus = document.activeElement;
      modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false');
      document.body.classList.add('locked');
      setTimeout(() => panel.focus({ preventScroll: true }), 60);
    }
    panel.scrollTop = 0;
  }
  function closeModal() {
    if (!modalKey) return;
    modalKey = null;
    modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('locked');
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }

  document.addEventListener('click', e => {
    const o = e.target.closest('[data-open]');
    if (o) { openModal(o.dataset.open.split(':')[1]); return; }
    if (e.target.closest('[data-close]')) { closeModal(); return; }
    const nav = e.target.closest('#mPrev, #mNext');
    if (nav) { openModal(nav.dataset.key); return; }
    const b = e.target.closest('[data-book]');
    if (b) {
      const k = b.dataset.book;
      closeModal();
      $('#serviceSelect').value = k;
      const msg = $('#contactForm [name=message]');
      if (!msg.value) msg.value = `${t('msg_service')}: ${titleOf(k)}`;
      $('#contact').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      setTimeout(() => $('#contactForm [name=name]').focus({ preventScroll: true }), 700);
    }
  });
  document.addEventListener('keydown', e => {
    if (!modalKey) return;
    if (e.key === 'Escape') closeModal();
    else if (e.key === 'ArrowRight' && !/INPUT|TEXTAREA/.test(e.target.tagName)) openModal($('#mNext').dataset.key);
    else if (e.key === 'ArrowLeft' && !/INPUT|TEXTAREA/.test(e.target.tagName)) openModal($('#mPrev').dataset.key);
    else if (e.key === 'Tab') {
      const f = $$('button, a[href], [tabindex]:not([tabindex="-1"])', panel).filter(x => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === panel)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });

  /* ---------------- FORM ---------------- */
  const form = $('#contactForm');
  const toast = (msg) => { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3800); };

  function buildMessage() {
    const v = n => form.elements[n].value.trim();
    const svc = form.elements.service.value;
    const svcName = svc === 'other' ? t('service_other') : svc ? titleOf(svc) : '';
    const fields = [
      `${t('msg_name')}: ${v('name')}`, `${t('msg_phone')}: ${v('phone')}`,
      v('email') && `${t('msg_email')}: ${v('email')}`,
      svcName && `${t('msg_service')}: ${svcName}`,
      v('message') && `${t('msg_message')}: ${v('message')}`
    ].filter(Boolean);
    return `${t('msg_hello')}\n\n${fields.join('\n')}`;
  }
  function validate() {
    let ok = true;
    ['name', 'phone'].forEach(n => {
      const el = form.elements[n]; el.classList.remove('invalid');
      if (!el.value.trim()) { void el.offsetWidth; el.classList.add('invalid'); ok = false; }
    });
    const em = form.elements.email; em.classList.remove('invalid');
    if (em.value.trim() && !/^\S+@\S+\.\S+$/.test(em.value.trim())) { em.classList.add('invalid'); ok = false; }
    if (!ok) toast(t('form_error'));
    return ok;
  }
  function send(via) {
    if (!validate()) return;
    const text = buildMessage();
    if (via === 'mail') {
      window.location.href = `mailto:${MAIL}?subject=${encodeURIComponent(t('msg_subject'))}&body=${encodeURIComponent(text)}`;
    } else {
      window.open(`https://wa.me/${WA}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    }
    toast(t('form_ok'));
  }
  form.addEventListener('submit', e => { e.preventDefault(); send('wa'); });
  $('[data-via=mail]', form).addEventListener('click', () => send('mail'));
  form.addEventListener('input', e => e.target.classList.remove('invalid'));

  /* ---------------- HEADER / NAV ---------------- */
  const header = $('#header'), progress = $('#progress'), toTop = $('#toTop');
  const navLinks = $$('nav.main-nav a');
  const sections = navLinks.map(a => $(a.getAttribute('href'))).filter(Boolean);
  const burger = $('#burger');
  burger.addEventListener('click', () => {
    const open = document.body.classList.toggle('menu-open');
    burger.setAttribute('aria-expanded', open);
    document.body.classList.toggle('locked', open);
  });
  $$('#mobileMenu a').forEach(a => a.addEventListener('click', () => {
    document.body.classList.remove('menu-open', 'locked'); burger.setAttribute('aria-expanded', 'false');
  }));
  toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }));

  const parallaxImg = $('#parallaxImg'), steps = $('#steps');
  let ticking = false;
  function onScroll() {
    const y = window.scrollY, h = document.documentElement.scrollHeight - innerHeight;
    header.classList.toggle('scrolled', y > 40);
    progress.style.transform = `scaleX(${h > 0 ? y / h : 0})`;
    toTop.classList.toggle('show', y > innerHeight);
    let active = null;
    sections.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * .4) active = i; });
    navLinks.forEach((a, i) => a.classList.toggle('active', i === active));
    if (!reduce && parallaxImg) {
      const r = parallaxImg.parentElement.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) {
        const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
        parallaxImg.style.transform = `scale(1.12) translateY(${p * -40}px)`;
      }
    }
    if (steps) {
      const r = steps.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight * .85 - r.top) / (innerHeight * .6)));
      steps.style.setProperty('--p', p);
    }
    ticking = false;
  }
  window.addEventListener('scroll', () => { if (!ticking) { requestAnimationFrame(onScroll); ticking = true; } }, { passive: true });
  window.addEventListener('resize', onScroll);

  /* ---------------- REVEAL & COUNTERS ---------------- */
  function countUp(el) {
    const end = +el.dataset.count, dur = 1400, s = performance.now();
    const step = now => {
      const k = Math.min(1, (now - s) / dur);
      el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    if (reduce) el.textContent = end; else requestAnimationFrame(step);
  }
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => entries.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.classList.add('in');
      $$('[data-count]', en.target).forEach(countUp);
      io.unobserve(en.target);
    }), { threshold: .12, rootMargin: '0px 0px -40px 0px' });
    $$('.reveal, .reveal-img').forEach(el => io.observe(el));
  } else {
    $$('.reveal, .reveal-img').forEach(el => el.classList.add('in'));
    $$('[data-count]').forEach(el => el.textContent = el.dataset.count);
  }

  /* ---------------- POINTER EFFECTS ---------------- */
  const fine = window.matchMedia('(pointer: fine)').matches;
  if (fine && !reduce) {
    $$('.tech-card').forEach(c => c.addEventListener('pointermove', e => {
      const r = c.getBoundingClientRect();
      c.style.setProperty('--x', `${e.clientX - r.left}px`);
      c.style.setProperty('--y', `${e.clientY - r.top}px`);
    }));
    const shape = $('.hero-shape'), hero = $('#hero');
    hero.addEventListener('pointermove', e => {
      const r = shape.getBoundingClientRect();
      shape.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      shape.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    });
  }

  /* ---------------- SPARKLES (logo star motif) ---------------- */
  const cv = $('#sparkles');
  if (cv && cv.getContext && !reduce) {
    const ctx = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1, parts = [], running = true;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(46, W * H / 26000));
      parts = Array.from({ length: n }, () => ({
        x: Math.random() * W, y: Math.random() * H, r: 2 + Math.random() * 6,
        vy: -(.08 + Math.random() * .25), vx: (Math.random() - .5) * .15,
        ph: Math.random() * Math.PI * 2, sp: .01 + Math.random() * .025,
        c: Math.random() < .7 ? '255,255,255' : (Math.random() < .5 ? '230,192,162' : '56,164,160')
      }));
    };
    const star = (x, y, r, a, c) => {
      ctx.fillStyle = `rgba(${c},${a})`;
      ctx.beginPath();
      ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
      ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
    };
    const loop = () => {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.y += p.vy; p.x += p.vx; p.ph += p.sp;
        if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
        const a = .25 + .55 * (0.5 + 0.5 * Math.sin(p.ph));
        star(p.x, p.y, p.r * (0.6 + 0.4 * Math.sin(p.ph)), a, p.c);
      }
      requestAnimationFrame(loop);
    };
    resize(); window.addEventListener('resize', resize);
    new IntersectionObserver(([en]) => { const was = running; running = en.isIntersecting; if (running && !was) loop(); }).observe(cv);
    loop();
  }

  /* ---------------- INIT ---------------- */
  const saved = store.get('longevityLanguage');
  if (saved && I18N[saved]) applyLanguage(saved);
  else { applyLanguage('en', false); screen.classList.remove('hidden'); }
  onScroll();
})();
