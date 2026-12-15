/* 步調 Pace: one calm look for every field, after React Bits' CurvedInput (soft focus ring), ScrubField (drag a number sideways) and
   SpringCheck (a tick that springs in); credit and license: see c-bits.js. Looks, plus dragging on number fields: the fields themselves,
   their names and what they send are the page's own, so new fields get it without doing anything. Used by C and A. */
(() => {
  'use strict';
  const TEXT = ':is(input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="color"], #qa), select, textarea)', TICK = 'input[type="checkbox"]:not(.round)', INK = 'var(--accent-ink, var(--accent))';
  const style = document.createElement('style');
  style.textContent = `
    body ${TEXT} { border: 1px solid color-mix(in srgb, var(--fg) 16%, var(--line)); border-radius: 11px; background-color: var(--panel); color: var(--fg); outline: none; transition: border-color .2s ease, box-shadow .25s ease, background-color .2s ease; }
    body ${TEXT}:hover:not(:disabled, :focus) { border-color: color-mix(in srgb, ${INK} 45%, var(--line)); }
    body ${TEXT}:focus { border-color: ${INK}; outline: none; box-shadow: 0 0 0 4px color-mix(in srgb, ${INK} 20%, transparent); }
    body ${TEXT}:disabled { opacity: .55; }
    :is(dialog, .pace-panel) ${TEXT}:not(.tedit *, .fnote *) { min-height: 44px; padding: 9px 13px; font-size: 15px; } :is(dialog, .pace-panel) textarea:not(.tedit *) { line-height: 1.6; }
    @media (max-width: 767px) { :is(dialog, .pace-panel) ${TEXT}:not(.tedit *, .fnote *) { font-size: 16px; } }
    body select:not(#_):not(#_) { appearance: none; -webkit-appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 10px center; background-size: 16px; text-overflow: ellipsis; cursor: pointer; }
    :is(dialog, .pace-panel) select:not(.tedit *, .fnote *, #_) { padding-right: 34px; } body select option { background: var(--panel); color: var(--fg); }
    ::-webkit-calendar-picker-indicator { opacity: .55; cursor: pointer; transition: opacity .2s ease; } :hover::-webkit-calendar-picker-indicator { opacity: .9; }
    @media (hover: hover) { input[type="number"]:not(:focus) { cursor: ew-resize; } } input[type="number"] { touch-action: pan-y; font-variant-numeric: tabular-nums; }
    body.pf-drag, body.pf-drag * { cursor: ew-resize !important; user-select: none !important; -webkit-user-select: none !important; } input.pf-on { border-color: ${INK} !important; box-shadow: 0 0 0 4px color-mix(in srgb, ${INK} 20%, transparent) !important; }

    body ${TICK}, body input[type="radio"] { appearance: none; -webkit-appearance: none; position: relative; flex: none; box-sizing: border-box; width: 20px; height: 20px; min-height: 0; margin: 0; padding: 0; border: 1.5px solid color-mix(in srgb, var(--fg) 42%, var(--panel)); border-radius: 7px; background: var(--panel); cursor: pointer; transition: border-color .2s ease; }
    body input[type="radio"] { border-radius: 50%; } body .rem-tg ${TICK} { width: 14px; height: 14px; border-radius: 5px; }
    body :is(${TICK}, input[type="radio"]):hover:not(:disabled) { border-color: ${INK}; } body :is(${TICK}, input[type="radio"]):focus-visible { outline: 2px solid ${INK}; outline-offset: 3px; } body :is(${TICK}, input[type="radio"]):disabled { opacity: .5; cursor: default; }
    dialog input.round[type="checkbox"] { flex: none; box-sizing: border-box; width: 22px; height: 22px; min-height: 0; margin: 0; padding: 0; }
    ${TICK}::before { content: ''; position: absolute; inset: -1.5px; border-radius: inherit; background: ${INK}; transform: scale(0); transition: transform .16s ease; }
    ${TICK}::after { content: ''; position: absolute; left: 33%; top: 12%; width: 30%; height: 56%; box-sizing: border-box; border: solid var(--accent-on, #fff); border-width: 0 2px 2px 0; transform: rotate(42deg); clip-path: inset(100% 0 0 0); }
    .rem-tg ${TICK}::after { border-width: 0 1.6px 1.6px 0; }
    ${TICK}:checked { border-color: ${INK}; } ${TICK}:checked::before { transform: scale(1); transition: transform .32s cubic-bezier(.34, 1.56, .64, 1); } ${TICK}:checked::after { clip-path: inset(0); transition: clip-path .2s ease .1s; }
    input[type="radio"]::before { content: ''; position: absolute; inset: 3.5px; border-radius: 50%; background: ${INK}; transform: scale(0); transition: transform .16s ease; } input[type="radio"]:checked { border-color: ${INK}; } input[type="radio"]:checked::before { transform: scale(1); transition: transform .32s cubic-bezier(.34, 1.56, .64, 1); }
    body.nofx :is(input, select, textarea), body.nofx input::before, body.nofx input::after { transition: none !important; }
    @media (prefers-reduced-motion: reduce) { input, select, textarea, input::before, input::after { transition: none !important; } }
    @media (forced-colors: active) { body ${TICK}, body input[type="radio"] { appearance: auto; -webkit-appearance: auto; } ${TICK}::before, ${TICK}::after, input[type="radio"]::before { content: none; } }`;
  document.body.append(style);

  // drag a number sideways: one step every few pixels; a click or tap still puts the cursor in, and a field you are typing in is left alone
  const STRIDE = 7; let grip = null;
  document.addEventListener('pointerdown', e => {
    const f = e.target; if (e.button || grip || !(f instanceof HTMLInputElement) || f.type !== 'number' || f.disabled || f.readOnly || f === document.activeElement) return;
    const step = Number(f.step) > 0 ? Number(f.step) : 1; if (f.offsetWidth - e.offsetX < 24 && e.pointerType === 'mouse') return;   // the little arrows
    grip = { f, id: e.pointerId, x: e.clientX, y: e.clientY, from: Number(f.value) || 0, was: f.value, step, moved: false };
    if (e.pointerType === 'mouse') e.preventDefault();   // the cursor is placed on release, once it is clear this was not a drag
  });
  document.addEventListener('pointermove', e => {
    if (!grip || e.pointerId !== grip.id) return;
    const dx = e.clientX - grip.x, f = grip.f;
    if (!grip.moved) { if (Math.abs(dx) < 5 || Math.abs(dx) < Math.abs(e.clientY - grip.y)) return; grip.moved = true; f.classList.add('pf-on'); document.body.classList.add('pf-drag'); try { f.setPointerCapture(e.pointerId); } catch (err) {} }
    const places = (String(grip.step).split('.')[1] || '').length; let v = grip.from + Math.round(dx / STRIDE) * grip.step;
    if (f.min !== '') v = Math.max(Number(f.min), v); if (f.max !== '') v = Math.min(Number(f.max), v);
    const next = v.toFixed(places); if (next !== f.value) { f.value = next; f.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  const end = (e, cancelled) => {
    if (!grip || e.pointerId !== grip.id) return;
    const { f, moved, was } = grip; grip = null; f.classList.remove('pf-on'); document.body.classList.remove('pf-drag');
    if (cancelled) { if (moved && f.value !== was) { f.value = was; f.dispatchEvent(new Event('input', { bubbles: true })); } return; }
    if (moved) { if (f.value !== was) f.dispatchEvent(new Event('change', { bubbles: true })); addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 60); }
    else if (e.pointerType === 'mouse') { f.focus(); f.select(); }
  };
  const stop = e => { e.preventDefault(); e.stopPropagation(); };
  document.addEventListener('pointerup', e => end(e, false)); document.addEventListener('pointercancel', e => end(e, true));
})();
