/* 步調 Pace: tidier task cards. A card shows what you need at a glance (title, length, due date, 開始專注); suggested times,
   the reminder switch and delete fold away behind 「⋯」. A reminder that is on stays visible. What you opened stays open while
   the list redraws. Looks only: every control is the page's own. Used by C and A. */
(() => {
  'use strict';
  const list = document.getElementById('tasks');
  if (!list) return;
  const style = document.createElement('style');
  style.textContent = `
    .task.td-card { grid-template-columns: 22px minmax(0, 1fr) auto; row-gap: 6px; padding: 14px 10px 14px 14px; }
    .task.td-card .title { grid-column: 2; font-weight: 600; } .task.td-card :is(.meta, .sugg) { grid-column: 2 / -1; }
    .task.td-card .td-more { grid-column: 3; grid-row: 1; display: grid; place-items: center; width: 32px; height: 28px; margin: -3px 0; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--muted); cursor: pointer; }
    .task.td-card .td-more:hover { background: color-mix(in srgb, var(--fg) 7%, transparent); color: var(--fg); }
    .task.td-card .td-more i { display: block; width: 4px; height: 4px; border-radius: 50%; background: currentColor; box-shadow: -7px 0 currentColor, 7px 0 currentColor; transition: rotate .22s cubic-bezier(.2, .7, .2, 1); } .task.td-card.td-open .td-more i { rotate: 90deg; }
    .task.td-card .tfocus { border-color: transparent; background: var(--accent-soft); }
    .task.td-card:not(.td-open) :is(.sugg, [data-gtdel]), .task.td-card:not(.td-open) .rem-tg:not(:has(input:checked)) { display: none !important; }
    @media (prefers-reduced-motion: no-preference) { body:not(.nofx) .task.td-card.td-fresh :is(.sugg, .rem-tg, [data-gtdel]) { animation: td-in .24s cubic-bezier(.2, .7, .2, 1); } }
    @keyframes td-in { from { opacity: 0; translate: 0 -6px; } }
    @media (pointer: coarse) { .task.td-card .td-more { width: 44px; height: 44px; margin: -11px -4px -11px 0; } }`;
  document.body.append(style);
  const open = new Set(), en = () => window.paceLang && window.paceLang() === 'en';
  const idOf = row => row.querySelector('[data-tdone]')?.dataset.tdone;
  function paint() {
    list.querySelectorAll('.task:not(.td-card)').forEach(row => {
      const id = idOf(row), title = row.querySelector('.title'); if (!id || !title) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'td-more'; b.innerHTML = '<i></i>';
      row.classList.add('td-card'); row.classList.toggle('td-open', open.has(id)); b.setAttribute('aria-expanded', String(open.has(id))); b.setAttribute('aria-label', (en() ? 'More for ' : '更多：') + title.textContent.trim()); title.after(b);
    });
  }
  list.addEventListener('click', e => {
    const b = e.target.closest('.td-more'); if (!b) return;
    const row = b.closest('.task'), id = idOf(row), show = !open.has(id); show ? open.add(id) : open.delete(id);
    row.classList.toggle('td-open', show); row.classList.toggle('td-fresh', show); b.setAttribute('aria-expanded', String(show));
  });
  new MutationObserver(paint).observe(list, { childList: true }); paint();
})();
