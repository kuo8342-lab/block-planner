/* 步調 Pace: small interface effects, adapted to plain JavaScript and CSS from React Bits (https://reactbits.dev),
   Copyright (c) 2026 David Haz, MIT + Commons Clause; full text in licenses/react-bits.txt on the website, and right above this script in A.
     SpotlightCard → a soft light follows the pointer across cards      ClickSpark → sparks where a button is pressed
     CountUp       → the planned / done numbers and the report count up  BlurText   → page titles come into focus
     AnimatedList  → lists slide in one after another                    StarBorder → a light runs around the focus timer
     ShinyText     → a sheen over 「專注中」                               GlareHover → a glint across main buttons
   Everything stops with 設定 →「動畫特效」 off (body.nofx) or the system's reduced-motion setting, and this file runs nothing
   while idle: the only endless animations are two CSS ones on the focus timer, shown only while it runs. More effects: c-bits-play.js. */
(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)'), hover = matchMedia('(hover: hover) and (pointer: fine)');
  const on = () => !reduce.matches && !document.body.classList.contains('nofx') && !document.hidden;
  const $ = id => document.getElementById(id);

  const css = document.createElement('style');
  css.textContent = `
    @property --bits-turn { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
    .bits-spot { position: relative; --bits-tint: color-mix(in oklab, var(--accent) 18%, transparent); }
    @supports (color: oklch(from red l c h)) { .bits-spot { --bits-tint: oklch(from var(--accent) .74 calc(c * 1.15) h / .2); } }   /* a clear tint of the theme's hue; the dark accent itself turned grey on white */
    .bits-spot::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 1; opacity: 0; transition: opacity .35s ease;
      background: radial-gradient(340px circle at var(--bits-x, 50%) var(--bits-y, 50%), var(--bits-tint), transparent 72%); }
    .card.bits-spot::after, .rp-card.bits-spot::after { background: radial-gradient(420px circle at var(--bits-x, 50%) var(--bits-y, 50%), var(--bits-tint), transparent 75%); opacity: 0; } .card.bits-spot.bits-lit::after, .rp-card.bits-spot.bits-lit::after { opacity: .4; }
    .bits-edge::before { content: ''; position: absolute; inset: -1px; border-radius: inherit; padding: 2px; pointer-events: none; z-index: 1; opacity: 0; transition: opacity .35s ease;
      background: radial-gradient(240px circle at var(--bits-x, 50%) var(--bits-y, 50%), var(--accent), transparent 75%);
      -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
    .bits-spot.bits-lit::after, .bits-edge.bits-lit::before { opacity: 1; }
    @media (prefers-reduced-motion: no-preference) {
      body:not(.nofx) #wFocus:not([hidden]) { position: relative; }
      body:not(.nofx) #wFocus:not([hidden]):not([data-paused="true"])::before { content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 2px; pointer-events: none;
        background: conic-gradient(from var(--bits-turn), transparent 0 60%, color-mix(in srgb, var(--fc-ink, var(--accent)) 45%, transparent) 78%, var(--fc-ink, var(--accent)) 89%, transparent 93%);
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); animation: bits-turn 6s linear infinite; }
      body:not(.nofx) #wFocus:not([data-paused="true"]) #fLbl { width: fit-content; opacity: 1; -webkit-text-fill-color: transparent; -webkit-background-clip: text; background-clip: text;
        background-image: linear-gradient(110deg, color-mix(in srgb, currentColor 58%, transparent) 38%, currentColor 50%, color-mix(in srgb, currentColor 58%, transparent) 62%);
        background-size: 250% 100%; animation: bits-shine 3.6s ease-in-out infinite; }
    }
    @keyframes bits-turn { to { --bits-turn: 360deg; } }
    @keyframes bits-shine { 0% { background-position: 100% 0; } 70%, 100% { background-position: 0 0; } }
    @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
      body:not(.nofx) .btn.primary:not(:disabled) { background-image: linear-gradient(115deg, transparent 42%, rgba(255, 255, 255, .55) 50%, transparent 58%); background-size: 260% 100%; background-position: 130% 0; background-repeat: no-repeat; }
      body:not(.nofx) .btn.primary:not(:disabled):hover { background-position: -60% 0; transition: background-position .75s ease, scale 160ms ease; }
    }
    #bitsSpark { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 90; }`;
  document.head.append(css);

  /* ---------- SpotlightCard ---------- */
  const CARDS = '.card, .kpi, .rp-card, .task, .goal, .wish';
  let lit = null, px = 0, py = 0, spotRaf = 0;
  const unlit = () => { if (lit) lit.classList.remove('bits-lit'); lit = null; };
  const spotReady = el => {   // only where the card's own ::after is free, so no existing decoration is lost
    if (el.dataset.bitsSpot) return el.dataset.bitsSpot === '1';
    const cs = getComputedStyle(el), free = getComputedStyle(el, '::after').content === 'none' && cs.position !== 'sticky';
    el.dataset.bitsSpot = free ? '1' : '0';
    if (free && getComputedStyle(el, '::before').content === 'none') el.classList.add('bits-edge');
    if (free) { const pos = cs.position; el.classList.add('bits-spot'); if (pos !== 'static') el.style.position = pos; }
    return free;
  };
  if (hover.matches) {
    document.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || !on()) { unlit(); return; }
      px = e.clientX; py = e.clientY;
      const target = e.target;
      if (spotRaf) return;
      spotRaf = requestAnimationFrame(() => {
        spotRaf = 0;
        const el = target.closest ? target.closest(CARDS) : null;
        if (!el || !el.isConnected || !spotReady(el)) { unlit(); return; }
        if (el !== lit) { unlit(); lit = el; el.classList.add('bits-lit'); }
        const r = el.getBoundingClientRect();
        el.style.setProperty('--bits-x', (px - r.left).toFixed(0) + 'px'); el.style.setProperty('--bits-y', (py - r.top).toFixed(0) + 'px');
      });
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', unlit);
  }

  /* ---------- ClickSpark: one canvas that exists only while sparks are flying ---------- */
  let cv = null, bursts = [], sparkRaf = 0;
  const drawSparks = now => {
    sparkRaf = 0;
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.lineCap = 'round'; c.lineWidth = 2;
    bursts = bursts.filter(b => now - b.t < 620);
    for (const b of bursts) {
      const p = Math.max(0, (now - b.t) / 620), e = 1 - Math.pow(1 - p, 3);
      c.strokeStyle = b.color; c.globalAlpha = 1 - p * p;
      b.rays.forEach((a, i) => { const k = i % 2 ? .7 : 1, d = 10 + 36 * e * k, len = 15 * (1 - p) * k, x = Math.cos(a), y = Math.sin(a); c.lineWidth = 2.6 * k; c.beginPath(); c.moveTo(b.x + x * d, b.y + y * d); c.lineTo(b.x + x * (d + len), b.y + y * (d + len)); c.stroke(); });
      c.globalAlpha = .45 * (1 - p) * (1 - p); c.lineWidth = 2; c.beginPath(); c.arc(b.x, b.y, 4 + 30 * e, 0, 6.283); c.stroke();
    }
    if (bursts.length) sparkRaf = requestAnimationFrame(drawSparks); else { cv.remove(); cv = null; }
  };
  document.addEventListener('click', e => {
    if (!e.isTrusted || !e.clientX || !on()) return;   // pressed with a pointer, not by keyboard or code
    const el = e.target.closest ? e.target.closest('button, .btn, .round, [role="button"]') : null;
    if (!el || el.disabled || el.closest('dialog, .blk')) return;   // dialogs are drawn above any canvas; blocks have their own effects
    if (!cv) { cv = Object.assign(document.createElement('canvas'), { id: 'bitsSpark' }); cv.setAttribute('aria-hidden', 'true'); document.body.append(cv); }
    const turn = Math.random() * 6.283;
    bursts.push({ x: e.clientX, y: e.clientY, t: performance.now(), rays: Array.from({ length: 12 }, (_, i) => turn + i * Math.PI / 6), color: getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#2f62c9' });
    if (!sparkRaf) sparkRaf = requestAnimationFrame(drawSparks);
  }, true);

  /* ---------- CountUp ---------- */
  const running = new WeakMap();
  function countUp(el, from, ms) {
    const text = el.textContent, m = /^(\D*)(\d+(?:\.\d+)?)(.*)$/s.exec(text);
    if (!m) return;
    const to = Number(m[2]), dec = (m[2].split('.')[1] || '').length;
    if (from === to || !on()) return;
    const token = {}, t0 = performance.now(); running.set(el, token); let shown = text;
    const step = now => {
      if (running.get(el) !== token || !el.isConnected || el.textContent !== shown) return;   // the app wrote a newer value: leave it alone
      const p = Math.min(1, Math.max(0, (now - t0) / ms)), v = from + (to - from) * (1 - Math.pow(1 - p, 3));
      shown = p < 1 ? m[1] + v.toFixed(dec) + m[3] : text; el.textContent = shown;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => { if (running.get(el) === token && el.textContent === shown) el.textContent = text; }, ms + 400);   // a paused page still ends on the real number
  }
  const num = t => { const m = /\d+(?:\.\d+)?/.exec(t || ''); return m ? Number(m[0]) : 0; };
  const sum = $('calendarSummary');
  if (sum) {
    let last = [...sum.querySelectorAll('b')].map(b => num(b.textContent));
    new MutationObserver(() => {
      const bs = [...sum.querySelectorAll('b')], now = bs.map(b => num(b.textContent));
      bs.forEach((b, i) => { if (last[i] !== undefined && last[i] !== now[i]) { countUp(b, last[i], 900); if (on()) { b.style.display = 'inline-block'; b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)', color: 'var(--accent)', offset: .35 }, { transform: 'scale(1)' }], { duration: 900, easing: 'ease-out' }); } } });
      last = now;
    }).observe(sum, { childList: true });
  }

  /* ---------- BlurText and AnimatedList, when a page opens ---------- */
  const ROWS = '.task, .goal, .wish, .kpi, .rp-card';
  function enter() {
    if (!on()) return;
    const title = $('pacePageTitle');
    const how = title && title.getClientRects().length && !title.children.length ? (window.paceTitleFx ? window.paceTitleFx(title) : null) : true;   // c-bits-play.js: true = it animates the title itself
    if (how !== true) {
      const text = title.textContent, letters = Array.from(text);
      title.setAttribute('aria-label', text);
      title.replaceChildren(...letters.map((ch, i) => { const el = document.createElement('span'); el.textContent = ch; el.style.cssText = 'display:inline-block;white-space:pre'; el.setAttribute('aria-hidden', 'true'); return el; }));
      const step = Math.min(45, 360 / letters.length);
      const moves = [...title.children].map((el, i) => el.animate(how || [{ filter: 'blur(12px)', opacity: 0, transform: 'translateY(-22px)' }, { filter: 'blur(3px)', opacity: .8, transform: 'translateY(3px)', offset: .6 }, { filter: 'blur(0)', opacity: 1, transform: 'none' }], { duration: 560, delay: i * step, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
      const done = () => { title.removeAttribute('aria-label'); if (title.children.length && title.textContent === text) title.textContent = text; };   // plain text again; a newer title is left alone
      Promise.allSettled(moves.map(m => m.finished)).then(done); setTimeout(done, 1600);
    }
    const rows = [...document.querySelectorAll(ROWS)].filter(el => { const r = el.getBoundingClientRect(); return r.height && r.top < innerHeight && r.bottom > 0; }).slice(0, 14);
    rows.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(30px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: i * 55, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
    if (document.body.dataset.paceView === 'report') document.querySelectorAll('.kpi .v').forEach(v => { if (!v.children.length) countUp(v, 0, 1300); });
  }
  let view = document.body.dataset.paceView;
  new MutationObserver(() => {
    const v = document.body.dataset.paceView; if (v === view) return;
    const first = view === undefined; view = v;
    if (!first) requestAnimationFrame(enter);
  }).observe(document.body, { attributes: true, attributeFilter: ['data-pace-view'] });
})();
