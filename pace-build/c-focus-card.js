/* 步調 Pace: the focus timer's card. It used to be one block of solid accent colour; now it is a light panel tinted with the theme,
   where the accent marks only what matters: the session's timeline and the one main button.
   The timeline draws this very session: every work round and break at its real length, with the clock times it starts and ends.
   Looks only: the timer itself stays in the page's own script. Used by C and A (loaded after notion-focus.js). */
(() => {
  'use strict';
  const card = document.getElementById('wFocus'), time = document.getElementById('fTime');
  if (!card || !time || document.getElementById('fLine')) return;
  const style = document.createElement('style');
  style.textContent = `
    /* three older themes never got their own strong accent, so their main buttons stayed the default green */
    body[data-skin="sakura"] { --accent-ink: #b83a5e; --accent-on: #ffffff; --accent-soft: #fde2ea; } body[data-skin="ocean"] { --accent-ink: #0a6296; --accent-on: #ffffff; --accent-soft: #d3ecf9; } body[data-skin="matcha"] { --accent-ink: #456d31; --accent-on: #ffffff; --accent-soft: #e2eed4; }
    #wFocus, #wFocus.brk { --fc-ink: var(--accent-ink, var(--accent)); --fc-on: var(--accent-on, #fff); --fc-soft: color-mix(in srgb, var(--fg) 34%, var(--muted)); container-type: inline-size; position: relative; gap: 0; padding: 28px 32px 24px; border: 1px solid color-mix(in srgb, var(--fc-ink) 16%, var(--line)); border-radius: 18px;
      background: color-mix(in srgb, var(--fc-ink) 5%, var(--panel)); color: var(--fg); box-shadow: 0 1px 2px color-mix(in srgb, var(--fg) 7%, transparent); }
    #wFocus.brk { background: color-mix(in srgb, var(--fc-ink) 12%, var(--panel)); }   /* a break stays in the theme's colour: a deeper tint, and the time in the accent */
    #wFocus.brk:not([data-paused="true"]) .ftime { color: var(--fc-ink); }
    #wFocus[data-paused="true"] { outline: none; border-style: dashed; border-color: color-mix(in srgb, var(--fc-ink) 45%, var(--line)); }
    #wFocus .lbl { display: block; width: fit-content; font-size: 13px; font-weight: 600; letter-spacing: 0; color: var(--fc-ink); }
    #wFocus .fname { margin-top: 2px; font-size: 22px; font-weight: 650; line-height: 1.4; letter-spacing: -.01em; }
    #wFocus .fround { margin-top: 2px; font-size: 14px; font-weight: 400; color: var(--fc-soft); opacity: 1; }
    #wFocus .ftime { margin: 10px 0 0 -.03em; font-family: var(--f-mono); font-size: clamp(72px, 16cqi, 136px); font-weight: 500; line-height: 1; letter-spacing: -.045em; font-variant-numeric: tabular-nums; color: var(--fg); }
    #wFocus[data-paused="true"] .ftime { color: var(--fc-soft); }
    #wFocus .fbar { display: none; }
    #wFocus .fall { margin-top: 10px; font-family: inherit; font-size: 14px; color: var(--fc-soft); opacity: 1; font-variant-numeric: tabular-nums; }
    #fLine { margin-top: 22px; }
    #fLine .fl-track { display: flex; gap: 3px; height: 14px; }
    #fLine .fl-seg { position: relative; min-width: 4px; overflow: hidden; border-radius: 3px; background: color-mix(in srgb, var(--fc-ink) 17%, var(--panel)); }
    #fLine .fl-seg.rest { align-self: center; height: 6px; background: color-mix(in srgb, var(--fg) 12%, var(--panel)); }
    #fLine .fl-seg:first-child { border-radius: 7px 3px 3px 7px; } #fLine .fl-seg:last-child { border-radius: 3px 7px 7px 3px; } #fLine .fl-seg:only-child { border-radius: 7px; }
    #fLine .fl-seg i { position: absolute; inset: 0; transform-origin: left; background: var(--fc-ink); } #fLine .fl-seg.rest i { background: color-mix(in srgb, var(--fc-ink) 55%, var(--panel)); }
    #fLine .fl-row { position: relative; } #fLine .fl-mark { position: absolute; left: 0; top: 7px; width: 28px; height: 28px; margin: -14px 0 0 -14px; display: grid; place-items: center; border-radius: 50%; background: var(--panel); border: 2px solid var(--fc-ink); font-size: 14px; line-height: 1; pointer-events: none; }
    body:not([data-skin="neon"]):not([data-skin="forest"]) #fLine .fl-mark { box-shadow: 0 1px 3px color-mix(in srgb, var(--fg) 18%, transparent); }
    #fLine .fl-mins, #fLine .fl-ends { display: flex; gap: 3px; font-size: 12px; line-height: 1.5; color: var(--fc-soft); font-variant-numeric: tabular-nums; }
    #fLine .fl-mins { margin-top: 10px; } #fLine .fl-mins span { min-width: 4px; overflow: hidden; white-space: nowrap; } #fLine .fl-mins .now { color: var(--fc-ink); font-weight: 650; }
    #fLine .fl-ends { justify-content: space-between; margin-bottom: 11px; }
    #wFocus .acts { margin-top: 22px; gap: 8px; align-items: center; }
    #wFocus .acts button { min-height: 44px; padding: 0 16px; border: 1px solid color-mix(in srgb, var(--fg) 18%, transparent); border-radius: 10px; background: transparent; color: var(--fg); font-size: 14px; font-weight: 550; }
    #wFocus .acts button:hover { background: color-mix(in srgb, var(--fg) 6%, transparent); }
    #wFocus .acts #fDone { order: -1; padding: 0 22px; border-color: var(--fc-ink); background: var(--fc-ink); color: var(--fc-on); font-weight: 650; }
    #wFocus .acts #fDone:hover { background: color-mix(in srgb, var(--fc-ink) 88%, var(--fg)); }
    #wFocus .acts #fStop { border-color: transparent; color: var(--fc-soft); }
    #wFocus .acts #fStop:hover { color: var(--danger); background: transparent; }
    #wFocus #fPause[aria-pressed="true"] { border-color: var(--fc-ink); color: var(--fc-ink); background: color-mix(in srgb, var(--fc-ink) 9%, transparent); }
    #wFocus .fnote { margin-top: 20px; padding-top: 14px; border-top: 1px solid color-mix(in srgb, var(--fg) 9%, transparent); }
    #wFocus .fnote input { min-height: 40px; padding: 6px 0; border: 0; border-radius: 0; background: transparent; color: var(--fg); }
    #wFocus .fnote input::placeholder { color: var(--fc-soft); opacity: 1; }
    #wFocus .fnote input:focus { outline: none; box-shadow: 0 2px 0 var(--fc-ink); }
    @media (max-width: 767px) { #wFocus, #wFocus.brk { padding: 22px 20px 18px; border-radius: 16px; } #wFocus .acts #fDone { flex: 1 1 auto; } }`;
  document.body.append(style);   // after the page's own style blocks, which sit in the body

  const line = document.createElement('div'); line.id = 'fLine';
  line.innerHTML = '<div class="fl-ends"><span></span><span></span></div><div class="fl-row" aria-hidden="true"><div class="fl-track"></div><span class="fl-mark"></span></div><div class="fl-mins" aria-hidden="true"></div>';
  (card.querySelector('.fbar') || time).after(line);
  const [from, to] = line.querySelectorAll('.fl-ends span'), track = line.querySelector('.fl-track'), mins = line.querySelector('.fl-mins'), mark = line.querySelector('.fl-mark');
  const clock = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const isEn = () => window.paceLang && window.paceLang() === 'en';

  // this session as a row of rounds: work, break, work …
  const rounds = f => {
    if (f.mode === 'single') return [f.total];
    if (f.plan && f.plan.length) return f.plan;
    const out = []; for (let left = f.total; left > 1000; left -= f.work) out.push(Math.min(f.work, left)); return out.length ? out : [f.total];
  };
  let key = '';
  function draw() {
    if (typeof focus === 'undefined' || !focus) { key = ''; return; }
    const f = focus, segs = []; rounds(f).forEach((w, i, all) => { segs.push({ ms: w }); if (i < all.length - 1) segs.push({ ms: f.brk, rest: true }); });
    const k = segs.map(s => Math.round(s.ms / 1000)).join() + isEn();
    if (k !== key) {
      key = k; const grow = s => 'flex:' + Math.max(1, Math.round(s.ms / 1000)) + ' 1 0';
      track.innerHTML = segs.map(s => `<span class="fl-seg${s.rest ? ' rest' : ''}" style="${grow(s)}"><i style="transform:scaleX(0)"></i></span>`).join('');
      mins.innerHTML = segs.map(s => { const m = Math.max(1, Math.round(s.ms / 60000)); return `<span style="${grow(s)}">${isEn() ? (s.rest ? 'rest ' + m : m + ' min') : s.rest ? '休 ' + m : m + ' 分'}</span>`; }).join('');
    }
    const at = Math.min(segs.length - 1, (f.round - 1) * 2 + (f.phase === 'break' ? 1 : 0)), now = window.paceFocusNow ? window.paceFocusNow(f) : Date.now();
    const part = Math.max(0, Math.min(1, (now - f.segStart) / Math.max(1, f.segEnd - f.segStart)));
    [...track.children].forEach((el, i) => { el.firstChild.style.transform = 'scaleX(' + (i < at ? 1 : i > at ? 0 : part.toFixed(4)) + ')'; mins.children[i].classList.toggle('now', i === at); });
    // the theme's own little picture walks along the line (a blossom, a wave, a star…)
    const here = track.children[at]; if (here) mark.style.transform = 'translateX(' + (here.offsetLeft + here.offsetWidth * part).toFixed(1) + 'px)';
    const info = window.paceSkinInfo && window.paceSkinInfo(typeof skin !== 'undefined' ? skin : 'default'), pic = (info && info.icon) || '🌱'; if (mark.textContent !== pic) mark.textContent = pic;
    from.textContent = clock(f.start); to.textContent = clock(f.end);
  }
  const render0 = renderFocus;
  renderFocus = function () { const r = render0.apply(this, arguments); try { draw(); } catch (e) {} return r; };
  addEventListener('resize', () => { try { draw(); } catch (e) {} });
  draw();
})();
