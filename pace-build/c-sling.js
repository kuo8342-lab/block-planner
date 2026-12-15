/* 步調 Pace: the group chat's send button as a slingshot, adapted from React Bits' SlingButton (credit and license: see c-bits.js).
   Pull it back and let go to fire the message; let go too early and it springs back without sending. A plain tap, the Enter key
   and the sticker picker send as before: this only presses the app's own #grpSend. With 「動畫特效」 off it is an ordinary round button. */
(() => {
  'use strict';
  const btn = document.getElementById('grpSend'), input = document.getElementById('grpMsgIn');
  if (!btn || !input) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)'), on = () => !reduce.matches && !document.body.classList.contains('nofx');
  const SIZE = 44, WELL = SIZE / 2 + 5, PAD = SIZE / 2 - 1.5, ARM = 42, MAX = 130, NS = 'http://www.w3.org/2000/svg';

  const style = document.createElement('style');
  style.textContent = `
    .sling { position: relative; flex: none; width: ${SIZE}px; height: ${SIZE}px; margin: 5px; }
    .sling svg.sl-fx { position: absolute; left: 50%; top: 50%; width: 100px; height: 100px; margin: -50px 0 0 -50px; overflow: visible; pointer-events: none; }
    .sling .sl-well { fill: color-mix(in srgb, var(--accent-ink, var(--accent)) 11%, var(--panel)); stroke: color-mix(in srgb, var(--accent-ink, var(--accent)) 22%, transparent); }
    .sling :is(.sl-band, .sl-arc) { fill: none; stroke-linecap: round; stroke-width: 3; } .sling .sl-band { stroke: color-mix(in srgb, var(--accent-ink, var(--accent)) 55%, var(--panel)); } .sling .sl-arc { stroke: var(--accent-ink, var(--accent)); opacity: 0; }
    .sling.armed :is(.sl-band, .sl-arc) { stroke-width: 4.5; } .sling.armed .sl-band { stroke: var(--accent-ink, var(--accent)); }
    .sling .sl-pad.btn { position: relative; z-index: 2; display: grid; place-items: center; width: ${SIZE}px; height: ${SIZE}px; min-width: 0; min-height: 0; padding: 0; border-radius: 50%; border: 0; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; scale: none !important; transition: box-shadow .2s ease; }
    .sling .sl-pad.btn:active { cursor: grabbing; } .sling.held .sling .sl-pad.btn { box-shadow: 0 6px 16px -6px color-mix(in srgb, var(--fg) 45%, transparent); }
    .sl-pad .sl-icon { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; transition: transform .36s cubic-bezier(.23, 1, .32, 1); } .sling.held .sl-icon { transition: none; }
    .sl-pad .sl-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .sling.sl-over { position: fixed; inset: auto; margin: 0; padding: 0; border: 0; overflow: visible; background: none; pointer-events: none; } .sling.sl-away .sl-pad { opacity: 0; }
    .sl-shot { position: fixed; left: 0; top: 0; z-index: 2; max-width: 220px; padding: 7px 13px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; border-radius: 14px 14px 4px 14px; background: var(--accent-ink, var(--accent)); color: var(--accent-on, #fff); font-size: 14px; pointer-events: none; }
    .sl-dot { position: absolute; left: 50%; top: 50%; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 50%; background: var(--accent-ink, var(--accent)); opacity: 0; pointer-events: none; }`;
  document.body.append(style);

  const box = document.createElement('span'); box.className = 'sling'; btn.before(box);
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'sl-fx'); svg.setAttribute('viewBox', '-50 -50 100 100'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<circle class="sl-well" r="${WELL}"/><path class="sl-band"/><circle class="sl-arc" r="${WELL}" pathLength="1"/>`;
  const label = btn.textContent.trim(); btn.classList.add('sl-pad'); btn.title = window.paceLang && window.paceLang() === 'en' ? 'Tap to send, or pull back and let go' : '點一下送出，或往後拉再放開';
  btn.innerHTML = `<svg class="sl-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg><span class="sl-text">${label}</span>`;
  box.append(svg, btn);
  const band = svg.querySelector('.sl-band'), arc = svg.querySelector('.sl-arc'), icon = btn.querySelector('.sl-icon');

  // while it is pulled, a copy is drawn in the top layer, so no scroll box or dialog edge cuts it off; the real button keeps the pointer
  let over = null, pad = btn, face = icon;
  const lift = () => {
    if (over || !HTMLElement.prototype.showPopover) return;
    const r = box.getBoundingClientRect(); over = document.createElement('span'); over.className = 'sling sl-over held'; over.setAttribute('popover', 'manual'); over.setAttribute('aria-hidden', 'true'); over.style.left = r.left + 'px'; over.style.top = r.top + 'px';
    pad = btn.cloneNode(true); pad.removeAttribute('id'); pad.tabIndex = -1; face = pad.querySelector('.sl-icon'); btn.style.transform = ''; over.append(svg, pad); (btn.closest('dialog[open]') || document.body).append(over);
    try { over.showPopover(); box.classList.add('sl-away'); } catch (e) { drop(); }
  };
  const drop = () => { if (!over) return; box.prepend(svg); over.remove(); over = null; pad = btn; face = icon; box.classList.remove('sl-away'); };
  const mark = (c, v) => { box.classList.toggle(c, v); over?.classList.toggle(c, v); };
  let x = 0, y = 0, vx = 0, vy = 0, ux = 0, uy = 1, raf = 0, grip = null, skipClick = false;
  const paint = () => {
    pad.style.transform = x || y ? `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)` : '';
    const d = Math.hypot(x, y), p = Math.max(0, Math.min(1, (x * ux + y * uy) / ARM)); let path = '';
    if (d > 1) { const a = Math.atan2(y, x), b = Math.acos(Math.max(-1, Math.min(1, (WELL - PAD) / d))); for (const t of [a + b, a - b]) path += `M${(WELL * Math.cos(t)).toFixed(1)},${(WELL * Math.sin(t)).toFixed(1)}L${(x + PAD * Math.cos(t)).toFixed(1)},${(y + PAD * Math.sin(t)).toFixed(1)}`; }
    band.setAttribute('d', path);
    const aim = Math.atan2(-uy, -ux) * 57.2958; arc.setAttribute('stroke-dasharray', `${p} ${1 - p}`); arc.setAttribute('stroke-dashoffset', String(p / 2)); arc.setAttribute('transform', `rotate(${aim.toFixed(1)})`); arc.style.opacity = p > .02 ? 1 : 0;
    if (grip) face.style.transform = `rotate(${((((aim + 90 + 540) % 360) - 180) * Math.min(1, d / 12)).toFixed(1)}deg)`;
  };
  const spring = () => {
    raf = 0; const k = .17, c = .76;
    vx = (vx - x * k) * c; vy = (vy - y * k) * c; x += vx; y += vy;
    if (Math.abs(x) + Math.abs(y) + Math.abs(vx) + Math.abs(vy) < .25) { x = y = vx = vy = 0; paint(); drop(); return; }
    paint(); raf = requestAnimationFrame(spring);
  };
  const back = () => { face.style.transform = ''; if (!on()) { x = y = vx = vy = 0; paint(); drop(); } else if (!raf) raf = requestAnimationFrame(spring); };

  // the message leaves along the pull and lands where new messages appear
  function shoot(text, power) {
    const r = box.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, chat = document.getElementById('grpChat').getBoundingClientRect();
    for (let i = 0; i < 12; i++) {
      const dot = document.createElement('i'); dot.className = 'sl-dot'; box.append(dot);
      const a = Math.atan2(-uy, -ux) + (Math.random() + Math.random() - 1) * .6, far = WELL + (30 + Math.random() * 90) * power, s = .4 + Math.random() * .8, at = (d, q) => `translate(${(Math.cos(a) * d).toFixed(1)}px, ${(Math.sin(a) * d).toFixed(1)}px) scale(${q})`;
      dot.animate([{ transform: at(WELL, s), opacity: 1 }, { opacity: 1, offset: .5 }, { transform: at(far, s * .3), opacity: 0 }], { duration: 300 + Math.random() * 300, easing: 'cubic-bezier(.23, 1, .32, 1)' }).finished.finally(() => dot.remove());
    }
    const shot = document.createElement('span'); shot.className = 'sl-shot'; shot.textContent = text; shot.setAttribute('aria-hidden', 'true'); (btn.closest('dialog[open]') || document.body).append(shot);
    const w = shot.offsetWidth, h = shot.offsetHeight, host = shot.getBoundingClientRect(), ox = host.left, oy = host.top;   // a dialog can be the origin of fixed boxes
    const tx = chat.right - w - 16 - ox, ty = chat.bottom - h - 14 - oy, sx = cx - w / 2 - ox, sy = cy - h / 2 - oy, mx = cx - ux * 190 * power - w / 2 - ox, my = cy - uy * 190 * power - h / 2 - oy, f = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16, u = 1 - t; f.push({ transform: `translate(${(u * u * sx + 2 * u * t * mx + t * t * tx).toFixed(1)}px, ${(u * u * sy + 2 * u * t * my + t * t * ty).toFixed(1)}px) scale(${(.35 + .65 * Math.min(1, t * 1.8)).toFixed(2)})`, opacity: t > .9 ? 0 : 1 }); }
    shot.animate(f, { duration: 520, easing: 'cubic-bezier(.25, .7, .35, 1)', fill: 'forwards' }).finished.finally(() => shot.remove());
  }

  btn.addEventListener('pointerdown', e => {
    if (e.button || grip || !on()) return;
    if (raf) { cancelAnimationFrame(raf); raf = 0; } x = y = vx = vy = 0; paint(); drop();
    grip = { id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, slop: e.pointerType === 'touch' ? 8 : 4 }; try { btn.setPointerCapture(e.pointerId); } catch (err) {}
  });
  btn.addEventListener('pointermove', e => {
    if (!grip || e.pointerId !== grip.id) return;
    const dx = e.clientX - grip.sx, dy = e.clientY - grip.sy, raw = Math.hypot(dx, dy);
    if (!grip.moved) { if (raw < grip.slop) return; grip.moved = true; lift(); mark('held', true); }
    if (raw > .01) { ux = dx / raw; uy = dy / raw; }
    const d = MAX * raw / (MAX + raw); x = d * ux; y = d * uy; mark('armed', d >= ARM); paint();   // gets harder the further you pull
  });
  const release = (e, cancelled) => {
    if (!grip || e.pointerId !== grip.id) return;
    const g = grip; grip = null; const d = Math.hypot(x, y), fire = g.moved && !cancelled && d >= ARM; mark('held', false); mark('armed', false);
    if (!g.moved) return;   // a tap: the normal click sends it
    skipClick = true; setTimeout(() => { skipClick = false; }, 60);   // the browser also reports a click after a pull
    const text = input.value.trim();
    if (fire && text) { const power = Math.min(1.5, d / ARM); vx = -ux * 16 * power; vy = -uy * 16 * power; skipClick = false; btn.click(); if (!input.value) shoot(text, power); skipClick = true; }
    back();
  };
  btn.addEventListener('pointerup', e => release(e, false)); btn.addEventListener('pointercancel', e => release(e, true));
  btn.addEventListener('click', e => { if (skipClick && e.isTrusted) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
})();
