/* 步調 Pace: small interface effects, adapted to plain JavaScript and CSS from React Bits (https://reactbits.dev),
   Copyright (c) 2026 David Haz, MIT + Commons Clause; full text in licenses/react-bits.txt next to this page.
     SpotlightCard → a soft light follows the pointer across cards      ClickSpark → sparks where a button is pressed
     CountUp       → the planned / done numbers and the report count up  BlurText   → page titles come into focus
     AnimatedList  → lists slide in one after another                    StarBorder → a light runs around the focus timer
     ShinyText     → a sheen over 「專注中」                               GlareHover → a glint across main buttons
   Everything stops with 設定 →「動畫特效」 off (body.nofx) or the system's reduced-motion setting, and nothing runs while idle:
   the only endless animations are two CSS ones on the focus timer, shown only while it runs. */
(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)'), hover = matchMedia('(hover: hover) and (pointer: fine)');
  const on = () => !reduce.matches && !document.body.classList.contains('nofx') && !document.hidden;
  const $ = id => document.getElementById(id);

  const css = document.createElement('style');
  css.textContent = `
    @property --bits-turn { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
    .bits-spot { position: relative; }
    .bits-spot::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 1; opacity: 0; transition: opacity .35s ease;
      background: radial-gradient(260px circle at var(--bits-x, 50%) var(--bits-y, 50%), color-mix(in srgb, var(--accent) 13%, transparent), transparent 72%); }
    .bits-spot.bits-lit::after { opacity: 1; }
    @media (prefers-reduced-motion: no-preference) {
      body:not(.nofx) #wFocus:not([hidden]) { position: relative; }
      body:not(.nofx) #wFocus:not([hidden]):not([data-paused="true"])::before { content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 2px; pointer-events: none;
        background: conic-gradient(from var(--bits-turn), transparent 0 62%, color-mix(in srgb, currentColor 35%, transparent) 78%, currentColor 88%, transparent 92%);
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); animation: bits-turn 6s linear infinite; }
      body:not(.nofx) #wFocus:not([data-paused="true"]) #fLbl { width: fit-content; opacity: 1; -webkit-text-fill-color: transparent; -webkit-background-clip: text; background-clip: text;
        background-image: linear-gradient(110deg, color-mix(in srgb, currentColor 72%, transparent) 40%, currentColor 50%, color-mix(in srgb, currentColor 72%, transparent) 60%);
        background-size: 250% 100%; animation: bits-shine 3.6s ease-in-out infinite; }
    }
    @keyframes bits-turn { to { --bits-turn: 360deg; } }
    @keyframes bits-shine { 0% { background-position: 100% 0; } 70%, 100% { background-position: 0 0; } }
    @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
      body:not(.nofx) .btn.primary:not(:disabled) { background-image: linear-gradient(115deg, transparent 42%, rgba(255, 255, 255, .34) 50%, transparent 58%); background-size: 260% 100%; background-position: 130% 0; background-repeat: no-repeat; }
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
    bursts = bursts.filter(b => now - b.t < 420);
    for (const b of bursts) {
      const p = Math.max(0, (now - b.t) / 420), e = 1 - Math.pow(1 - p, 3), len = 9 * (1 - p), d = 8 + 18 * e;
      c.strokeStyle = b.color; c.globalAlpha = 1 - p * p;
      for (const a of b.rays) { const x = Math.cos(a), y = Math.sin(a); c.beginPath(); c.moveTo(b.x + x * d, b.y + y * d); c.lineTo(b.x + x * (d + len), b.y + y * (d + len)); c.stroke(); }
    }
    if (bursts.length) sparkRaf = requestAnimationFrame(drawSparks); else { cv.remove(); cv = null; }
  };
  document.addEventListener('click', e => {
    if (!e.isTrusted || !e.clientX || !on()) return;   // pressed with a pointer, not by keyboard or code
    const el = e.target.closest ? e.target.closest('button, .btn, .round, [role="button"]') : null;
    if (!el || el.disabled || el.closest('dialog, .blk')) return;   // dialogs are drawn above any canvas; blocks have their own effects
    if (!cv) { cv = Object.assign(document.createElement('canvas'), { id: 'bitsSpark' }); cv.setAttribute('aria-hidden', 'true'); document.body.append(cv); }
    const turn = Math.random() * 6.283;
    bursts.push({ x: e.clientX, y: e.clientY, t: performance.now(), rays: Array.from({ length: 8 }, (_, i) => turn + i * Math.PI / 4), color: getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#2f62c9' });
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
      bs.forEach((b, i) => { if (last[i] !== undefined && last[i] !== now[i]) countUp(b, last[i], 550); });
      last = now;
    }).observe(sum, { childList: true });
  }

  /* ---------- BlurText and AnimatedList, when a page opens ---------- */
  const ROWS = '.task, .goal, .wish, .kpi, .rp-card';
  function enter() {
    if (!on()) return;
    const title = $('pacePageTitle');
    if (title && title.getClientRects().length) title.animate([{ filter: 'blur(9px)', opacity: 0, transform: 'translateY(-9px)' }, { filter: 'blur(2px)', opacity: .8, transform: 'translateY(1px)', offset: .6 }, { filter: 'blur(0)', opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    const rows = [...document.querySelectorAll(ROWS)].filter(el => { const r = el.getBoundingClientRect(); return r.height && r.top < innerHeight && r.bottom > 0; }).slice(0, 14);
    rows.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(14px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 35, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
    if (document.body.dataset.paceView === 'report') document.querySelectorAll('.kpi .v').forEach(v => { if (!v.children.length) countUp(v, 0, 800); });
  }
  let view = document.body.dataset.paceView;
  new MutationObserver(() => {
    const v = document.body.dataset.paceView; if (v === view) return;
    const first = view === undefined; view = v;
    if (!first) requestAnimationFrame(enter);
  }).observe(document.body, { attributes: true, attributeFilter: ['data-pace-view'] });
})();
