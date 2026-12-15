/* 步調 Pace: opening screen. The page draws its plain base layout first and the scripts at the end turn it into the real one; this covers
   that moment, in the colours of the theme used last time, so only the finished page is ever seen, and spares the browser from laying
   out the unfinished page again and again (that was over a second). First thing in <body>;
   c-boot-done.js, last in <body>, takes it away. If a later script fails it goes away by itself. Used by C and A. */
(() => {
  const root = document.documentElement; let c = [];
  try { c = (localStorage.getItem('pace-boot') || '').split('|'); } catch (e) {}
  const ok = v => /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\))$/i.test(v || ''), dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const style = document.createElement('style');
  style.textContent = `html.pace-booting body > :not(#paceBoot) { visibility: hidden !important; content-visibility: hidden; }
    #paceBoot { position: fixed; inset: 0; z-index: 2147483000; display: grid; place-items: center; background: ${ok(c[0]) ? c[0] : dark ? '#17181a' : '#f7f7f5'}; color: ${ok(c[1]) ? c[1] : '#43866b'}; transition: opacity .28s ease; }
    #paceBoot.bye { opacity: 0; pointer-events: none; }
    #paceBoot div { display: grid; gap: 7px; width: 76px; } #paceBoot i { height: 15px; border-radius: 5px; background: currentColor; transform-origin: left; animation: pace-boot 1.5s cubic-bezier(.4, 0, .2, 1) infinite alternate; }
    #paceBoot i:nth-child(1) { width: 62%; } #paceBoot i:nth-child(2) { width: 100%; opacity: .62; animation-delay: .16s; } #paceBoot i:nth-child(3) { width: 44%; opacity: .34; animation-delay: .32s; }
    @keyframes pace-boot { from { transform: scaleX(.45); } to { transform: scaleX(1); } }
    @media (prefers-reduced-motion: reduce) { #paceBoot i { animation: none; } #paceBoot { transition: none; } }`;
  const el = document.createElement('div'); el.id = 'paceBoot'; el.setAttribute('role', 'status'); el.setAttribute('aria-label', 'Loading'); el.innerHTML = '<div><i></i><i></i><i></i></div>';
  document.body.prepend(style, el); root.classList.add('pace-booting');
  let gone = false;
  window.paceBootDone = () => {
    if (gone) return; gone = true; root.classList.remove('pace-booting'); el.classList.add('bye'); setTimeout(() => { el.remove(); style.remove(); }, 320);
  };
  document.addEventListener('DOMContentLoaded', () => setTimeout(window.paceBootDone, 400)); setTimeout(window.paceBootDone, 12000);
})();
