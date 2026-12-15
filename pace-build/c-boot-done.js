/* 步調 Pace: the page is complete: drop the opening screen (c-boot.js) and remember this theme's colours for the next start. */
(() => {
  document.querySelectorAll('link[data-late-font]').forEach(l => { l.media = 'all'; });   // the font list loads beside the page (media=print) instead of holding up every script
  const keep = () => { try { const s = getComputedStyle(document.body), v = n => s.getPropertyValue(n).trim(); localStorage.setItem('pace-boot', v('--bg') + '|' + (v('--accent') || v('--accent-ink'))); } catch (e) {} };
  requestAnimationFrame(() => requestAnimationFrame(() => { keep(); if (window.paceBootDone) window.paceBootDone(); }));
  if (document.hidden && window.paceBootDone) window.paceBootDone();   // a background tab draws no frames
  new MutationObserver(() => setTimeout(keep, 600)).observe(document.body, { attributes: true, attributeFilter: ['data-skin'] });
})();
