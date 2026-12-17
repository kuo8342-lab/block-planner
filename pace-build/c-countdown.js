/* 步調 Pace: countdown days (倒數日). The nearest ones sit beside the timetable's title as small labels, 「學測 38 天」; a tap opens
   their own page: a dial where one turn is a year and a comet runs to the day you pick, beside a list whose highlight flows from row to
   row (after React Bits' CometDial, FlowingMenu and Counter; credit and license: see c-bits.js). Adding and changing use a small window. Exams and holidays everybody asks for are one tap away.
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
  // C: until the account's copy arrives the list here may be the starter one, so offer nothing to add (a save now would replace the real list)
  const waiting = () => !!(window.paceSync && window.paceSync.ready && !window.paceSync.ready());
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
    #cdPage { display: grid; gap: 18px; min-width: 0; } #cdPage > header { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; } #cdPage > header p { flex: 1 1 150px; margin: 0; color: var(--muted); font-size: 14px; line-height: 1.6; }
    .cd-stage { display: grid; grid-template-columns: minmax(0, 1fr); gap: 26px 40px; align-items: start; min-width: 0; } @media (min-width: 1060px) { .cd-stage { grid-template-columns: minmax(360px, 480px) minmax(0, 1fr); } .cd-dial { position: sticky; top: 16px; } }
    .cd-dial { display: grid; justify-items: center; gap: 8px; min-width: 0; } .cd-dial > div { position: relative; width: min(100%, 480px); aspect-ratio: 1; } .cd-dial svg { display: block; width: 100%; height: 100%; overflow: visible; border-radius: 50%; outline: none; touch-action: pan-y; cursor: grab; } .cd-dial svg:active { cursor: grabbing; } .cd-dial svg:focus-visible { outline: 2px solid var(--accent-ink, var(--accent)); outline-offset: 2px; }
    .cd-dial path, .cd-dial line { fill: none; stroke-linecap: round; } .cd-dial .d-track { stroke: color-mix(in srgb, var(--fg) 13%, var(--panel)); stroke-width: 4; } .cd-dial .d-span { stroke: color-mix(in srgb, var(--q) 30%, transparent); stroke-width: 11; } .cd-dial .d-lit { stroke: var(--q); stroke-width: 4.5; stroke-linecap: butt; } .cd-dial .d-tail { stroke: var(--q); } .cd-dial .d-tick { stroke: color-mix(in srgb, var(--fg) 26%, var(--panel)); stroke-width: 1.5; } .cd-dial text { fill: var(--muted); font-size: 11.5px; text-anchor: middle; dominant-baseline: middle; }
    .cd-dial .d-dot { fill: var(--q); stroke: var(--bg); stroke-width: 2.5; transition: r .2s ease; } .cd-dial .d-now { fill: var(--fg); } .cd-dial .d-head { fill: var(--q); stroke: var(--bg); stroke-width: 3.5; } .cd-dial svg, .cd-core b { transition: color .3s ease; }
    .cd-core { position: absolute; inset: 21%; display: grid; align-content: center; justify-items: center; gap: 4px; text-align: center; pointer-events: none; } .cd-core strong { max-width: 100%; font-size: clamp(15px, 2.2vw, 20px); line-height: 1.35; overflow-wrap: anywhere; } .cd-core b { display: flex; align-items: baseline; gap: 6px; color: var(--q); font-family: var(--f-mono); font-size: clamp(58px, 9vw, 92px); font-weight: 500; line-height: 1; letter-spacing: -.04em; font-variant-numeric: tabular-nums; } .cd-core b.cd-say { font-size: clamp(24px, 4vw, 36px); letter-spacing: 0; line-height: 1.3; } .cd-core b i { font-family: var(--f-body); font-size: 16px; font-style: normal; letter-spacing: 0; } .cd-core small { color: var(--muted); font-size: 13px; line-height: 1.5; } .cd-tip { margin: 0; color: var(--muted); font-size: 12.5px; text-align: center; } .cd-key { margin: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 18px; color: var(--muted); font-size: 12.5px; } .cd-key span { display: inline-flex; align-items: center; gap: 7px; } .cd-key span::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: var(--q); }
    .cd-flow { position: relative; display: grid; min-width: 0; } .cd-band { position: absolute; left: 0; right: 0; top: 0; z-index: 0; border-radius: 14px; background: linear-gradient(90deg, color-mix(in srgb, var(--q) 17%, var(--panel)), color-mix(in srgb, var(--q) 7%, var(--panel))); box-shadow: inset 4px 0 0 var(--q); pointer-events: none; transition: background-color .25s ease; }
    .cd-line { position: relative; z-index: 1; display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 4px 14px; min-height: 74px; padding: 10px 10px 10px 20px; border-bottom: 1px solid var(--line); transition: color .2s ease, border-color .2s ease; } .cd-line .cd-pick { display: grid; gap: 1px; min-width: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: translate .3s cubic-bezier(.2, .9, .2, 1); } .cd-line .cd-pick::before { content: ''; position: absolute; inset: 0; } .cd-pick span { font-size: clamp(17px, 2.1vw, 22px); font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; } .cd-pick small { color: var(--muted); font-size: 12.5px; transition: color .2s ease; }
    .cd-line .cd-left { color: inherit; font-size: 13px; } .cd-line .cd-left b { color: var(--q); font-size: clamp(26px, 3.4vw, 36px); } .cd-line .cd-left.cd-word { color: var(--q); font-size: 15px; } .cd-line .cd-acts { position: relative; z-index: 2; display: flex; gap: 2px; } .cd-acts button { min-width: 38px; min-height: 38px; padding: 5px 10px; border: 0; border-radius: 10px; background: none; color: inherit; font: inherit; font-size: 13px; font-weight: 600; opacity: .72; cursor: pointer; } .cd-acts button:last-child { font-size: 18px; font-weight: 400; } .cd-acts button:hover { opacity: 1; background: color-mix(in srgb, currentColor 14%, transparent); }
    .cd-line.on { border-color: transparent; } .cd-line.on .cd-pick { translate: 6px 0; } .cd-line.on .cd-pick small { color: color-mix(in srgb, var(--fg) 72%, var(--panel)); } .cd-line :focus-visible { outline: 2px solid currentColor; outline-offset: 3px; border-radius: 6px; }
    .cd-blank { display: grid; } .cd-blank button { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; min-height: 74px; padding: 14px 20px; border: 0; border-bottom: 1px solid var(--line); background: none; color: var(--fg); font: inherit; font-size: clamp(17px, 2.1vw, 22px); font-weight: 600; text-align: left; cursor: pointer; transition: background-color .2s ease, padding .3s cubic-bezier(.2, .9, .2, 1); } .cd-blank button:hover { padding-left: 28px; background: color-mix(in srgb, var(--q) 10%, transparent); } .cd-blank b { color: var(--q); font-weight: 500; }
    #cdOld summary { padding: 8px 2px; color: var(--muted); font-size: 14px; cursor: pointer; } #cdOld .cd-line { min-height: 56px; } #cdOld .cd-left b { font-size: 20px; } #cdDlg.cd-form :is(#cdList, #cdPast) { display: none; } @media (max-width: 560px) { .cd-line { padding-left: 14px; gap: 4px 8px; } .cd-dial text { font-size: 14px; } } @media (pointer: coarse) { .cd-acts button { min-width: 44px; min-height: 44px; } } body.nofx .cd-line *, body.nofx .cd-dial * { transition: none !important; }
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
  const dlg = $('cdDlg'), page = $('paceCountdownPanel'); let editing = null; if (page) dlg.classList.add('cd-form');   // with its own page, the window is only for adding and changing

  function save(next) {
    // before the account has loaded there is no config here yet: writing now would replace the stored one
    if (!state.config && !state.tasksLoaded) { $('cdErr').textContent = tr('資料還在載入，等幾秒再試一次。', 'Still loading your data. Try again in a few seconds.'); return false; }
    if (!state.config) state.config = { modules: [], fixed: [], special: [] };
    state.config.countdowns = next; saveConfig(); paint(); return true;
  }
  const put = c => { if (waiting()) { $('cdErr').textContent = tr('還在載入你的倒數日，等一下再加。', 'Still loading your countdowns. Try again in a moment.'); return false; } const l = list(); if (!l.some(x => x.id === c.id) && l.length >= MAX) { $('cdErr').textContent = tr('最多 ' + MAX + ' 個，先刪掉幾個再加。', 'Up to ' + MAX + ' countdowns. Delete some first.'); return false; } return save(l.some(x => x.id === c.id) ? l.map(x => x.id === c.id ? c : x) : [...l, c]); };
  function drop(c) {
    if (editing === c.id) edit(null);
    if (save(list().filter(x => x.id !== c.id))) toast(tr(`已刪除倒數日「${c.name}」`, `Deleted “${c.name}”`), () => { if (!list().some(x => x.id === c.id)) save([...list(), c]); });
  }
  function edit(c) {
    editing = c ? c.id : null; $('cdErr').textContent = ''; $('cdName').value = c ? c.name : ''; $('cdDate').value = c ? c.date : ''; $('cdEnd').value = c && c.end || ''; $('cdEnd').min = $('cdDate').value; $('cdYearly').checked = !!(c && c.yearly);
    $('cdSave').textContent = c ? tr('儲存修改', 'Save change') : tr('加入', 'Add'); $('cdCancel').hidden = !c || !!page; if (page) { $('cdTitle').textContent = c ? tr('編輯倒數日', 'Change countdown') : tr('新增倒數日', 'New countdown'); $('cdClose').textContent = tr('取消', 'Cancel'); } paintDlg();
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
    $('cdReadyBox').hidden = !ready.length || !!editing || waiting();
    $('cdReady').replaceChildren(...ready.map(([name, date, end]) => { const b = el('button', '', '＋ ' + name + ' ' + Number(date.slice(5, 7)) + '/' + Number(date.slice(8))); b.type = 'button'; b.onclick = () => { $('cdErr').textContent = ''; put({ id: uid(), name, date, ...(end ? { end } : {}) }); }; return b; }));
  }
  /* ---------- the page ---------- */
  const openForm = c => { if (!dlg.open) dlg.showModal(); edit(c || null); if (!c) $('cdName').focus(); };
  /* three tones per theme, picked by hand from what that theme already shows: near (a month) catches the eye, middle (half a year) is the theme
     itself, far is quiet. Checked against every theme's ground for contrast. */
  const TONES = { default: ['#a94525', '#28694e', '#44648f'], night: ['#f1dd8d', '#a3b6ff', '#8e9dce'], sakura: ['#b82552', '#93506a', '#5b6a47'], ocean: ['#a33f22', '#085d92', '#09646f'], matcha: ['#9c5a18', '#4b7532', '#6d6d45'], neon: ['#ff6ea3', '#00e5ff', '#7dff6a'],
    sunset: ['#af3816', '#984b80', '#6b5c9a'], forest: ['#e8d96a', '#84d48f', '#96bba7'], lavender: ['#a93f76', '#6a44b0', '#58724a'], aurora: ['#d3b6ff', '#4fe0a8', '#86bccb'], snow: ['#1f5d9e', '#386880', '#55657b'], coffee: ['#a3441c', '#7a5236', '#7b6750'],
    desert: ['#ab4818', '#8a5d17', '#37735c'], candy: ['#b32a6b', '#25689a', '#7549a9'], galaxy: ['#f3b4fd', '#bda4ff', '#84d4fb'], autumn: ['#a83614', '#8c5b0c', '#755344'], rain: ['#f2d06b', '#85b7e8', '#9aadc1'], ink: ['#b03a31', '#3a3a38', '#6b675e'] };
  const tones = el('style'); tones.textContent = Object.entries(TONES).map(([k, t]) => (k === 'default' ? '#cdPage' : 'body[data-skin="' + k + '"] #cdPage') + ` { --t1: ${t[0]}; --t2: ${t[1]}; --t3: ${t[2]}; }`).join('\n') + '\n.cd-q1 { --q: var(--t1); } .cd-q2 { --q: var(--t2); } .cd-q3 { --q: var(--t3); }'; document.body.append(tones);
  const tone = v => v.when === 0 || v.left <= 30 ? 1 : v.left <= 183 ? 2 : 3;
  const still = () => document.body.classList.contains('nofx') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const number = v => { const d = el('div', 'cd-left' + (v.big === '' || v.last ? ' cd-word' : '')); if (v.big === '' || v.last) d.textContent = words(v); else d.append(el('b', '', v.big), v.unit); return d; };
  const dates = (c, n) => (c.yearly ? tr('每年 · ', 'Yearly · ') : '') + day(n.date) + (n.end && n.end > n.date ? ' – ' + day(n.end) : '');
  let drawn = '', root = null, sel = null;
  if (page) { root = el('div'); root.id = 'cdPage'; page.append(root); }

  /* the dial: today at the top, one turn is a year, going a little inwards so the second year runs inside the first */
  const NS = 'http://www.w3.org/2000/svg', LAP = 17, MAXD = 365 * 3 - 20, S = (tag, cls, at = {}) => { const e = document.createElementNS(NS, tag); if (cls) e.setAttribute('class', cls); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const spot = (d, out = 0) => { const a = (d / 365 * 360 - 90) * Math.PI / 180, r = 158 - LAP * d / 365 + out; return [200 + Math.cos(a) * r, 200 + Math.sin(a) * r]; };
  const curve = (a, b) => { if (b - a < .05) return ''; let p = ''; const n = Math.max(2, Math.ceil((b - a) / 3)); for (let i = 0; i <= n; i++) { const [x, y] = spot(a + (b - a) * i / n); p += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2); } return p; };
  function makeDial(ahead, choose) {
    const t = today(), box = el('div', 'cd-dial'), wrap = el('div'), svg = S('svg', '', { viewBox: '0 0 400 400', tabindex: '0', role: 'slider', 'aria-label': tr('選一個日子', 'Choose a day'), 'aria-valuemin': 0 }), core = el('div', 'cd-core'), title = el('strong'), fig = el('b'), sub = el('small'), far = v => Math.min(MAXD, Math.max(0, v.when === 0 ? 0 : v.left));
    const items = ahead.map(x => ({ ...x, d: far(x.v) })), most = Math.max(365, ...items.map(x => x.d)); svg.setAttribute('aria-valuemax', Math.round(most)); svg.append(S('path', 'd-track', { d: curve(0, most) }));
    const now = new Date(); for (let i = 1; i <= 12; i++) { const m = new Date(now.getFullYear(), now.getMonth() + i, 1), d = num(ymd(m)) - t; if (d > 360) break; const [x1, y1] = spot(d, 9), [x2, y2] = spot(d, 15), [tx, ty] = spot(d, 29); svg.append(S('line', 'd-tick', { x1, y1, x2, y2 })); if (d > 8 && d < 357) { const l = S('text', '', { x: tx, y: ty }); l.textContent = tr(m.getMonth() + 1 + '月', m.toLocaleDateString('en', { month: 'short' })); svg.append(l); } }
    const [nx, ny] = spot(0, 29), nl = S('text', '', { x: nx, y: ny }); nl.textContent = tr('今天', 'Today'); svg.append(nl);
    for (const x of items) { if (x.n.end && x.n.end > x.n.date) { const z = Math.min(MAXD, num(x.n.end) - t); if (z > x.d) svg.append(S('path', 'd-span cd-q' + tone(x.v), { d: curve(x.d, z) })); } }
    const lit = Array.from({ length: 28 }, (_, i) => S('path', 'd-lit', { style: `stroke: color-mix(in srgb, var(--q) ${Math.round(22 + 78 * Math.pow((i + 1) / 28, 1.3))}%, var(--bg))` })), tail = Array.from({ length: 12 }, () => S('path', 'd-tail', { opacity: 0 })), dots = items.map(x => { const [cx, cy] = spot(x.d); return S('circle', 'd-dot cd-q' + tone(x.v), { cx, cy, r: 6 }); }), [cx0, cy0] = spot(0), head = S('circle', 'd-head', { r: 10 }); svg.append(...lit, ...tail, S('circle', 'd-now', { cx: cx0, cy: cy0, r: 4 }), ...dots, head);
    core.append(title, fig, sub); wrap.append(svg, core); const key = el('p', 'cd-key'); [tr('一個月內', 'Within a month'), tr('半年內', 'Within half a year'), tr('更久以後', 'Later')].forEach((w, i) => { if (items.some(x => tone(x.v) === i + 1)) key.append(el('span', 'cd-q' + (i + 1), w)); }); box.append(wrap, key, el('p', 'cd-tip', tr('一圈是一年。轉動圓環，或點清單裡的日子。', 'One turn is a year. Drag around the ring, or pick a day from the list.')));
    let x = 0, v = 0, to = 0, cur = null, raf = 0, last = 0, said = '';
    const read = () => { const g = cur.v, arrived = Math.abs(x - to) < .5, plain = g.big !== '' && !g.last && g.when > 0, text = plain ? String(arrived ? g.big : Math.max(0, Math.round(x))) : arrived ? words(g) : String(Math.max(0, Math.round(x))); if (text === said) return; said = text; fig.className = plain || !arrived ? '' : 'cd-say'; fig.replaceChildren(text, ...(plain ? [el('i', '', g.unit)] : [])); };
    const paintDial = speed => { lit.forEach((e, i) => e.setAttribute('d', curve(x * i / 28, Math.min(x, x * (i + 1) / 28 + .35)))); const [hx, hy] = spot(x); head.setAttribute('cx', hx); head.setAttribute('cy', hy); const p = Math.min(1, Math.abs(speed) / 900), seg = 115 * p / 12, dir = Math.sign(speed) || 1; tail.forEach((e, j) => { const w = 1 - j / 12, a = dir > 0 ? x - (j + 1) * seg : x + j * seg, b = dir > 0 ? x - j * seg : x + (j + 1) * seg; if (p < .03) { e.setAttribute('opacity', 0); return; } e.setAttribute('d', curve(Math.max(0, a), Math.max(0, b))); e.setAttribute('stroke-width', (4 + 13 * w * p).toFixed(1)); e.setAttribute('opacity', (w * p * .85).toFixed(2)); }); read(); };
    const run = ts => { const dt = Math.min(.032, (ts - last) / 1000 || .016); last = ts; const k = 46, c = 2 * Math.sqrt(k) * .82; for (let i = 0; i < 2; i++) { v += (-(x - to) * k - v * c) * dt / 2; x += v * dt / 2; } if (Math.abs(x - to) < .15 && Math.abs(v) < 2) { x = to; v = 0; raf = 0; paintDial(0); return; } paintDial(v); raf = svg.isConnected ? requestAnimationFrame(run) : 0; };
    const pick = (id, calm) => { const i = Math.max(0, items.findIndex(q => q.c.id === id)), it = items[i]; cur = it; to = it.d; title.textContent = it.c.name; sub.textContent = dates(it.c, it.n); dots.forEach((e, j) => { e.classList.toggle('on', j === i); e.setAttribute('r', j === i ? 8 : 6); }); box.className = 'cd-dial cd-q' + tone(it.v); svg.setAttribute('aria-valuenow', Math.round(it.d)); svg.setAttribute('aria-valuetext', it.c.name + ' ' + words(it.v)); said = ''; if (calm || still() || document.hidden) { cancelAnimationFrame(raf); raf = 0; x = to; v = 0; paintDial(0); } else { read(); if (!raf) { last = performance.now(); raf = requestAnimationFrame(run); } } };
    let grip = null; const nearest = e => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * 400, py = (e.clientY - r.top) / r.height * 400; if (!grip && Math.hypot(px - 200, py - 200) < 96) return null; const a = Math.atan2(py - 200, px - 200); let best = null, bd = 1e9; for (const q of items) { const [qx, qy] = spot(q.d), da = Math.abs(Math.atan2(Math.sin(Math.atan2(qy - 200, qx - 200) - a), Math.cos(Math.atan2(qy - 200, qx - 200) - a))), dd = da * 160 + Math.abs(Math.hypot(qx - 200, qy - 200) - Math.hypot(px - 200, py - 200)) * .6; if (dd < bd) { bd = dd; best = q; } } return best; };
    svg.addEventListener('pointerdown', e => { if (e.button) return; const q = nearest(e); if (!q) return; grip = e.pointerId; try { svg.setPointerCapture(e.pointerId); } catch (er) {} choose(q.c.id); }); svg.addEventListener('pointermove', e => { if (grip !== e.pointerId) return; const q = nearest(e); if (q && q.c.id !== sel) choose(q.c.id); }); for (const n of ['pointerup', 'pointercancel']) svg.addEventListener(n, () => { grip = null; });
    svg.addEventListener('keydown', e => { const i = items.findIndex(q => q.c.id === sel), k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : k ? Math.max(0, Math.min(items.length - 1, i + k)) : -1; if (j < 0) return; e.preventDefault(); choose(items[j].c.id); });
    return { box, pick, enter: () => { if (!still()) { x = 0; v = 0; } pick(sel); } };   // on opening the page the comet runs out from today
  }

  /* the list: one highlight that flows to the row you point at, its front edge running ahead of its back edge */
  const acts = c => { const d = el('div', 'cd-acts'), a = el('button', 'cd-edit', tr('編輯', 'Edit')), z = el('button', 'cd-del', '×'); a.type = z.type = 'button'; a.setAttribute('aria-label', tr('編輯 ', 'Edit ') + c.name); z.setAttribute('aria-label', tr('刪除 ', 'Delete ') + c.name); a.onclick = () => openForm(c); z.onclick = () => drop(c); d.append(a, z); return d; };
  const lineOf = ({ c, n, v }, choose) => { const d = el('div', 'cd-line cd-q' + (v.when < 0 ? 3 : tone(v))), b = el('button', 'cd-pick'); b.type = 'button'; b.append(el('span', '', c.name), el('small', '', dates(c, n))); b.onclick = () => choose ? choose(c.id) : openForm(c); d.dataset.id = c.id; d.append(b, number(v), acts(c)); return d; };
  function makeFlow(ahead, choose) {
    const box = el('div', 'cd-flow'), band = el('div', 'cd-band'), rows = ahead.map(x => lineOf(x, choose)); box.append(band, ...rows); let a = 0, b = 0, va = 0, vb = 0, ta = 0, tb = 0, raf = 0, last = 0, set = false, wait = 0;   // the dial follows a moment later, so passing over rows does not make it jump about
    const draw = () => { band.style.transform = `translateY(${a.toFixed(1)}px)`; band.style.height = Math.max(8, b - a).toFixed(1) + 'px'; }, run = ts => { const dt = Math.min(.032, (ts - last) / 1000 || .016); last = ts; const down = tb > b, ka = down ? 190 : 420, kb = down ? 420 : 190; va += (-(a - ta) * ka - va * 2 * Math.sqrt(ka) * .86) * dt; vb += (-(b - tb) * kb - vb * 2 * Math.sqrt(kb) * .86) * dt; a += va * dt; b += vb * dt; if (Math.abs(a - ta) + Math.abs(b - tb) + Math.abs(va) / 60 + Math.abs(vb) / 60 < .3) { a = ta; b = tb; va = vb = 0; raf = 0; draw(); return; } draw(); raf = box.isConnected ? requestAnimationFrame(run) : 0; };
    const go = id => { const r = rows.find(x => x.dataset.id === id) || rows[0]; rows.forEach(x => x.classList.toggle('on', x === r)); band.className = 'cd-band ' + [...r.classList].find(k => k.startsWith('cd-q')); ta = r.offsetTop; tb = ta + r.offsetHeight; if (!set || still() || document.hidden) { set = r.offsetHeight > 0; cancelAnimationFrame(raf); raf = 0; a = ta; b = tb; va = vb = 0; draw(); } else if (!raf) { last = performance.now(); raf = requestAnimationFrame(run); } };
    rows.forEach(r => { r.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse') return; go(r.dataset.id); clearTimeout(wait); wait = setTimeout(() => { if (r.isConnected && r.dataset.id !== sel) choose(r.dataset.id); }, 110); }); r.addEventListener('focusin', () => go(r.dataset.id)); }); box.addEventListener('pointerleave', () => { clearTimeout(wait); go(sel); }); box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) go(sel); }); if (window.ResizeObserver) new ResizeObserver(() => { if (box.isConnected && !box.matches(':hover')) { set = false; go(sel); } }).observe(box);
    return { box, go };
  }
  function paintPage() {
    if (!root) return; const all = sorted(), wait = waiting(), key = JSON.stringify([all, today(), wait]); if (key === drawn) return; const firstTime = !drawn; drawn = key;
    const ahead = all.filter(x => x.v.when >= 0), past = all.filter(x => x.v.when < 0), head = el('header'), add = el('button', 'btn primary', tr('＋ 新增倒數日', '＋ New countdown')); add.type = 'button'; add.id = 'cdAdd'; add.onclick = () => openForm(null);
    add.disabled = wait && !ahead.length; head.append(el('p', '', wait && !ahead.length ? tr('正在載入你的倒數日…', 'Loading your countdowns…') : ahead.length ? tr(`接下來有 ${ahead.length} 個日子。`, `${ahead.length} days to look forward to.`) : tr('加入學測、寒暑假、段考或生日，看看還有幾天。', 'Add exams, holidays or birthdays and see how many days are left.')), add); root.replaceChildren(head);
    if (ahead.length) {
      if (!ahead.some(x => x.c.id === sel)) sel = ahead[0].c.id; const stage = el('div', 'cd-stage'), choose = id => { sel = id; dial.pick(id); flow.go(id); }, dial = makeDial(ahead, choose), flow = makeFlow(ahead, choose); stage.append(dial.box, flow.box); root.append(stage);
      if (page.hidden) { dial.pick(sel, true); const ob = new MutationObserver(() => { if (page.hidden) return; ob.disconnect(); if (!stage.isConnected) return; dial.enter(); flow.go(sel); }); ob.observe(page, { attributes: true, attributeFilter: ['hidden'] }); } else { dial.pick(sel, !firstTime); flow.go(sel); }
    }
    else if (!wait) { const b = el('div', 'cd-blank'), t = today(); for (const [name, date, end] of READY.filter(([, a, z]) => num(z || a) >= t).sort((a, z) => a[1].localeCompare(z[1]))) { const x = el('button'); x.type = 'button'; x.append(el('span', '', '＋ ' + name), el('b', '', num(date) > t ? num(date) - t + tr(' 天', ' days') : '')); x.onclick = () => { if (!put({ id: uid(), name, date, ...(end ? { end } : {}) })) toast($('cdErr').textContent); }; x.className = 'cd-q' + (num(date) - t <= 30 ? 1 : num(date) - t <= 183 ? 2 : 3); b.append(x); } root.append(b); }
    if (past.length) { const d = el('details'), g = el('div', 'cd-flow'); d.id = 'cdOld'; d.append(el('summary', '', tr(`已經過去的（${past.length}）`, `Past (${past.length})`)), g); g.append(...past.map(x => lineOf(x))); root.append(d); }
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
    paintDlg(); paintPage();
  }
  const show = () => { if (page && window.paceUI) { window.paceUI.showView('countdown'); return; } showDlg(); }, showDlg = () => { if (!dlg.open) dlg.showModal(); edit(null); };
  strip.addEventListener('click', e => { const b = e.target.closest('button'); if (b) page && b === strip.lastElementChild ? openForm(null) : show(); });
  $('cdClose').onclick = () => dlg.close(); $('cdCancel').onclick = () => edit(null);
  $('cdDate').addEventListener('change', () => { $('cdEnd').min = $('cdDate').value; });
  dlg.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('cdName').value.trim(), date = $('cdDate').value, end = $('cdEnd').value, bad = (msg, f) => { $('cdErr').textContent = msg; $(f).focus(); };
    if (!name) return bad(tr('先寫名稱。', 'Enter a name.'), 'cdName'); if (!DATE.test(date)) return bad(tr('先選日期。', 'Choose a date.'), 'cdDate'); if (end && end < date) return bad(tr('結束日要在日期之後。', 'The end must come after the date.'), 'cdEnd');
    if (put({ id: editing || uid(), name, date, ...(end > date ? { end } : {}), ...($('cdYearly').checked ? { yearly: true } : {}) })) { if (page) { const was = editing; dlg.close(); edit(null); toast(was ? tr(`已儲存「${name}」`, `Saved “${name}”`) : tr(`已加入「${name}」`, `Added “${name}”`)); } else edit(null); }
  });

  // menu entries: the side menu on computers (under 目標), the 更多 page on phones
  const ICON = '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/></svg>';
  const entry = cls => { const b = el('button', cls); b.type = 'button'; b.innerHTML = '<span class="pace-icon" aria-hidden="true">' + ICON + '</span><span>' + tr('倒數日', 'Countdowns') + '</span>'; b.onclick = show; if (page) b.dataset.paceDnav = 'countdown'; return b; };
  const goals = document.querySelector('.workspace-nav [data-pace-dnav="goals"]'); if (goals) goals.after(entry(goals.className));
  const more = document.querySelector('.pace-more-grid'); if (more) { const b = entry('pace-more-card'); b.append(el('small', '', tr('學測、寒暑假，還有幾天', 'Days until exams and holidays'))); more.prepend(b); }

  if ($('grid')) new MutationObserver(paint).observe($('grid'), { childList: true });   // the page redraws the timetable whenever its data arrives
  setInterval(() => { if (!document.hidden) paint(); }, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); }); addEventListener('resize', paint);
  addEventListener('pace-synced', paint);
  window.paceCountdown = { show, list, look }; paint();
})();
