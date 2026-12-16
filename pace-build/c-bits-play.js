/* 步調 Pace: the livelier half of the effects adapted from React Bits (credit and license: see c-bits.js, loaded just before this).
     滑鼠   GlowCursor, Ribbons, PixelTrail, TextCursor       → a trail behind the mouse, picked in 設定
     背景   Waves, DotGrid, Aurora, Silk                      → another moving background in place of the theme's own, picked in 設定
     標題   BlurText, DecryptedText, SplitFlapText            → how page titles arrive (takes turns by default)
     方塊   TiltedCard, StarBorder, SpringCheck, Counter      → cards lean, the block that is on now has a running edge, ticks spring, the timer's digits roll
     輸入   TextType, BorderGlow                              → the quick-add box types its own examples and lights up
     送出   FoldSend, SwipeToast                              → a paper plane carries a new task to the list; a fuse shows how long a message stays
     選單   GooeyNav                                          → the highlight stretches over to the page you pick
   The picks are kept on this device. 「動畫特效」 off or the system's reduced-motion setting stops everything. */
(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const on = () => !reduce.matches && !document.body.classList.contains('nofx') && !document.hidden;
  const $ = id => document.getElementById(id);
  const get = (k, d, list) => { try { const v = localStorage.getItem('pace-bits-' + k); return list.some(o => o[0] === v) ? v : d; } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem('pace-bits-' + k, v); } catch (e) {} };
  const MICE = [['glow', '光暈'], ['ribbon', '彩帶'], ['pixel', '像素'], ['shape', '主題小圖案'], ['off', '不要']];
  const BACKS = [['theme', '跟著主題'], ['waves', '流線'], ['dots', '彈性點陣'], ['aurora', '極光'], ['silk', '絲綢']];
  const TITLES = [['mix', '輪流'], ['blur', '模糊變清楚'], ['decrypt', '亂碼解開'], ['flip', '翻牌']];
  const pick = { mouse: get('mouse', 'glow', MICE), back: get('back', 'theme', BACKS), title: get('title', 'mix', TITLES) };

  /* theme colours, read again when the theme changes */
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = c => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#2f62c9'; probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  // two companions for each theme's accent, taken from what that theme already shows (its scene, petals and confetti), so no effect brings in a foreign colour
  const MATES = { default: ['#4f9be8', '#1f9e84'], night: ['#f1dd8d', '#6f86e0'], sakura: ['#f59ab5', '#c98aa0'], ocean: ['#38bdf8', '#0e8f9e'], matcha: ['#8fb36b', '#c3d69b'], neon: ['#ff3d81', '#39ff14'],
    sunset: ['#f59e0b', '#c77fb8'], forest: ['#e8d96a', '#4f9d6a'], lavender: ['#a98be0', '#7f9a6b'], aurora: ['#a78bfa', '#34d399'], snow: ['#7dc3ec', '#8aa4bb'], coffee: ['#c9a47a', '#7a5236'],
    desert: ['#e0a94a', '#4f9a7c'], candy: ['#f59ac6', '#6fb7ea'], galaxy: ['#7dd3fc', '#f0abfc'], autumn: ['#e0a01e', '#9c3b1a'], rain: ['#f2d06b', '#4f7ea8'], ink: ['#8a857a', '#b8433a'] };
  let col = null, colKey = '';
  const colors = () => {
    const cs = getComputedStyle(document.body), a = cs.getPropertyValue('--accent').trim() || '#2f62c9', b = cs.getPropertyValue('--bg').trim() || '#ffffff', id = typeof skin !== 'undefined' && MATES[skin] ? skin : 'default', key = a + '|' + b + '|' + id;
    if (key !== colKey) {
      colKey = key; const A = rgb(a), B = rgb(b), dark = (B[0] * .3 + B[1] * .59 + B[2] * .11) < 110;
      col = { a: A, b: rgb(MATES[id][0]), c: rgb(MATES[id][1]), bg: B, dark };
    }
    return col;
  };
  let colAt = 0;
  const now3 = t => { if (!col || t - colAt > 600) { colAt = t; colors(); } return col; };
  const css3 = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';

  const style = document.createElement('style');
  style.textContent = `
    #bitsMouse { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 85; }
    .bits-plane { position: fixed; left: 0; top: 0; width: 34px; height: 34px; pointer-events: none; z-index: 95; color: var(--accent); filter: drop-shadow(0 4px 6px rgba(0, 0, 0, .25)); }
    .bits-tick { position: fixed; width: 54px; height: 54px; margin: -27px 0 0 -27px; pointer-events: none; z-index: 95; color: var(--c-rest-dot, #3f8f6b); }
    .bits-tick path { fill: none; stroke: currentColor; stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 40; }
    .bits-pill { position: fixed; left: 0; top: 0; border-radius: 8px; background: var(--accent); opacity: .3; pointer-events: none; z-index: 60; }
    .bits-digit { display: inline-block; }
    @media (prefers-reduced-motion: no-preference) {
      body:not(.nofx) .blk.bits-now::before { content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 3px; pointer-events: none; z-index: 1;
        background: conic-gradient(from var(--bits-turn), transparent 0 10%, var(--accent) 34%, transparent 42% 60%, var(--accent) 84%, transparent 92%);
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); animation: bits-turn 4s linear infinite; }
      body:not(.nofx) .blk.bits-now { box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent), 0 0 18px color-mix(in srgb, var(--accent) 45%, transparent); }
      body:not(.nofx) #quickAdd { position: relative; }
      body:not(.nofx) #qa:focus { border-color: transparent; outline-color: transparent;
        background: linear-gradient(var(--panel), var(--panel)) padding-box, conic-gradient(from var(--bits-turn), var(--accent), color-mix(in srgb, var(--accent) 25%, transparent), var(--accent), color-mix(in srgb, var(--accent) 25%, transparent), var(--accent)) border-box;
        border-width: 2px; box-shadow: 0 0 22px color-mix(in srgb, var(--accent) 40%, transparent); animation: bits-turn 3.5s linear infinite; }
      body:not(.nofx) .toast.bits-fuse::after { content: ''; position: absolute; left: 10px; right: 10px; bottom: 3px; height: 3px; border-radius: 3px; transform-origin: left;
        background: linear-gradient(90deg, transparent, var(--accent) 60%, color-mix(in srgb, var(--accent) 55%, var(--bg))); animation: bits-fuse 6s linear forwards; }
    }
    @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
      body:not(.nofx) :is(.task, .goal, .wish, .kpi).bits-spot { transition: transform .28s cubic-bezier(.2, .8, .3, 1), box-shadow .28s ease; }
      body:not(.nofx) :is(.task, .goal, .wish, .kpi).bits-lit { transform: perspective(900px) rotateX(var(--bits-rx, 0deg)) rotateY(var(--bits-ry, 0deg)) translateY(-2px); box-shadow: 0 14px 28px -14px color-mix(in srgb, var(--accent) 60%, transparent); transition-duration: .1s, .28s; }
    }
    @keyframes bits-fuse { from { transform: scaleX(1); } to { transform: scaleX(0); } }`;
  document.head.append(style);

  /* ================= 標題 ================= */
  let turn = 0;
  const zh = '時間計畫專注任務目標方塊步調學習休息完成節奏安排進度日程', en = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&';
  const decrypt = el => {
    const text = el.textContent, letters = Array.from(text), t0 = performance.now(), hold = 320, step = Math.min(120, 700 / letters.length), pool = /[一-鿿]/.test(text) ? zh : en;
    let shown = text, tick = 0;
    el.setAttribute('aria-label', text);
    const frame = now => {
      if (el.textContent !== shown) { el.removeAttribute('aria-label'); return; }   // the page wrote a newer title
      const open = Math.floor((now - t0 - hold) / step);
      if (open >= letters.length) { el.textContent = text; el.removeAttribute('aria-label'); return; }
      if (now - tick > 45) { tick = now; shown = letters.map((c, i) => i < open || /\s/.test(c) ? c : pool[Math.floor(Math.random() * pool.length)]).join(''); el.textContent = shown; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    setTimeout(() => { if (el.textContent === shown && shown !== text) el.textContent = text; el.removeAttribute('aria-label'); }, hold + step * letters.length + 900);
  };
  const FLIP = [{ transform: 'perspective(300px) rotateX(-100deg)', opacity: 0 }, { transform: 'perspective(300px) rotateX(28deg)', opacity: 1, offset: .55 }, { transform: 'perspective(300px) rotateX(-10deg)', offset: .8 }, { transform: 'none', opacity: 1 }];
  // c-bits.js asks this for every new page: true = handled here, an array = keyframes for its letter-by-letter entrance, nothing = blur
  window.paceTitleFx = el => {
    const kind = pick.title === 'mix' ? ['blur', 'decrypt', 'flip'][turn++ % 3] : pick.title;
    if (kind === 'decrypt') { decrypt(el); return true; }
    return kind === 'flip' ? FLIP : null;
  };

  /* ================= 滑鼠 ================= */
  let mc = null, mctx = null, mraf = 0, mx = 0, my = 0, mt = 0, lx = null, ly = null, trail = [], bits = [], chains = null;
  // pictures are drawn once and then only stamped: drawing an emoji at a new size, or a new gradient, for every dot of every frame was what stuttered
  const stamps = new Map();
  const stamp = (key, size, draw) => { let cv = stamps.get(key); if (!cv) { if (stamps.size > 12) stamps.clear(); cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d'), size); stamps.set(key, cv); } return cv; };
  const mouseFrame = now => {
    mraf = 0;
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight, k = now3(now);
    if (mc.width !== Math.round(w * dpr) || mc.height !== Math.round(h * dpr)) { mc.width = Math.round(w * dpr); mc.height = Math.round(h * dpr); }
    const c = mctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, w, h); c.lineCap = c.lineJoin = 'round';
    let alive = false;
    if (pick.mouse === 'glow') {
      trail = trail.filter(p => now - p.t < 520); alive = trail.length > 0;
      const core = k.dark ? k.a : k.b, soft = stamp('glow' + core + k.a, 128, (x, z) => { const g = x.createRadialGradient(z / 2, z / 2, 0, z / 2, z / 2, z / 2); g.addColorStop(0, css3(core, .34)); g.addColorStop(.45, css3(core, .16)); g.addColorStop(1, css3(k.a, 0)); x.fillStyle = g; x.fillRect(0, 0, z, z); });
      for (let i = trail.length - 1; i >= 0; i--) {
        const p = trail[i], life = Math.max(0, Math.min(1, 1 - (now - p.t) / 520)), r = 10 + 30 * life; c.globalAlpha = life; c.drawImage(soft, p.x - r, p.y - r, r * 2, r * 2);
      }
    } else if (pick.mouse === 'ribbon') {
      if (!chains) chains = [k.a, k.b, k.c].map((cc, n) => ({ n, pts: Array.from({ length: 22 }, () => ({ x: mx, y: my, vx: 0, vy: 0 })) }));
      const cols = [k.a, k.b, k.c];
      for (const ch of chains) {
        const off = (ch.n - 1) * 9; let tx = mx + off, ty = my + off * .6, far = 0;
        ch.pts.forEach((p, i) => {
          if (!i) { p.vx = (p.vx + (tx - p.x) * (.16 - ch.n * .025)) * .7; p.vy = (p.vy + (ty - p.y) * (.16 - ch.n * .025)) * .7; p.x += p.vx; p.y += p.vy; }
          else { p.x += (tx - p.x) * .48; p.y += (ty - p.y) * .48; }
          tx = p.x; ty = p.y; far = Math.max(far, Math.abs(p.x - ch.pts[0].x) + Math.abs(p.y - ch.pts[0].y));
        });
        if (far > 1.5 || now - mt < 200) alive = true;
        if (far > 1.5) {
          const P = ch.pts, L = [], Rr = [];
          P.forEach((p, i) => { const q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)], vx = q.x - o.x, vy = q.y - o.y, v = Math.hypot(vx, vy) || 1, w = 5.5 * Math.pow(1 - i / P.length, .8) * Math.min(1, i / 2 + .35); L.push([p.x - vy / v * w, p.y + vx / v * w]); Rr.push([p.x + vy / v * w, p.y - vx / v * w]); });
          const tail = P[P.length - 1], g = c.createLinearGradient(P[0].x, P[0].y, tail.x, tail.y); g.addColorStop(0, css3(cols[ch.n], .85 * Math.min(1, far / 30))); g.addColorStop(1, css3(cols[ch.n], .08)); c.fillStyle = g;
          const edge = E => { for (let i = 1; i < E.length; i++) c.quadraticCurveTo(E[i - 1][0], E[i - 1][1], (E[i - 1][0] + E[i][0]) / 2, (E[i - 1][1] + E[i][1]) / 2); };
          c.beginPath(); c.moveTo(...L[0]); edge(L); Rr.reverse(); c.lineTo(...Rr[0]); edge(Rr); c.closePath(); c.fill();
        }
      }
      if (!alive) chains = null;
    } else {
      const ms = pick.mouse === 'pixel' ? 620 : 1100;
      bits = bits.filter(b => now - b.t < ms); alive = bits.length > 0;
      for (const b of bits) {
        const p = Math.max(0, (now - b.t) / ms);
        if (pick.mouse === 'pixel') { const s = 15 * (1 - p * .55); c.fillStyle = css3([k.a, k.b, k.c][b.n % 3], .55 * (1 - p)); c.beginPath(); c.roundRect ? c.roundRect(b.x - s / 2, b.y - s / 2, s, s, 4) : c.rect(b.x - s / 2, b.y - s / 2, s, s); c.fill(); }
        else { const pic = stamp('pic' + b.s + k.a, 64, (x, z) => { x.fillStyle = css3(k.a, 1); x.font = '44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(b.s, z / 2, z / 2 + 2); }), z = (19 - p * 7) * 64 / 44; c.save(); c.globalAlpha = 1 - p * p; c.translate(b.x + Math.sin(p * 5 + b.n) * 12, b.y + p * 46); c.rotate(Math.sin(b.n) * .6 + p * 1.6); c.drawImage(pic, -z / 2, -z / 2, z, z); c.restore(); }
      }
    }
    if (alive) mraf = requestAnimationFrame(mouseFrame); else { mc.hidden = true; mc.style.display = 'none'; }
  };
  const mouseStart = () => { if (!mc) { mc = Object.assign(document.createElement('canvas'), { id: 'bitsMouse' }); mc.setAttribute('aria-hidden', 'true'); document.body.append(mc); mctx = mc.getContext('2d'); } if (mc.hidden) { mc.hidden = false; mc.style.display = ''; } if (!mraf) mraf = requestAnimationFrame(mouseFrame); };
  let count = 0;
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    mx = e.clientX; my = e.clientY; mt = performance.now();
    if (pick.mouse === 'off' || !on()) { lx = null; return; }
    if (lx === null) { lx = mx; ly = my; }
    const d = Math.hypot(mx - lx, my - ly);
    if (pick.mouse === 'glow') { const n = Math.min(12, Math.ceil(d / 9)); for (let i = 1; i <= n; i++) trail.push({ x: lx + (mx - lx) * i / n, y: ly + (my - ly) * i / n, t: mt }); if (trail.length > 90) trail.splice(0, trail.length - 90); lx = mx; ly = my; }
    else if (pick.mouse === 'ribbon') { lx = mx; ly = my; }
    else {
      const gap = pick.mouse === 'pixel' ? 14 : 38; if (d < gap) return;
      const n = Math.min(14, Math.floor(d / gap));
      for (let i = 1; i <= n; i++) {
        let x = lx + (mx - lx) * i / n, y = ly + (my - ly) * i / n;
        if (pick.mouse === 'pixel') { x = Math.round(x / 15) * 15; y = Math.round(y / 15) * 15; if (bits.some(b => b.x === x && b.y === y && mt - b.t < 200)) continue; }
        bits.push({ x, y, t: mt, n: count++, s: (window.paceSkinInfo ? window.paceSkinInfo(skin).icon : '') || '✦' });
      }
      if (bits.length > 80) bits.splice(0, bits.length - 80);
      lx = mx; ly = my;
    }
    mouseStart();
  }, { passive: true });

  /* ================= 背景 ================= */
  // these draw on the page's own background canvas (fxBg) in its own loop, so size, scale, hidden pages and the switch in 設定 are already handled
  const shock = [];
  addEventListener('pointerdown', e => { if (pick.back !== 'theme') { shock.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (shock.length > 4) shock.shift(); } }, { passive: true });
  let dots = null, dotKey = '', near = 0, gl = null, t0 = performance.now();
  const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
  const NOISE = 'precision highp float; uniform vec2 R; uniform float T, D; uniform vec2 M; uniform vec3 A, B, C;' +
    'float pm(float x) { return mod((x * 34. + 1.) * x, 289.); } float h(vec2 p) { p = mod(floor(p + .5), 289.); return fract(pm(pm(p.x) + p.y) / 41.); }' +
    'float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }' +
    'float f3(vec2 p) { return n(p) * .55 + n(p * 2.1 + 7.) * .3 + n(p * 4.3 - 3.) * .15; }';
  const FRAG = {
    aurora: NOISE + `void main() { vec2 u = gl_FragCoord.xy / R; float y = 1. - u.y, a = 0.; vec3 c = vec3(0.);
      for (int k = 0; k < 3; k++) { float l = float(k), hem = .5 + l * .14 + (f3(vec2(u.x * (1.7 + l * .7) + T * .035 * (1. + l) + l * 9., T * .06 + l * 4.)) - .5) * .6 + .12 * exp(-pow((u.x - M.x) / .2, 2.));
        float s = smoothstep(hem, hem - .62, y) * smoothstep(hem + .07, hem, y), r = .65 + .35 * n(vec2(u.x * 42. + l * 20., T * .35)), g = s * r * (1. - l * .2);
        c += (k == 0 ? A : k == 1 ? B : C) * g; a += g; }
      gl_FragColor = vec4(a > .001 ? c / a : A, clamp(a, 0., 1.) * mix(.8, .8, D)); }`,
    silk: NOISE + `void main() { vec2 u = (gl_FragCoord.xy - .5 * R) / R.y; vec2 q = u * 1.15 + (M - .5) * .12; float w = f3(q + T * .05) * 2.2; q += vec2(w * .5, f3(q * 1.3 - T * .04) * .9);
      float s = sin((q.x * .9 + q.y * 1.4) * 5. + w * 3. + T * .28), e = cos((q.x * .9 + q.y * 1.4) * 5. + w * 3. + T * .28), g = pow(max(0., s * .5 + .5), 3.) , v = .5 + .5 * sin(q.x * 2. + T * .1);
      vec3 c = mix(A, mix(B, C, v), .5 + .5 * e); gl_FragColor = vec4(c + g * .3, (.1 + .55 * g) * mix(.6, .8, D)); }`
  };
  function shader(kind) {
    if (gl && gl.kind === kind && !gl.x.isContextLost()) return gl;
    const cv = document.createElement('canvas'), x = cv.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false, depth: false }); if (!x) return null;
    const make = (type, src) => { const s = x.createShader(type); x.shaderSource(s, src); x.compileShader(s); if (!x.getShaderParameter(s, x.COMPILE_STATUS)) throw new Error(x.getShaderInfoLog(s)); return s; };
    const pr = x.createProgram(); x.attachShader(pr, make(x.VERTEX_SHADER, VERT)); x.attachShader(pr, make(x.FRAGMENT_SHADER, FRAG[kind])); x.linkProgram(pr); x.useProgram(pr);
    x.bindBuffer(x.ARRAY_BUFFER, x.createBuffer()); x.bufferData(x.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), x.STATIC_DRAW);
    const at = x.getAttribLocation(pr, 'p'); x.enableVertexAttribArray(at); x.vertexAttribPointer(at, 2, x.FLOAT, false, 0, 0);
    gl?.x.getExtension('WEBGL_lose_context')?.loseContext();
    return gl = { kind, x, cv, u: n => x.getUniformLocation(pr, n) };
  }
  const BACK = {
    waves(c, W, H, t, k) {
      const gap = 34, rows = Math.ceil(H / gap) + 3, now = performance.now(), live = shock.filter(s => now - s.t < 1500); c.lineWidth = 1.6;
      for (let n = 0; n < 3; n++) {   // every third line shares a colour and one path
        c.strokeStyle = css3([k.a, k.b, k.c][n], k.dark ? .5 : .42); c.beginPath();
        for (let r = -1 + n; r < rows; r += 3) for (let x = -24; x <= W + 24; x += 24) {
          let y = r * gap + Math.sin(x * .006 + t * .55 + r * .21) * 19 + Math.sin(x * .013 - t * .38 + r * .5) * 8;
          if (near > .01) { const dx = x - mx, dy = y - my, d = dx * dx + dy * dy; if (d < 52900) { const f = 1 - Math.sqrt(d) / 230; y += dy / (Math.abs(dy) + 26) * 46 * near * f * f; } }
          for (const s of live) { const R = (now - s.t) * .6, q = Math.hypot(x - s.x, y - s.y) - R; if (Math.abs(q) < 70) y += Math.cos(q / 70 * 1.57) * 24 * (1 - R / 900); }
          x === -24 ? c.moveTo(x, y) : c.lineTo(x, y);
        }
        c.stroke();
      }
    },
    dots(c, W, H, t, k) {
      const gap = 30, key = W + 'x' + H;
      if (key !== dotKey) { dotKey = key; dots = []; for (let y = gap / 2; y < H; y += gap) for (let x = gap / 2; x < W; x += gap) dots.push({ x, y, ox: 0, oy: 0, vx: 0, vy: 0 }); }
      const now = performance.now(), still = [];
      for (const p of dots) {
        const dx = p.x + p.ox - mx, dy = p.y + p.oy - my, d = Math.hypot(dx, dy) || 1, f = near > .01 && d < 130 ? (1 - d / 130) * near : 0;
        if (f) { p.vx += dx / d * f * 2.4; p.vy += dy / d * f * 2.4; }
        for (const s of shock) { const R = (now - s.t) * .6; if (R > 800) continue; const sx = p.x - s.x, sy = p.y - s.y, q = Math.hypot(sx, sy) || 1; if (Math.abs(q - R) < 34) { const g = 3 * (1 - R / 800); p.vx += sx / q * g; p.vy += sy / q * g; } }
        p.vx = (p.vx - p.ox * .07) * .86; p.vy = (p.vy - p.oy * .07) * .86; p.ox += p.vx; p.oy += p.vy;
        const m = Math.min(1, f + Math.hypot(p.ox, p.oy) / 26), r = 1.9 + 3 * m;
        if (m < .04) { still.push(p); continue; }
        c.fillStyle = css3(m > .3 ? k.b : k.a, (k.dark ? .4 : .34) + .5 * m); c.beginPath(); c.arc(p.x + p.ox, p.y + p.oy, r, 0, 6.283); c.fill();
      }
      c.fillStyle = css3(k.a, k.dark ? .4 : .34); c.beginPath(); for (const p of still) c.rect(p.x - 1.7, p.y - 1.7, 3.4, 3.4); c.fill();   // resting dots in one go
    },
    gl(c, W, H, t, k, kind) {
      const g = shader(kind); if (!g) return BACK.waves(c, W, H, t, k);
      const w = Math.max(160, Math.round(W / 3)), h = Math.max(120, Math.round(H / 3)), x = g.x;   // soft shapes: a third of the size looks the same and costs a ninth
      if (g.cv.width !== w || g.cv.height !== h) { g.cv.width = w; g.cv.height = h; }
      x.viewport(0, 0, w, h); x.clearColor(0, 0, 0, 0); x.clear(x.COLOR_BUFFER_BIT); x.uniform2f(g.u('R'), w, h); x.uniform1f(g.u('T'), t); x.uniform1f(g.u('D'), k.dark ? 1 : 0); x.uniform2f(g.u('M'), mx / W, 1 - my / H);
      // soft blends only between near neighbours: accent and first companion, lighter on light themes (opposite colours would meet in grey)
      const lift = (c, w) => c.map(v => (v + (255 - v) * w) / 255), mid = k.a.map((v, i) => v * .45 + k.b[i] * .55);
      x.uniform3f(g.u('A'), ...lift(k.a, k.dark ? 0 : .3)); x.uniform3f(g.u('B'), ...lift(k.b, k.dark ? 0 : .15)); x.uniform3f(g.u('C'), ...lift(mid, k.dark ? 0 : .42)); x.drawArrays(x.TRIANGLES, 0, 3);
      c.imageSmoothingEnabled = true; c.drawImage(g.cv, 0, 0, W, H);
    }
  };
  if (typeof drawBg === 'function' && typeof fx !== 'undefined') {
    const draw0 = drawBg; let broken = false, odd = false, last = 0, pace = 16, busy = false;
    window.drawBg = function (ctx) {
      if (pick.back === 'theme' || broken) return draw0(ctx);
      const now = performance.now(); pace += (Math.min(60, now - last) - pace) * .05; last = now; busy = busy ? pace > 18 : pace > 24;
      if (pick.back === 'waves' && busy && (odd = !odd)) return;   // every frame; only a computer that cannot keep up gets every second one
      const k = now3(now); near += ((now - mt < 1600 ? 1 : 0) - near) * .06;
      ctx.clearRect(0, 0, fx.w, fx.h); ctx.globalAlpha = 1;
      try { const t = (now - t0) / 1000; pick.back === 'waves' || pick.back === 'dots' ? BACK[pick.back](ctx, fx.w, fx.h, t, k) : BACK.gl(ctx, fx.w, fx.h, t, k, pick.back); }
      catch (e) { broken = true; console.warn('background', e); }
    };
  }

  /* ================= 方塊 ================= */
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const el = e.target.closest ? e.target.closest('.task, .goal, .wish, .kpi') : null; if (!el || !el.classList.contains('bits-lit')) return;
    const w = el.offsetWidth, h = el.offsetHeight, r = el.getBoundingClientRect(), most = Math.min(6, 900 / w * 2.2);   // wide rows lean less
    el.style.setProperty('--bits-ry', (((e.clientX - r.left) / w - .5) * 2 * most).toFixed(2) + 'deg'); el.style.setProperty('--bits-rx', ((.5 - (e.clientY - r.top) / h) * 2 * most).toFixed(2) + 'deg');
  }, { passive: true });

  const markNow = () => {
    const d = new Date(), m = d.getHours() * 60 + d.getMinutes(), day = (d.getDay() + 6) % 7;
    const cur = typeof state !== 'undefined' && state.week && isThisWeek() ? state.week.blocks.find(b => b.day === day && !b.done && !b.skipped && !b.failed && toMin(b.start) <= m && m < toMin(b.start) + b.minutes) : null;
    document.querySelectorAll('#grid .blk').forEach(el => el.classList.toggle('bits-now', !!cur && el.dataset.drag === 'block:' + cur.id));
  };
  if ($('grid')) { new MutationObserver(() => { try { markNow(); } catch (e) {} }).observe($('grid'), { childList: true }); setInterval(() => { try { if (!document.hidden) markNow(); } catch (e) {} }, 30000); try { markNow(); } catch (e) {} }

  // a tick that springs up where you ticked; it floats above the list, because the row itself moves away at once
  document.addEventListener('change', e => {
    const el = e.target; if (!el.matches || !el.matches('.round') || !el.checked || !on() || el.closest('dialog')) return;
    const r = el.getBoundingClientRect(); if (!r.width) return;
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 32 32'); s.setAttribute('class', 'bits-tick'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<path d="M7 17 L14 24 L26 9"/>';
    s.style.left = r.left + r.width / 2 + 'px'; s.style.top = r.top + r.height / 2 + 'px'; document.body.append(s);
    s.firstChild.animate([{ strokeDashoffset: 40 }, { strokeDashoffset: 0 }], { duration: 260, delay: 60, easing: 'ease-out', fill: 'both' });
    s.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.25)', opacity: 1, offset: .35 }, { transform: 'scale(.95)', offset: .5 }, { transform: 'scale(1)', opacity: 1, offset: .7 }, { transform: 'scale(1) translateY(-16px)', opacity: 0 }], { duration: 850, easing: 'ease-out' });
    setTimeout(() => s.remove(), 840);
  }, true);

  // the timer's digits roll; its text stays the same for anything that reads it
  const time = $('fTime');
  if (time) {
    let before = time.textContent;
    new MutationObserver(() => {
      const text = time.textContent; if (time.children.length || text === before) return;   // our own letters, or nothing new
      const old = before; before = text; if (!on() || !time.getClientRects().length) return;
      time.replaceChildren(...Array.from(text).map((ch, i) => { const s = document.createElement('span'); s.className = 'bits-digit'; s.textContent = ch; if (old[i] !== ch && old.length === text.length) s.animate([{ transform: 'translateY(-26%)', opacity: 0, filter: 'blur(3px)' }, { transform: 'translateY(3%)', opacity: 1, offset: .7 }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], { duration: 380, easing: 'cubic-bezier(.2, .8, .3, 1)' }); return s; }));
    }).observe(time, { childList: true });
  }

  /* ================= 輸入 ================= */
  const qa = $('qa');
  if (qa && !reduce.matches) {
    const lines = () => window.paceLang && window.paceLang() === 'en' ? ['Quick add, press Enter', 'tomorrow 19:00 maths 50分', 'vocab 30分 12/20'] : ['快速新增，按 Enter', '明天 19:00 數學題目 50分', '週五前 英文作業 30分', '每週 背單字 20分'];
    const rest = qa.placeholder; let line = 0, at = 0, back = false;
    const type = () => {
      let wait = 1500;
      if (!on() || qa.value || document.activeElement === qa || !qa.getClientRects().length) { if (qa.placeholder !== rest && document.activeElement !== qa) qa.placeholder = rest; at = 0; back = false; }
      else {
        const L = lines(), text = Array.from(L[line % L.length]);
        if (!back) { at++; qa.placeholder = text.slice(0, at).join('') + (at < text.length ? '▏' : ''); wait = 85; if (at >= text.length) { back = true; wait = 2600; } }
        else { at -= 2; if (at <= 0) { at = 0; back = false; line++; wait = 350; } else wait = 35; qa.placeholder = text.slice(0, Math.max(1, at)).join('') + '▏'; }
      }
      setTimeout(type, wait);
    };
    setTimeout(type, 2500);
    qa.addEventListener('focus', () => { qa.placeholder = rest; });
  }

  /* ================= 送出 ================= */
  function plane(x, y, tx, ty, land) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'bits-plane'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path fill="currentColor" d="M2.2 11.2 21.4 2.6c.6-.3 1.2.4.9 1L13.8 21.8c-.3.7-1.3.6-1.5-.1l-2-7.1-7.9-2c-.8-.2-.9-1.1-.2-1.4z"/><path d="M10.3 14.6 21.6 3" stroke="rgba(255,255,255,.75)" stroke-width="1.2" fill="none"/>';
    document.body.append(s);
    const cx = (x + tx) / 2 + (tx > x ? 60 : 190), cy = Math.min(y, ty) - 130, frames = [];   // an arc, nose along the path
    for (let i = 0; i <= 20; i++) {
      const t = i / 20, u = 1 - t, px = u * u * x + 2 * u * t * cx + t * t * tx, py = u * u * y + 2 * u * t * cy + t * t * ty, vx = 2 * u * (cx - x) + 2 * t * (tx - cx), vy = 2 * u * (cy - y) + 2 * t * (ty - cy);
      frames.push({ transform: `translate(${(px - 17).toFixed(1)}px, ${(py - 17).toFixed(1)}px) rotate(${(Math.atan2(vy, vx) * 57.3 + 45).toFixed(1)}deg) scale(${(t < .12 ? .3 + t * 8 : 1.26 - t * .7).toFixed(2)})`, opacity: t > .93 ? 0 : 1 });
    }
    s.animate(frames, { duration: 900, easing: 'cubic-bezier(.45, .05, .4, 1)', fill: 'forwards' });
    setTimeout(() => { s.remove(); if (land) land(); }, 880);
  }
  document.addEventListener('submit', e => {
    if (e.target.id !== 'quickAdd') return;
    const typed = qa.value.trim(); if (!typed || !on()) return;
    const r = qa.getBoundingClientRect(), had = new Set([...document.querySelectorAll('#tasks .round[data-tdone], #grid .blk[data-drag]')].map(e => e.dataset.tdone || e.dataset.drag));
    const look = n => {   // wait for the app to take it: the box empties and a new task or block appears
      if (qa.value) { if (n < 8) setTimeout(() => look(n + 1), 60); return; }
      const el = [...document.querySelectorAll('#tasks .round[data-tdone], #grid .blk[data-drag]')].find(e => !had.has(e.dataset.tdone || e.dataset.drag) && e.getClientRects().length);
      const box = el && (el.closest('.task') || el), t = box && box.getBoundingClientRect(), seen = t && t.bottom > 0 && t.top < innerHeight;
      plane(r.right - 40, r.top + r.height / 2, seen ? t.left + Math.min(120, t.width / 2) : innerWidth - 50, seen ? t.top + Math.min(24, t.height / 2) : 40, () => {
        if (seen && box.isConnected) box.animate([{ boxShadow: '0 0 0 0 var(--accent)', scale: '1' }, { boxShadow: '0 0 0 6px color-mix(in srgb, var(--accent) 45%, transparent)', scale: '1.03', offset: .35 }, { boxShadow: '0 0 0 12px transparent', scale: '1' }], { duration: 620, easing: 'ease-out' });
      });
    };
    setTimeout(() => look(0), 60);
  }, true);
  // added through the card (c-triage.js): the plane leaves from its button
  addEventListener('pace-added', e => {
    if (!on()) return; const from = document.querySelector('#trAct .primary')?.getBoundingClientRect(), id = e.detail && e.detail.id, box = [...document.querySelectorAll('#tasks .round[data-tdone]')].find(x => x.dataset.tdone === id)?.closest('.task') || [...document.querySelectorAll('#grid .blk')].find(b => state.week.blocks.some(x => x.taskId === id && b.dataset.drag === 'block:' + x.id));
    const t = box && box.getBoundingClientRect(), seen = t && t.width && t.bottom > 0 && t.top < innerHeight, x = from && from.width ? from.left + from.width / 2 : innerWidth / 2, y = from && from.width ? from.top : innerHeight * .7;
    plane(x, y, seen ? t.left + Math.min(120, t.width / 2) : innerWidth - 50, seen ? t.top + Math.min(24, t.height / 2) : 40);
  });
  if (typeof toast === 'function' && $('toast')) {
    const toast0 = toast;
    window.toast = function () { const r = toast0.apply(this, arguments), el = $('toast'); el.classList.remove('bits-fuse'); void el.offsetWidth; el.classList.add('bits-fuse'); return r; };
  }

  /* ================= 選單 ================= */
  let here = document.querySelector('.workspace-nav [aria-current="page"]');
  const nav = document.querySelector('.workspace-nav');
  if (nav) new MutationObserver(() => {
    const to = nav.querySelector('[aria-current="page"]'); if (!to || to === here) return;
    const from = here; here = to; if (!from || !on() || !from.getClientRects().length || !to.getClientRects().length) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), p = document.createElement('i'); p.className = 'bits-pill'; p.setAttribute('aria-hidden', 'true'); document.body.append(p);
    const top = Math.min(a.top, b.top), tall = Math.max(a.bottom, b.bottom) - top, at = (r, y, h, o) => ({ transform: `translate(${r.left}px, ${y}px)`, width: r.width + 'px', height: h + 'px', opacity: o });
    const mid = at(b, top, tall, .3); mid.offset = .42;
    p.animate([at(a, a.top, a.height, .34), mid, at(b, b.top, b.height, 0)], { duration: 520, easing: 'cubic-bezier(.4, 0, .2, 1)' }); setTimeout(() => p.remove(), 515);
  }).observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });

  /* ================= 設定 ================= */
  const anchor = $('fxToggle')?.closest('label');
  if (anchor) {
    const box = document.createElement('div'); box.className = 'pref-grid'; box.id = 'bitsPrefs';
    for (const [k, name, list] of [['mouse', '滑鼠拖尾', MICE], ['back', '動態背景', BACKS], ['title', '標題動畫', TITLES]]) {
      const label = document.createElement('label'), sel = document.createElement('select'); sel.id = 'bits-' + k;
      for (const [v, t] of list) sel.add(new Option(t, v)); sel.value = pick[k];
      sel.addEventListener('change', () => { pick[k] = sel.value; set(k, sel.value); trail = []; bits = []; chains = null; if (typeof kickFx === 'function' && fxOn) kickFx(); });
      label.append(name, sel); box.append(label);
    }
    anchor.after(box);
  }
})();
