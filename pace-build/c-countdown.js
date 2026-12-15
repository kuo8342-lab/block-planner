/* 步調 Pace: countdown days (倒數日). The nearest ones sit beside the timetable's title as small labels, 「學測 38 天」; a tap opens the
   whole list, where you add, change or delete them. Exams and holidays everybody asks for are one tap away.
   Kept in config/main.countdowns, so they follow the account like everything else. Used by C and A. */
(() => {
  'use strict';
  const bar = document.querySelector('.calendar-topbar');
  if (!bar || typeof state === 'undefined' || typeof saveConfig !== 'function') return;
  const $ = id => document.getElementById(id), tr = (zh, en) => window.paceLang && window.paceLang() === 'en' ? en : zh;
  // Taiwan, school year 115 (2026-27). Exam days: CEEC's handbook; breaks: the common calendar, schools may differ by a day or two.
  const READY = [
    [tr('學測', 'GSAT'), '2027-01-22', '2027-01-24'], [tr('寒假', 'Winter break'), '2027-01-21', '2027-02-10', 1], [tr('下學期開學', 'Spring term starts'), '2027-02-11', '', 1],
    [tr('暑假', 'Summer break'), '2027-07-01', '', 1], [tr('分科測驗', 'AST'), '2027-07-10', '2027-07-11']];
  const DATE = /^\d{4}-\d\d-\d\d$/, MAX = 40;
  const list = () => (Array.isArray(state.config?.countdowns) ? state.config.countdowns : []).filter(c => c && c.id && c.name && DATE.test(c.date));
  const num = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };   // whole days, so summer time or the hour never shifts a count
  const today = () => num(ymd(new Date()));
  // a yearly one (a birthday) always means its next time: { date, end } moved on by whole years; 29 February is 28 February in other years
  const later = (s, n) => { const y = Number(s.slice(0, 4)) + n, md = s.slice(4); return y + (md === '-02-29' && new Date(y, 1, 29).getMonth() !== 1 ? '-02-28' : md); };
  function next(c) {
    if (!c.yearly) return c;
    const t = today(), end = c.end && DATE.test(c.end) && c.end > c.date ? c.end : ''; let n = 0;
    while (n < 200 && num(later(end || c.date, n)) < t) n++;
    return { ...c, date: later(c.date, n), end: end && later(end, n) };
  }
  function look(raw) {   // where a countdown stands: big = the number, unit = the words after it
    const c = next(raw), t = today(), a = num(c.date), z = c.end && DATE.test(c.end) && c.end > c.date ? num(c.end) : a;
    if (t < a) return { when: 1, left: a - t, big: a - t, unit: tr('天', a - t === 1 ? 'day' : 'days') };
    if (t > z) return { when: -1, left: t - z, big: t - z, unit: tr('天前', t - z === 1 ? 'day ago' : 'days ago') };
    if (z === a) return { when: 0, left: 0, big: '', unit: tr('就是今天', 'Today') };
    return { when: 0, left: 0, big: z - t, unit: z === t ? '' : tr('天後結束', z - t === 1 ? 'day left' : 'days left'), last: z === t };
  }
  const words = v => v.last ? tr('最後一天', 'Last day') : (v.big === '' ? '' : v.big + ' ') + v.unit;
  const day = s => { const [y, m, d] = s.split('-').map(Number), w = new Date(y, m - 1, d).getDay(); return tr((y === new Date().getFullYear() ? '' : y + '年') + m + '月' + d + '日 週' + '日一二三四五六'[w], new Date(y, m - 1, d).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })); };
  const sorted = () => list().map(c => ({ c, n: next(c), v: look(c) })).sort((a, b) => (b.v.when >= 0) - (a.v.when >= 0) || (a.v.when >= 0 ? a.n.date.localeCompare(b.n.date) : b.n.date.localeCompare(a.n.date)));

  const style = document.createElement('style');
  style.textContent = `
    #cdStrip { display: flex; align-items: center; gap: 6px; min-width: 0; }
    #cdStrip button { display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 190px; min-height: 30px; padding: 5px 11px; border: 1px solid var(--line); border-radius: 99px; background: var(--panel); color: var(--muted); font: inherit; font-size: 12px; line-height: 1.5; cursor: pointer; white-space: nowrap; transition: border-color .18s ease, color .18s ease; }
    #cdStrip button:hover { border-color: var(--accent-ink, var(--accent)); color: var(--fg); }
    #cdStrip .cd-n { overflow: hidden; text-overflow: ellipsis; } #cdStrip b { flex: none; color: var(--fg); font-family: var(--f-mono); font-weight: 600; font-variant-numeric: tabular-nums; }
    #cdStrip .cd-soon { border-color: transparent; background: var(--accent-soft); } #cdStrip .cd-soon b { color: var(--accent-ink, var(--accent)); }
    #cdDlg { width: min(480px, calc(100vw - 32px)); }
    #cdList { display: grid; gap: 6px; } #cdList:empty { display: none; }
    .cd-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; align-items: center; gap: 4px 6px; padding: 10px 6px 10px 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
    .cd-row.cd-on { border-color: var(--accent-ink, var(--accent)); }
    .cd-row .cd-what { display: grid; gap: 1px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; } .cd-what span { overflow-wrap: anywhere; font-weight: 600; } .cd-what:hover span { text-decoration: underline; text-underline-offset: 3px; } .cd-what small { color: var(--muted); font-size: 12px; font-weight: 400; }
    .cd-left { display: flex; align-items: baseline; gap: 5px; color: var(--muted); font-size: 12px; white-space: nowrap; } .cd-left b { color: var(--accent-ink, var(--accent)); font-family: var(--f-mono); font-size: 27px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; } .cd-left.cd-word { color: var(--accent-ink, var(--accent)); font-size: 14px; font-weight: 600; }
    .cd-row .cd-edit { min-height: 34px; margin-left: 6px; padding: 4px 10px; border: 0; border-radius: 8px; background: var(--accent-soft); color: var(--accent-ink, var(--accent)); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; } .cd-row .cd-edit:hover { filter: brightness(.96); }
    .cd-row .cd-del { width: 34px; height: 34px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--muted); font-size: 17px; cursor: pointer; } .cd-row .cd-del:hover { background: color-mix(in srgb, var(--fg) 7%, transparent); color: var(--fg); }
    #cdPast summary { padding: 6px 0; color: var(--muted); font-size: 13px; cursor: pointer; } #cdPast > div { display: grid; gap: 6px; } #cdPast .cd-left b { color: var(--muted); font-size: 18px; }
    #cdReady { display: flex; flex-wrap: wrap; gap: 6px; } #cdReady button { min-height: 34px; padding: 5px 12px; border: 1px dashed var(--line); border-radius: 99px; background: none; color: var(--fg); font: inherit; font-size: 13px; cursor: pointer; } #cdReady button:hover { border-style: solid; border-color: var(--accent-ink, var(--accent)); }
    #cdReadyBox { display: grid; gap: 6px; } #cdReadyBox p { margin: 0; color: var(--muted); font-size: 12px; }
    .cd-dates { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .cd-dates input { width: 100%; min-width: 0; }
    #cdErr { margin: 0; color: var(--danger, #b3261e); font-size: 13px; } #cdErr:empty { display: none; }
    @media (max-width: 767px) { #cdStrip { order: 9; flex: 1 0 100%; overflow-x: auto; scrollbar-width: none; } #cdStrip::-webkit-scrollbar { display: none; } #cdStrip button { flex: none; min-height: 34px; } }
    @media (pointer: coarse) { .cd-row .cd-del { width: 40px; height: 44px; } .cd-row .cd-edit { min-height: 44px; } #cdReady button, #cdStrip button { min-height: 40px; } }`;
  document.body.append(style);

  const strip = document.createElement('div'); strip.id = 'cdStrip'; strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', tr('倒數日', 'Countdowns'));
  ($('calendarSummary') || bar.lastElementChild).after(strip);
  document.body.insertAdjacentHTML('beforeend', `<dialog id="cdDlg" aria-labelledby="cdTitle"><form method="dialog" novalidate>
    <div class="dtitle" id="cdTitle">${tr('倒數日', 'Countdowns')}</div>
    <div id="cdList"></div><details id="cdPast"><summary></summary><div></div></details>
    <div id="cdReadyBox"><p>${tr('點一下就加入。寒暑假和開學各校可能差一兩天，加入後可以改。', 'Tap to add. Breaks and term dates vary a little by school; you can change them afterwards.')}</p><div id="cdReady"></div></div>
    <label>${tr('名稱', 'Name')}<input id="cdName" maxlength="20" autocomplete="off" placeholder="${tr('例如：段考、生日、畢業旅行', 'e.g. midterms, a birthday, a trip')}"></label>
    <div class="cd-dates"><label>${tr('日期', 'Date')}<input id="cdDate" type="date"></label><label>${tr('結束日（可不填）', 'Ends (optional)')}<input id="cdEnd" type="date"></label></div>
    <label class="check"><input id="cdYearly" type="checkbox">${tr('每年重複（生日、紀念日）', 'Every year (birthdays, anniversaries)')}</label>
    <p id="cdErr" role="alert"></p>
    <div class="actions"><button class="btn" type="button" id="cdCancel" hidden>${tr('取消修改', 'Cancel change')}</button><button class="btn" type="button" id="cdClose">${tr('關閉', 'Close')}</button><button class="btn primary" type="submit" id="cdSave"></button></div></form></dialog>`);
  const dlg = $('cdDlg'); let editing = null;

  function save(next) {
    // before the account has loaded there is no config here yet: writing now would replace the stored one
    if (!state.config && !state.tasksLoaded) { $('cdErr').textContent = tr('資料還在載入，等幾秒再試一次。', 'Still loading your data. Try again in a few seconds.'); return false; }
    if (!state.config) state.config = { modules: [], fixed: [], special: [] };
    state.config.countdowns = next; saveConfig(); paint(); return true;
  }
  const put = c => { const l = list(); if (!l.some(x => x.id === c.id) && l.length >= MAX) { $('cdErr').textContent = tr('最多 ' + MAX + ' 個，先刪掉幾個再加。', 'Up to ' + MAX + ' countdowns. Delete some first.'); return false; } return save(l.some(x => x.id === c.id) ? l.map(x => x.id === c.id ? c : x) : [...l, c]); };
  function drop(c) {
    if (editing === c.id) edit(null);
    if (save(list().filter(x => x.id !== c.id))) toast(tr(`已刪除倒數日「${c.name}」`, `Deleted “${c.name}”`), () => { if (!list().some(x => x.id === c.id)) save([...list(), c]); });
  }
  function edit(c) {
    editing = c ? c.id : null; $('cdErr').textContent = ''; $('cdName').value = c ? c.name : ''; $('cdDate').value = c ? c.date : ''; $('cdEnd').value = c && c.end || ''; $('cdEnd').min = $('cdDate').value; $('cdYearly').checked = !!(c && c.yearly);
    $('cdSave').textContent = c ? tr('儲存修改', 'Save change') : tr('加入', 'Add'); $('cdCancel').hidden = !c; paintDlg();
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function row({ c, n, v }) {
    const r = el('div', 'cd-row' + (editing === c.id ? ' cd-on' : '')), what = el('button', 'cd-what'), left = el('div', 'cd-left' + (v.big === '' || v.last ? ' cd-word' : '')), del = el('button', 'cd-del', '×'), pen = el('button', 'cd-edit', tr('編輯', 'Edit'));
    what.type = del.type = pen.type = 'button'; what.append(el('span', '', c.name), el('small', '', (c.yearly ? tr('每年 · ', 'Yearly · ') : '') + day(n.date) + (n.end && n.end > n.date ? ' – ' + day(n.end) : ''))); what.title = tr('編輯', 'Edit'); pen.setAttribute('aria-label', tr('編輯 ', 'Edit ') + c.name); what.onclick = pen.onclick = () => { edit(c); $('cdName').focus(); $('cdName').scrollIntoView({ block: 'center' }); };
    if (v.big === '' || v.last) left.textContent = words(v); else left.append(el('b', '', v.big), v.unit);
    del.setAttribute('aria-label', tr('刪除 ', 'Delete ') + c.name); del.onclick = () => drop(c);
    r.append(what, left, pen, del); return r;
  }
  function paintDlg() {
    if (!dlg.open) return;
    const all = sorted(), past = all.filter(x => x.v.when < 0), have = new Set(list().map(c => c.date + c.name)), t = today();
    $('cdList').replaceChildren(...all.filter(x => x.v.when >= 0).map(row));
    $('cdPast').hidden = !past.length; $('cdPast').querySelector('summary').textContent = tr(`已經過去的（${past.length}）`, `Past (${past.length})`); $('cdPast').querySelector('div').replaceChildren(...past.map(row));
    const ready = READY.filter(([n, a, z]) => num(z || a) >= t && !have.has(a + n)).sort((a, b) => a[1].localeCompare(b[1]));
    $('cdReadyBox').hidden = !ready.length || !!editing;
    $('cdReady').replaceChildren(...ready.map(([name, date, end]) => { const b = el('button', '', '＋ ' + name + ' ' + Number(date.slice(5, 7)) + '/' + Number(date.slice(8))); b.type = 'button'; b.onclick = () => { $('cdErr').textContent = ''; put({ id: uid(), name, date, ...(end ? { end } : {}) }); }; return b; }));
  }
  let shown = '';
  function paint() {
    const near = sorted().filter(x => x.v.when >= 0).slice(0, innerWidth < 1400 && innerWidth > 767 ? 2 : 3), key = JSON.stringify([near, today()]);
    if (key !== shown || !strip.childElementCount) {
      shown = key;
      const open = el('button', '', near.length ? '＋' : '＋ ' + tr('倒數日', 'Countdown')); open.setAttribute('aria-label', tr('管理倒數日', 'Manage countdowns'));
      strip.replaceChildren(...near.map(({ c, n, v }) => { const b = el('button', v.left <= 7 ? 'cd-soon' : ''); b.append(el('span', 'cd-n', c.name), el('b', '', words(v))); b.title = c.name + ' ' + day(n.date); return b; }), open);
      strip.querySelectorAll('button').forEach(b => { b.type = 'button'; });
    }
    paintDlg();
  }
  const show = () => { if (!dlg.open) dlg.showModal(); edit(null); };
  strip.addEventListener('click', e => { if (e.target.closest('button')) show(); });
  $('cdClose').onclick = () => dlg.close(); $('cdCancel').onclick = () => edit(null);
  $('cdDate').addEventListener('change', () => { $('cdEnd').min = $('cdDate').value; });
  dlg.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('cdName').value.trim(), date = $('cdDate').value, end = $('cdEnd').value, bad = (msg, f) => { $('cdErr').textContent = msg; $(f).focus(); };
    if (!name) return bad(tr('先寫名稱。', 'Enter a name.'), 'cdName'); if (!DATE.test(date)) return bad(tr('先選日期。', 'Choose a date.'), 'cdDate'); if (end && end < date) return bad(tr('結束日要在日期之後。', 'The end must come after the date.'), 'cdEnd');
    if (put({ id: editing || uid(), name, date, ...(end > date ? { end } : {}), ...($('cdYearly').checked ? { yearly: true } : {}) })) edit(null);
  });

  // menu entries: the side menu on computers (under 目標), the 更多 page on phones
  const ICON = '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/></svg>';
  const entry = cls => { const b = el('button', cls); b.type = 'button'; b.innerHTML = '<span class="pace-icon" aria-hidden="true">' + ICON + '</span><span>' + tr('倒數日', 'Countdowns') + '</span>'; b.onclick = show; return b; };
  const goals = document.querySelector('.workspace-nav [data-pace-dnav="goals"]'); if (goals) goals.after(entry(goals.className));
  const more = document.querySelector('.pace-more-grid'); if (more) { const b = entry('pace-more-card'); b.append(el('small', '', tr('學測、寒暑假，還有幾天', 'Days until exams and holidays'))); more.prepend(b); }

  if ($('grid')) new MutationObserver(paint).observe($('grid'), { childList: true });   // the page redraws the timetable whenever its data arrives
  setInterval(() => { if (!document.hidden) paint(); }, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); }); addEventListener('resize', paint);
  window.paceCountdown = { show, list, look }; paint();
})();
