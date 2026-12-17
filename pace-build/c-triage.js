/* 步調 Pace: 輕重緩急, and adding something so that what it affects comes up by itself.
   One card is used everywhere something is added (quick add, an empty spot in the timetable, 「整理待辦」 for a whole list). You set how soon,
   how bad it would be, how long and what it drags along (travel, things to bring, someone to ask, something that must come first), and the
   panel under it answers at once: the free time left before the date, what it would push out, how that day looks, what you usually need.
   What it leans on: write everything down and clarify it (GTD); ask due date and consequence apart, because people drift to whatever feels
   urgent (Zhu, Yang & Hsee 2018); large work in pieces with a first step, and a fixed time for it (implementation intentions). When the
   hours do not exist it says so instead of squeezing them in.
   The task list is the four-quadrant chart (Eisenhower matrix): important or not, urgent or not, every open task in it, the most urgent at
   the top of each part. Whatever is due within a few days counts as urgent by itself: there is no agreed number
   (Purdue's handout for students says today or tomorrow, most guides give none), so it is the user's to set, config.urgentDays, 3 to begin with. Kept on the task: imp 2/1/0, urg, dueTime "HH:MM", first, bring, travel (minutes one way),
   after (a task id). Pieces of one task: the last carries taskId, the others partOf, so ticking one piece does not finish the task.
   Also puts the side menu in the order it is used: 今天 / 規劃 / 回顧 / 其他. Used by C and A. */
(() => {
  'use strict';
  const card = document.getElementById('tasks')?.closest('.card');
  if (!card || typeof renderTasks !== 'function' || typeof parseQuick !== 'function' || typeof SUGGEST_WINDOWS === 'undefined') return;
  const $ = id => document.getElementById(id), tr = (zh, en) => window.paceLang && window.paceLang() === 'en' ? en : zh, HOUR = 36e5, DAY = 864e5;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const start0 = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const at = t => !t.due ? null : new Date(t.due + 'T' + (t.dueTime || '23:59') + ':00');
  const days = t => t.due ? Math.round((start0(at(t)) - start0()) / DAY) : null;
  // the four parts of the chart, in the order they deserve attention
  const QUADS = [[1, tr('又急又重要', 'Urgent and important'), tr('馬上做', 'Do it now'), 2, true], [2, tr('重要，不急', 'Important, not urgent'), tr('先排好時間', 'Give it a time'), 2, false], [3, tr('急，但不重要', 'Urgent, not important'), tr('快速做完，或請人幫忙', 'Be quick, or ask for help'), 0, true], [4, tr('不急也不重要', 'Neither'), tr('有空再做，或不做', 'Later, or not at all'), 0, false]];
  const near = () => { const n = Number(state.config?.urgentDays); return n >= 1 && n <= 7 ? n : 3; }, soon = t => t.due ? days(t) <= near() : false, quad = t => (soon(t) || t.urg ? 1 : 2) + (imp(t) >= 1 ? 0 : 2);
  const lane = quad, LANES = QUADS;
  const imp = t => t.imp ?? 1;
  const when = t => t.due ? +at(t) : Infinity, order = (a, b) => quad(a) - quad(b) || (when(a) - when(b) || 0) || imp(b) - imp(a) || (a.createdAt || '').localeCompare(b.createdAt || '');
  function left(t) {
    const ms = at(t) - Date.now(), d = days(t);
    if (ms < 0) return d === 0 ? tr('時間到了', 'Time is up') : tr('過期 ' + -d + ' 天', -d + ' d overdue');
    if (t.dueTime && ms < 48 * HOUR) return ms < HOUR ? tr('剩 ' + Math.ceil(ms / 6e4) + ' 分鐘', Math.ceil(ms / 6e4) + ' min left') : tr('剩 ' + Math.floor(ms / HOUR) + ' 小時', Math.floor(ms / HOUR) + ' h left');
    if (d === 0) return tr('今天內', 'Today'); if (d === 1) return tr('明天', 'Tomorrow'); if (d < 14) return tr('剩 ' + d + ' 天', d + ' days left');
    return d < 60 ? tr('剩 ' + Math.round(d / 7) + ' 週', Math.round(d / 7) + ' weeks left') : tr('剩 ' + Math.floor(d / 30) + ' 個月', Math.floor(d / 30) + ' months left');
  }
  const hours = m => m < 60 ? tr(m + ' 分', m + ' min') : tr((m / 60).toFixed(1).replace('.0', '') + ' 小時', (m / 60).toFixed(1).replace('.0', '') + ' h');
  const WD = d => tr('週' + DAYN[d], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][d]), INK = 'var(--accent-ink, var(--accent))', HOT = 'var(--c-exam-dot, #d2483f)';

  const style = document.createElement('style');
  style.textContent = `
    .tr-lane { display: flex; align-items: baseline; gap: 8px; margin: 14px 0 2px; grid-column: 1 / -1; color: var(--fg); font-size: 14px; font-weight: 600; } .tr-lane:first-child { margin-top: 2px; } .tr-lane small { color: var(--muted); font-size: 12px; font-weight: 400; } .tr-lane.tr-1::before { content: ''; align-self: center; width: 8px; height: 8px; border-radius: 50%; background: ${HOT}; }
    .tr-board { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; min-width: 0; } @media (min-width: 1000px) { .tr-board { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .tr-quad { --q: ${INK}; display: grid; align-content: start; gap: 8px; min-width: 0; padding: 14px; border: 1px solid color-mix(in srgb, var(--q) 26%, var(--line)); border-radius: 16px; background: color-mix(in srgb, var(--q) 6%, var(--panel)); } .tr-quad.tr-1 { --q: ${HOT}; } .tr-quad.tr-3 { --q: color-mix(in srgb, ${HOT} 45%, var(--muted)); } .tr-quad.tr-4 { --q: var(--muted); } .tr-quad > h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; margin: 0 2px 2px; font-size: 15.5px; } .tr-quad > h3::before { content: ''; align-self: center; width: 10px; height: 10px; border-radius: 3px; background: var(--q); } .tr-quad > h3 small { color: var(--muted); font-size: 12.5px; font-weight: 400; } .tr-quad > h3 b { margin-left: auto; color: var(--muted); font-size: 13px; font-weight: 600; } .tr-quad > p { margin: 2px; color: var(--muted); font-size: 13px; }
    .tr-pad { display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr); gap: 6px; align-items: center; } .tr-pad > span { color: var(--muted); font-size: 12px; text-align: center; } .tr-pad > span.tr-y { writing-mode: vertical-rl; letter-spacing: .08em; } .tr-pad button { --q: ${INK}; display: grid; gap: 2px; min-height: 62px; padding: 9px 12px; border: 1.5px solid color-mix(in srgb, var(--q) 30%, var(--line)); border-radius: 13px; background: color-mix(in srgb, var(--q) 6%, var(--panel)); color: var(--fg); font: inherit; text-align: left; cursor: pointer; transition: border-color .18s ease, background-color .18s ease; } .tr-pad button b { font-size: 14px; } .tr-pad button small { color: var(--muted); font-size: 12px; } .tr-pad button:hover { border-color: var(--q); } .tr-pad button[data-q="1"] { --q: ${HOT}; } .tr-pad button[data-q="3"] { --q: color-mix(in srgb, ${HOT} 45%, var(--muted)); } .tr-pad button[data-q="4"] { --q: var(--muted); } .tr-pad button[aria-pressed="true"] { border-color: var(--q); background: color-mix(in srgb, var(--q) 22%, var(--panel)); box-shadow: inset 0 0 0 1px var(--q); }
    .task .tr-edit, .task .tr-set { min-height: 28px; padding: 3px 10px; border: 1px solid var(--line); border-radius: 99px; background: none; color: var(--fg); font: inherit; font-size: 12px; cursor: pointer; } .task .tr-set { border-style: dashed; border-color: ${HOT}; } .task .tr-edit:hover, .task .tr-set:hover { background: color-mix(in srgb, var(--fg) 6%, transparent); } .task.td-card:not(.td-open) .tr-edit { display: none; } @media (pointer: coarse) { .task .tr-edit, .task .tr-set { min-height: 44px; } }
    .tr-rule { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; color: var(--muted); font-size: 13px; } .pace-panel .tr-rule select { width: auto; min-height: 36px; padding: 4px 32px 4px 12px; font-size: 13.5px; }
    .tr-move { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); } .tr-move > i { display: grid; grid-template-columns: 22px 22px; gap: 3px; } .tr-move button { --q: ${INK}; width: 22px; height: 18px; min-height: 0; padding: 0; border: 1.5px solid color-mix(in srgb, var(--q) 45%, var(--line)); border-radius: 5px; background: transparent; cursor: pointer; } .tr-move button:hover { background: color-mix(in srgb, var(--q) 25%, transparent); } .tr-move button[data-q="1"] { --q: ${HOT}; } .tr-move button[data-q="3"] { --q: color-mix(in srgb, ${HOT} 45%, var(--muted)); } .tr-move button[data-q="4"] { --q: var(--muted); } .tr-move button[aria-pressed="true"] { background: var(--q); } .task.td-card:not(.td-open) .tr-move { display: none; } @media (pointer: coarse) { .tr-move > i { grid-template-columns: 40px 40px; gap: 5px; } .tr-move button { width: 40px; height: 34px; } }
    .task .tr-first { color: var(--muted); }
    #trOpen { margin-left: auto; } .tr-sum { margin: 0; padding: 10px 14px; border-radius: 12px; background: var(--accent-soft); color: var(--fg); font-size: 13.5px; line-height: 1.6; } .card > .tr-sum { margin-bottom: 6px; } .tr-sum.tr-over { background: color-mix(in srgb, ${HOT} 13%, var(--panel)); }
    #trDlg { width: min(600px, calc(100vw - 32px)); } #trDlg form { gap: 14px; } .tr-steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 0; padding: 0; list-style: none; } .tr-steps[hidden] { display: none; } .tr-steps li { padding-top: 7px; border-top: 3px solid var(--line); color: var(--muted); font-size: 12px; } .tr-steps li.on { border-color: ${INK}; color: var(--fg); font-weight: 600; } .tr-steps li.ok { border-color: color-mix(in srgb, ${INK} 45%, var(--panel)); }
    #trBody { display: grid; gap: 16px; min-width: 0; } #trBody > p { margin: 0; line-height: 1.65; } #trBody textarea { min-height: 210px; }
    .tr-q { display: grid; gap: 7px; min-width: 0; margin: 0; padding: 0; border: 0; } .tr-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: 14px; font-weight: 600; } .tr-head output { color: ${INK}; font-weight: 600; text-align: right; }
    .tr-opts { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; } .tr-opts button { min-height: 38px; padding: 7px 14px; border: 1px solid color-mix(in srgb, var(--fg) 16%, var(--line)); border-radius: 99px; background: var(--panel); color: var(--fg); font: inherit; font-size: 13.5px; text-align: left; cursor: pointer; } .tr-opts button:hover { border-color: ${INK}; } .tr-opts button[aria-pressed="true"] { border-color: ${INK}; background: ${INK}; color: var(--accent-on, #fff); font-weight: 600; }
    #trDlg .tr-opts :is(input, select) { width: auto; min-width: 0; max-width: 100%; min-height: 38px; padding: 5px 11px; font-size: 14px; } #trDlg .tr-opts select { padding-right: 32px; } #trDlg .tr-opts input[type="number"] { width: 84px; } .tr-opts label { display: flex; flex-direction: row; align-items: center; gap: 7px; font-size: 13px; }
    #trDlg input[type="range"] { appearance: none; -webkit-appearance: none; width: 100%; height: 28px; min-height: 0; margin: 0; padding: 0; border: 0; box-shadow: none; background: none; cursor: pointer; touch-action: pan-y; } #trDlg input[type="range"]::-webkit-slider-runnable-track { height: 8px; border-radius: 99px; background: linear-gradient(90deg, ${INK} var(--at, 0%), color-mix(in srgb, var(--fg) 13%, var(--panel)) var(--at, 0%)); } #trDlg input[type="range"]::-moz-range-track { height: 8px; border-radius: 99px; background: linear-gradient(90deg, ${INK} var(--at, 0%), color-mix(in srgb, var(--fg) 13%, var(--panel)) var(--at, 0%)); }
    #trDlg input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 24px; height: 24px; margin-top: -8px; border: 3px solid var(--panel); border-radius: 50%; background: ${INK}; box-shadow: 0 1px 5px color-mix(in srgb, var(--fg) 35%, transparent); } #trDlg input[type="range"]::-moz-range-thumb { width: 18px; height: 18px; border: 3px solid var(--panel); border-radius: 50%; background: ${INK}; } #trDlg input[type="range"]:focus-visible { outline: 2px solid ${INK}; outline-offset: 3px; border-radius: 8px; } .tr-ends { display: flex; justify-content: space-between; margin-top: -4px; color: var(--muted); font-size: 12px; }
    .tr-count { color: var(--muted); font-size: 13px; } #trDlg .tr-name { font-size: 18px; font-weight: 600; }
    .tr-panel { display: grid; gap: 10px; padding: 14px 16px; border-radius: 14px; background: color-mix(in srgb, ${INK} 7%, var(--panel)); } .tr-panel > b { font-size: 14px; } .tr-panel ul { display: grid; gap: 7px; margin: 0; padding: 0; list-style: none; font-size: 13.5px; line-height: 1.55; } .tr-panel li { position: relative; padding-left: 18px; } .tr-panel li::before { content: ''; position: absolute; left: 2px; top: .55em; width: 8px; height: 8px; border-radius: 50%; background: color-mix(in srgb, ${INK} 45%, var(--panel)); } .tr-panel li.bad::before { background: ${HOT}; } .tr-panel li.bad { font-weight: 600; }
    .tr-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px 10px; padding: 9px 8px 9px 13px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); } .tr-item > span { min-width: 0; overflow-wrap: anywhere; } .tr-item small { display: block; color: var(--muted); font-size: 12px; } .tr-item .tr-opts { gap: 5px; } .tr-item .tr-opts button { min-height: 34px; padding: 4px 10px; font-size: 12.5px; } #trDlg .tr-item input[type="number"] { width: 76px; min-height: 34px; padding: 3px 8px; }
    .tr-left { display: grid; gap: 16px; min-width: 0; align-content: start; } .tr-panel li { overflow-wrap: anywhere; }
    @media (min-width: 860px) { #trDlg.tr-wide { width: min(880px, calc(100vw - 48px)); } .tr-wide #trBody { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 22px; align-items: start; } .tr-wide .tr-panel { position: sticky; top: 4px; } }
    @media (max-width: 859px) { .tr-wide .tr-panel { position: sticky; bottom: 0; z-index: 2; max-height: 36vh; overflow-y: auto; border: 1px solid color-mix(in srgb, ${INK} 25%, var(--line)); background: color-mix(in srgb, ${INK} 7%, var(--panel)); box-shadow: 0 -8px 22px -12px color-mix(in srgb, var(--fg) 40%, transparent); } }
    .tr-list { display: grid; gap: 6px; } .tr-day { margin: 6px 0 0; font-size: 13px; font-weight: 600; } #trDlg .actions { flex-wrap: wrap; } #trErr { margin: 0; color: var(--danger, #b3261e); font-size: 13px; } #trErr:empty { display: none; }
    .tr-bad { flex: 1 0 100%; color: var(--danger, #b3261e); font-weight: 600; } .task.tr-odd { border-color: ${HOT}; box-shadow: inset 3px 0 0 ${HOT}; }
    .tr-quad.tr-drop { border-color: var(--q); border-style: dashed; background: color-mix(in srgb, var(--q) 17%, var(--panel)); } .tr-dragging [data-drag] { cursor: grabbing; } .task.tr-lift { opacity: .4; }
    .tr-ghost { position: fixed; left: 0; top: 0; z-index: 96; max-width: 260px; padding: 10px 15px; overflow: hidden; border-radius: 12px; background: ${INK}; color: var(--accent-on, #fff); font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; pointer-events: none; box-shadow: 0 12px 26px -10px color-mix(in srgb, var(--fg) 55%, transparent); }
    .tr-out { position: fixed; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); z-index: 95; width: min(420px, calc(100vw - 32px)); padding: 18px 16px; transform: translateX(-50%); border: 2px dashed ${INK}; border-radius: 16px; background: var(--panel); color: ${INK}; font-size: 15px; font-weight: 600; text-align: center; box-shadow: 0 14px 34px -14px color-mix(in srgb, var(--fg) 50%, transparent); } @media (max-width: 767px) { .tr-out { bottom: calc(84px + env(safe-area-inset-bottom, 0px)); } }
    #grid .blk.tr-late { outline: 2px solid ${HOT}; outline-offset: -2px; } #grid .blk.tr-late > .tr-flag { position: absolute; right: 4px; bottom: 3px; z-index: 2; padding: 1px 7px; border-radius: 99px; background: ${HOT}; color: #fff; font-size: 11px; font-weight: 600; pointer-events: none; }
    .tr-fixed { display: grid; gap: 4px; } .tr-fixed > div { display: grid; grid-template-columns: 44px 96px minmax(0, 1fr) auto; align-items: center; gap: 8px; min-height: 34px; padding: 3px 4px 3px 10px; border-radius: 9px; background: var(--panel-2); font-size: 13px; } .tr-fixed time { color: var(--muted); font-variant-numeric: tabular-nums; } .tr-fixed span { overflow-wrap: anywhere; } .tr-fixed button { min-height: 30px; padding: 2px 9px; font-size: 12px; }
    #trShelf { display: grid; gap: 14px; min-width: 0; margin-top: 10px; scroll-margin-top: 12px; } #trShelf > header { display: grid; gap: 3px; padding: 0 4px; } #trShelf > header h2 { margin: 0; font-size: 18px; } #trShelf > header p { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.6; } #trShelf > * { min-width: 0; } #trJump { margin-left: 0; }
    #trPick { width: 100%; }
    .nav-more > summary { padding: 18px 12px 6px; color: var(--muted); font-size: 11px; letter-spacing: .05em; cursor: pointer; } .nav-more > summary:hover { color: var(--fg); } .workspace-nav .nav-main { display: flex; flex-direction: column; gap: 3px; }
    @media (pointer: coarse) { .tr-opts button, .tr-item .tr-opts button { min-height: 44px; } } @media (max-width: 480px) { .tr-item { grid-template-columns: minmax(0, 1fr); } .tr-steps li { font-size: 11px; } }`;
  document.body.append(style);

  /* ---------- the list, grouped ---------- */
  const h2 = card.querySelector('h2'), open = btn('btn', tr('整理待辦', 'Sort my list'), () => showList()); open.id = 'trOpen'; if (h2.firstChild?.nodeType === 3) h2.firstChild.data = tr('任務 ', 'Tasks '); h2.append(open); h2.style.cssText += 'display:flex;align-items:center;gap:8px;';
  const sum = el('p', 'tr-sum'); sum.hidden = true; $('tasks').before(sum);
  // what counts as urgent is a personal line, so it is set here, right above the chart
  const rule = el('label', 'tr-rule'), many = el('select'); many.id = 'trNear'; many.setAttribute('aria-label', tr('幾天內要好算急', 'Due within how many days is urgent')); for (let i = 1; i <= 7; i++) many.append(new Option(i === 1 ? tr('今天和明天', 'today or tomorrow') : tr(i + ' 天內', i + ' days'), i));
  rule.append(tr('要好的時間在', 'Due within'), many, tr('就算急', 'counts as urgent')); sum.before(rule);
  many.onchange = () => { if (!state.config) { many.value = near(); toast(tr('資料還在載入，等幾秒再試一次。', 'Still loading your data. Try again in a few seconds.')); return; } state.config.urgentDays = Number(many.value); saveConfig(); renderTasks(); };
  const live = b => !b.done && !b.failed && !b.skipped, ofTask = (b, id) => b.taskId === id || b.partOf === id;
  const planned = t => state.week.blocks.filter(b => ofTask(b, t.id) && live(b)).reduce((a, b) => a + b.minutes, 0), need = t => Math.max(0, (t.minutes || 30) - planned(t));
  // every open task is in the chart, also the ones that used to wait under 「之後才會出現的任務」
  const base = renderTasks, seen0 = visibleTasks, later0 = laterTasks; let all = false;
  window.visibleTasks = function () { return all ? state.tasks.filter(t => !t.done) : seen0(); }; window.laterTasks = function () { return all ? [] : later0(); };
  window.renderTasks = function () { all = true; try { base(); } finally { all = false; } try { group(); } catch (e) { console.warn('triage', e); } };
  const waiting = $('laterTasks')?.closest('details'); if (waiting) waiting.hidden = true;
  const everything = document.querySelector('[data-task-filter="week"] span:last-child'); if (everything) everything.textContent = tr('全部', 'All');
  /* things that cannot be right, said out loud: past the date, planned after the date, planned before what must come first, a planned time that went by */
  const stamp = (d, m) => `${WD(d)} ${hm(m)}`, piecesOf = id => state.week.blocks.filter(b => ofTask(b, id) && live(b)).map(b => ({ ...b, s: b.day * 1440 + toMin(b.start), e: b.day * 1440 + toMin(b.start) + b.minutes }));
  const limitOf = t => t.due ? Math.round((at(t) - state.monday) / 6e4) : Infinity;
  function odd(t) {
    const out = [], mine = piecesOf(t.id), limit = limitOf(t), now = (Date.now() - state.monday) / 6e4, dueSay = () => `${Number(t.due.slice(5, 7))}/${Number(t.due.slice(8))}${t.dueTime ? ' ' + t.dueTime : ''}`;
    if (t.due && at(t) < Date.now()) out.push(tr(`期限 ${dueSay()} 已經過了`, `The date (${dueSay()}) has passed`));
    else { const b = mine.find(x => x.e > limit && x.e > now); if (b) out.push(tr(`排在 ${stamp(b.day, toMin(b.start))}，比期限 ${dueSay()} 還晚`, `Planned for ${stamp(b.day, toMin(b.start))}, after its date ${dueSay()}`)); }
    const gone = mine.find(x => x.e < now); if (gone) out.push(tr(`${stamp(gone.day, toMin(gone.start))} 那格時間過了還沒做`, `The slot at ${stamp(gone.day, toMin(gone.start))} went by`));
    const pre = t.after && state.tasks.find(x => x.id === t.after && !x.done); if (pre && mine.length) { const p = piecesOf(pre.id), last = Math.max(-1, ...p.map(x => x.e)); if (!p.length) out.push(tr(`要先做的「${pre.title}」還沒排`, `“${pre.title}” must come first but has no time yet`)); else if (Math.min(...mine.map(x => x.s)) < last) out.push(tr(`排在「${pre.title}」做完之前`, `Planned before “${pre.title}” is finished`)); }
    return out;
  }
  const toQuad = (t, q) => { const x = QUADS[q - 1]; t.imp = x[3]; if (x[4]) t.urg = true; else delete t.urg; };
  function group() {
    if (document.activeElement !== many) many.value = near();
    const box = $('tasks'), rows = [...box.querySelectorAll('.task')].map(r => ({ r, t: state.tasks.find(x => x.id === r.querySelector('[data-tdone]')?.dataset.tdone) })).filter(x => x.t).sort((a, b) => order(a.t, b.t)); if (!rows.length) { sum.hidden = true; return; }
    const board = el('div', 'tr-board');
    for (const [q, name, tip] of QUADS) {
      const mine = rows.filter(x => quad(x.t) === q), sec = el('section', 'tr-quad tr-' + q), h = el('h3', '', name); h.append(el('small', '', tip), el('b', '', mine.length ? tr(mine.length + ' 件', String(mine.length)) : '')); sec.append(h); if (!mine.length) sec.append(el('p', '', tr('沒有', 'Nothing here')));
      for (const { r, t } of mine) {
        const badge = [...r.querySelectorAll('.badge')].find(b => /^截止|^Due/.test(b.textContent)); if (badge) { badge.textContent = left(t); badge.title = t.due + (t.dueTime ? ' ' + t.dueTime : ''); badge.classList.toggle('hot', days(t) <= 1); }
        const meta = r.querySelector('.meta'), bad = odd(t); if (bad.length) { r.classList.add('tr-odd'); meta.prepend(el('span', 'tr-bad', bad.join(tr('；', '; ')))); } if (t.first) meta.append(el('span', 'tr-first', tr('第一步：', 'First: ') + t.first)); if (t.bring) meta.append(el('span', 'tr-first', tr('要帶：', 'Bring: ') + t.bring));
        const pre = t.after && state.tasks.find(x => x.id === t.after && !x.done); if (pre) meta.append(el('span', 'tr-first', tr('要先完成：', 'After: ') + pre.title));
        if (t.urg && !soon(t)) { const w = btn('tr-set', t.due ? tr(`你標的急，期限還有 ${days(t)} 天`, `Marked urgent by you; due in ${days(t)} days`) : tr('你標的急，訂個期限？', 'Marked urgent by you. Set a date?'), () => showEdit(t)); meta.append(w); }
        meta.append(btn('tr-edit', tr('編輯', 'Edit'), () => showEdit(t)));
        const mv = el('span', 'tr-move', tr('換一格', 'Move')), pad = el('i'); for (const [k, n2] of QUADS) { const b = btn('', '', () => { toQuad(t, k); saveTask(t); renderTasks(); if (quad(t) !== k) toast(tr(`「${t.title}」${near()} 天內就到期，還是算急`, `“${t.title}” is due within ${near()} days, so it still counts as urgent`)); }); b.dataset.q = k; b.title = n2; b.setAttribute('aria-label', n2); b.setAttribute('aria-pressed', String(k === q)); pad.append(b); } mv.append(pad); meta.append(mv);
        sec.append(r);
      }
      board.append(sec);
    }
    box.append(board);
    const now = rows.filter(x => t1(x.t)), bare = isThisWeek() ? now.filter(x => need(x.t)) : [];
    sum.hidden = !bare.length; if (bare.length) { const m = hours(bare.reduce((a, x) => a + need(x.t), 0)), n = bare.map(x => x.t.title); sum.textContent = tr(`今明兩天要好的事，還有 ${m}沒排進時間表：${n.join('、')}`, `Due by tomorrow and not in the timetable yet: ${m} (${n.join(', ')})`); }
  }
  // the same on the timetable: a block that ends after its task's date
  let lateSeen = null;
  function markLate() {
    const ids = new Set(); for (const t of state.tasks) if (!t.done && t.due && at(t) >= Date.now()) for (const b of piecesOf(t.id)) if (b.e > limitOf(t)) ids.add(b.id);
    document.querySelectorAll('#grid .blk[data-drag]').forEach(n => { const on = ids.has(n.dataset.drag.slice(6)); n.classList.toggle('tr-late', on); const f = n.querySelector('.tr-flag'); if (on && !f) n.append(el('i', 'tr-flag', tr('超過期限', 'Too late'))); else if (!on && f) f.remove(); });
    const key = ymd(state.monday); if (lateSeen && lateSeen.key === key) { const b = [...ids].find(i => !lateSeen.ids.has(i)), x = b && state.week.blocks.find(y => y.id === b), t = x && state.tasks.find(y => ofTask(x, y.id)); if (t) toast(tr(`「${t.title}」排在期限之後了（${left(t)}）`, `“${t.title}” is now planned after its date (${left(t)})`)); } lateSeen = { key, ids };
  }
  if ($('grid')) new MutationObserver(() => { try { markLate(); } catch (e) { console.warn('late', e); } }).observe($('grid'), { childList: true });

  /* drag a task: inside the chart it moves to another part; on 「放到時間表」, or out of the chart, the page's own drag takes over */
  let carry = null;
  const letGo = () => { if (!carry) return; carry.ghost.remove(); carry.out.remove(); carry.row?.classList.remove('tr-lift'); document.body.classList.remove('tr-dragging'); document.querySelectorAll('.tr-drop').forEach(x => x.classList.remove('tr-drop')); carry = null; };
  addEventListener('pointermove', e => {
    if (!drag || drag.kind !== 'task' || drag.moved) return letGo();
    const board = document.querySelector('#tasks .tr-board'); if (!board || (drag.touch && !drag.armed) || (!carry && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6)) return;
    const r = board.getBoundingClientRect(), o = carry?.out.getBoundingClientRect(), x = e.clientX, y = e.clientY, inside = x > r.left - 30 && x < r.right + 30 && y > r.top - 60 && y < r.bottom + 60 && !(o && x > o.left && x < o.right && y > o.top && y < o.bottom);
    if (!inside) return letGo();
    e.stopImmediatePropagation(); e.preventDefault();
    const t = state.tasks.find(v => v.id === drag.id); if (!t) return;
    if (!carry) { const ghost = el('div', 'tr-ghost', t.title), out = el('div', 'tr-out', tr('拖到這裡，放進時間表', 'Drop here for the timetable')); document.body.append(ghost, out); const row = [...document.querySelectorAll('#tasks [data-tdone]')].find(v => v.dataset.tdone === t.id)?.closest('.task'); row?.classList.add('tr-lift'); document.body.classList.add('tr-dragging'); carry = { ghost, out, row, t }; }
    carry.ghost.style.transform = `translate(${x + 12}px, ${y + 10}px)`; const q = document.elementFromPoint(x, y)?.closest('.tr-quad'); document.querySelectorAll('.tr-quad').forEach(v => v.classList.toggle('tr-drop', v === q)); carry.q = q ? Number([...q.classList].find(c => /^tr-[1-4]$/.test(c)).slice(3)) : 0;
    if (y < 80) scrollBy(0, -12); else if (y > innerHeight - 60) scrollBy(0, 12);
  }, true);
  addEventListener('pointerup', e => {
    if (!carry) return; e.stopImmediatePropagation(); const { t, q } = carry, d = drag; drag = null; endTouch(d); lastDragEnd = Date.now(); letGo(); if (!q || q === quad(t)) return;
    const was = { imp: t.imp, urg: t.urg }; toQuad(t, q); saveTask(t); renderTasks(); const name = QUADS[q - 1][1];
    toast(quad(t) === q ? tr(`「${t.title}」移到「${name}」`, `“${t.title}” moved to “${name}”`) : tr(`「${t.title}」${near()} 天內就到期，還是算急`, `“${t.title}” is due within ${near()} days, so it still counts as urgent`), () => { for (const k of ['imp', 'urg']) if (was[k] === undefined) delete t[k]; else t[k] = was[k]; saveTask(t); renderTasks(); });
  }, true);
  addEventListener('pointercancel', letGo, true);
  const t1 = t => t.due && days(t) <= 1 && at(t) > Date.now();
  /* ---------- time: what is free, what may give way, where things could go ---------- */
  // ready-made study blocks (not tied to a task, not done) can give way; rest and sleep never do
  const soft = b => live(b) && !b.taskId && !b.partOf && !b.focusDone && ['study', 'lang', 'code', 'preview', 'exam', 'buffer'].includes(b.cat);
  const weekOf = () => Math.round((state.monday - mondayOf(new Date())) / DAY);   // 0 this week, 7 the next
  const first = () => weekOf() > 0 ? 0 : weekOf() < 0 ? 7 : (new Date().getDay() + 6) % 7;
  // the day ends half an hour before the bedtime you set (23:30 when none is set) and starts at 08:00
  const bed = d => { const b = state.config?.health?.bed, s = (Array.isArray(b) && b[d >= 5 ? 1 : 0]) || '23:30', m = toMin(s); return (m < 720 ? 1440 : m) - 30; };
  function gaps(give) {
    const out = [], from = first(), now = new Date().getHours() * 60 + new Date().getMinutes();
    for (let d = from; d < 7; d++) {
      const date = ymd(addDays(state.monday, d)), busy = [...fixedFor(d), ...blocksFor(d).filter(b => !(give && soft(b)) && !b.skipped)].map(b => [b.s, b.e]).sort((a, b) => a[0] - b[0]);
      for (const [ws0, we0] of (dayOff(date) ? SUGGEST_WINDOWS[6] : SUGGEST_WINDOWS[d])) { const we = Math.min(we0, bed(d)), ws = Math.max(ws0, 480); let t = !weekOf() && d === from ? Math.max(ws, Math.ceil((now + 5) / 5) * 5) : ws; for (const [s, e] of [...busy, [we, we]]) { if (e <= t) continue; if (Math.min(s, we) - t >= 10) out.push({ d, s: t, e: Math.min(s, we) }); t = Math.max(t, e); if (t >= we) break; } }
    }
    return out;
  }
  const dueMin = t => { const x = t.due ? Math.round((at(t) - state.monday) / 6e4) : Infinity; return t.due && at(t) < Date.now() ? Infinity : x; };   // minutes since this Monday 00:00; a date already past no longer limits
  const endOf = id => Math.max(0, ...state.week.blocks.filter(b => ofTask(b, id) && live(b)).map(b => b.day * 1440 + toMin(b.start) + b.minutes));
  function build(list, give) {   // the nearest date first, then importance; pieces of 50 minutes with 10 between; what must come first goes first
    const free = gaps(give).map(g => ({ ...g })), put = [], miss = [], end = {};
    const todo = list.filter(need).sort((a, b) => dueMin(a) - dueMin(b) || imp(b) - imp(a)); for (let i = 0, n = 0; i < todo.length && n < 200; i++, n++) { const j = todo.findIndex(x => x.id === todo[i].after); if (j > i) { todo.splice(i, 0, todo.splice(j, 1)[0]); i = -1; } }
    for (const t of todo) {
      let rest = need(t), n = 0; const limit = dueMin(t), road = t.travel || 0, from = t.after ? Math.max(end[t.after] || 0, endOf(t.after)) : 0;
      for (const g of free) {
        while (rest > 0) {
          const s = Math.max(g.s, Math.ceil((from - g.d * 1440) / 5) * 5) + road, room = Math.min(g.e - road, limit - g.d * 1440) - s, least = road ? rest : Math.min(20, rest); if (room < least) break;
          let m = road ? rest : Math.min(50, rest, room); m = Math.floor(m / 5) * 5 || m; if (!road && rest - m > 0 && rest - m < 15 && m > 30) m -= 15;
          put.push({ t, day: g.d, start: s, minutes: m, on: true }); g.s = s + m + road + (m >= 40 ? 10 : 5); rest -= m; end[t.id] = g.d * 1440 + s + m; if (++n > 40) break;
        }
        if (rest <= 0) break;
      }
      if (rest > 0) miss.push({ t, rest });
    }
    return { put, miss };
  }
  const span = p => [p.start - (p.t.travel || 0), p.start + p.minutes + (p.t.travel || 0)];
  const touches = (p, b) => { const [s, e] = span(p); return p.day === b.day && s < toMin(b.start) + b.minutes && toMin(b.start) < e; };
  const pushed = put => state.week.blocks.filter(b => soft(b) && put.some(p => touches(p, b)));

  /* how long you really need: blocks finished with the focus timer, this week and the three before */
  let past = []; const study = b => b.done && b.actual >= 10 && b.minutes >= 10;
  (async () => { for (let i = 0; i < 120 && !state.tasksLoaded; i++) await new Promise(r => setTimeout(r, 500)); for (let n = 1; n <= 3; n++) { try { past.push(...(await loadWeek(addDays(mondayOf(new Date()), -7 * n))).filter(study)); } catch (e) {} } })();
  function usual(t) { const all = [...past, ...state.week.blocks.filter(study)].filter(b => b.cat === t.cat); if (all.length < 3) return 0; const r = all.reduce((a, b) => a + b.actual, 0) / all.reduce((a, b) => a + b.minutes, 0); return r >= 1.15 ? r : 0; }

  /* ---------- the card ---------- */
  document.body.insertAdjacentHTML('beforeend', `<dialog id="trDlg" aria-labelledby="trTitle"><form method="dialog" novalidate><div class="dtitle" id="trTitle"></div><ol class="tr-steps"></ol><div id="trBody"></div><p id="trErr" role="alert"></p><div class="actions" id="trAct"></div></form></dialog>`);
  const dlg = $('trDlg'), body = $('trBody'), act = $('trAct');
  let step = 0, items = [], cur = 0, text = '', old = true, swap = true, plan = null, one = null;
  const err = m => { $('trErr').textContent = m || ''; };
  dlg.querySelector('form').addEventListener('submit', e => { e.preventDefault(); act.querySelector('.primary')?.click(); });
  const D = n => ymd(addDays(new Date(), n)), SOON = [
    [tr('幾小時內', 'In a few hours'), () => { const x = new Date(Date.now() + 3 * HOUR); return [ymd(x), hm(x.getHours() * 60 + Math.floor(x.getMinutes() / 10) * 10)]; }], [tr('今天內', 'Today'), () => [D(0), '']], [tr('明天早上', 'Tomorrow morning'), () => [D(1), '08:00']], [tr('明天內', 'Tomorrow'), () => [D(1), '']], [tr('三天內', 'Within 3 days'), () => [D(3), '']],
    [tr('一週內', 'Within a week'), () => [D(7), '']], [tr('兩週內', 'Within 2 weeks'), () => [D(14), '']], [tr('一個月內', 'Within a month'), () => [D(30), '']], [tr('三個月內', 'Within 3 months'), () => [D(90), '']], [tr('沒有期限', 'No date'), () => ['', '']]];
  const LONG = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360];
  const soonAt = t => { if (!t.due) return t.knownDue ? SOON.length - 1 : 4; const ms = at(t) - Date.now(); if (ms < 6 * HOUR && t.dueTime) return 0; const d = days(t); return d <= 0 ? 1 : d === 1 ? (t.dueTime && t.dueTime <= '12:00' ? 2 : 3) : d <= 4 ? 4 : d <= 9 ? 5 : d <= 20 ? 6 : d <= 50 ? 7 : 8; };
  const longAt = m => LONG.reduce((b, x, i) => Math.abs(x - m) < Math.abs(LONG[b] - m) ? i : b, 0);
  const fill = r => r.style.setProperty('--at', (r.value - r.min) / (r.max - r.min) * 100 + '%');
  const range = (max, v, label, fn) => { const r = el('input'); r.type = 'range'; r.min = 0; r.max = max; r.step = 1; r.value = v; r.setAttribute('aria-label', label); fill(r); r.oninput = () => { fill(r); fn(Number(r.value)); }; return r; };
  const make = s => { const q = parseQuick(s), title = q.title || s, mod = (state.config?.modules || []).find(m => m.name === title); return { id: uid(), isNew: true, title, minutes: q.minutes || mod?.minutes || 30, knownMin: !!(q.minutes || mod), due: q.date ? ymd(q.date) : '', dueTime: '', knownDue: !!q.date, imp: undefined, cat: mod?.cat || guessCat(title), ...(mod?.subject ? { subject: mod.subject } : {}), ...(q.repeat ? { repeat: 'weekly' } : {}) }; };

  function fields(t, change) {
    const out = [], head = (text2, o) => { const h = el('div', 'tr-head'); h.append(el('span', '', text2)); if (o) h.append(o); return h; };
    const name = el('input', 'tr-name'); name.value = t.title; name.maxLength = 60; name.placeholder = tr('要做什麼？', 'What is it?'); name.setAttribute('aria-label', tr('要做的事', 'What to do')); name.oninput = () => { t.title = name.value; if (t.isNew) t.cat = guessCat(t.title); change(); }; out.push(name);
    // where it belongs in the chart
    const q0 = el('div', 'tr-q'), pad = el('div', 'tr-pad'), o0 = el('output'), paint0 = () => { const on = t.imp === undefined ? 0 : quad(t); pad.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.q) === on))); o0.textContent = on && soon(t) && !t.urg ? tr(`${near()} 天內到期，自動算急`, `Due within ${near()} days: urgent`) : ''; };
    pad.append(el('span'), el('span', '', tr('急', 'Urgent')), el('span', '', tr('不急', 'Not urgent'))); for (const [k, name1, tip] of QUADS) { if (k % 2) pad.append(el('span', 'tr-y', k === 1 ? tr('重要', 'Important') : tr('不重要', 'Not important'))); const b = btn('', '', () => { toQuad(t, k); paint0(); change(); }); b.dataset.q = k; b.append(el('b', '', name1), el('small', '', tip)); pad.append(b); } q0.append(head(tr('放在哪一格？', 'Where does it belong?'), o0), pad); out.push(q0);
    // how soon
    const q1 = el('div', 'tr-q'), o1 = el('output'), date = el('input'), time = el('input'); date.type = 'date'; time.type = 'time'; date.setAttribute('aria-label', tr('確切日期', 'Exact date')); time.setAttribute('aria-label', tr('幾點以前（可不填）', 'By what time (optional)'));
    const say = () => { o1.textContent = t.due ? tr(`${Number(t.due.slice(5, 7))}/${Number(t.due.slice(8))} 週${DAYN[(at(t).getDay() + 6) % 7]}${t.dueTime ? ' ' + t.dueTime : ''} · ${left(t)}`, `${t.due}${t.dueTime ? ' ' + t.dueTime : ''} · ${left(t)}`) : t.knownDue ? tr('沒有期限', 'No date') : tr('拉拉看', 'Slide me'); date.value = t.due; time.value = t.dueTime || ''; time.hidden = !t.due; paint0(); };
    const r1 = range(SOON.length - 1, soonAt(t), tr('什麼時候要好', 'When must it be done'), v => { [t.due, t.dueTime] = SOON[v][1](); t.knownDue = true; r1.setAttribute('aria-valuetext', SOON[v][0]); say(); change(); });
    const manual = () => { t.knownDue = true; r1.value = soonAt(t); fill(r1); say(); change(); }; date.onchange = () => { t.due = date.value; if (!t.due) t.dueTime = ''; manual(); }; time.onchange = () => { t.dueTime = time.value; manual(); };
    const e1 = el('div', 'tr-ends'); e1.append(el('span', '', tr('幾小時', 'Hours')), el('span', '', tr('幾天', 'Days')), el('span', '', tr('幾個月', 'Months'))); const d1 = el('div', 'tr-opts'); d1.append(date, time); q1.append(head(tr('什麼時候要好？', 'When must it be done?'), o1), r1, e1, d1); say(); out.push(q1);
    // how long
    const q3 = el('div', 'tr-q'), o3 = el('output'), mins = el('input'); mins.type = 'number'; mins.min = 5; mins.max = 900; mins.step = 5; mins.setAttribute('aria-label', tr('幾分鐘', 'Minutes')); const first1 = el('label', '', tr('這件比較大，第一步先做什麼？（可不填）', 'This is a big one. What is the first step? (optional)')), fi = el('input'); fi.maxLength = 40; fi.value = t.first || ''; fi.placeholder = tr('例如：列出三個小標題', 'e.g. write three headings'); fi.oninput = () => { t.first = fi.value.trim(); }; first1.append(fi);
    const say3 = () => { o3.textContent = hours(t.minutes); mins.value = t.minutes; first1.hidden = t.minutes < 90; }; const r3 = range(LONG.length - 1, longAt(t.minutes), tr('要多久', 'How long'), v => { t.minutes = LONG[v]; t.knownMin = true; r3.setAttribute('aria-valuetext', hours(t.minutes)); say3(); change(); }); mins.onchange = () => { t.minutes = Math.max(5, Math.min(900, Math.round(Number(mins.value) || 30))); t.knownMin = true; r3.value = longAt(t.minutes); fill(r3); say3(); change(); };
    const d3 = el('div', 'tr-opts'), ml = el('label'); ml.append(mins, tr('分鐘', 'minutes')); d3.append(ml); q3.append(head(tr('要多久？', 'How long will it take?'), o3), r3, d3, first1); say3(); out.push(q3);
    // what it drags along
    const q4 = el('div', 'tr-q'), b4 = el('div', 'tr-opts'), more = el('div', 'tr-opts'), others = [...items, ...state.tasks].filter((x, i, a) => x.id !== t.id && !x.done && a.findIndex(y => y.id === x.id) === i && x.after !== t.id);
    const EXTRA = [['travel', tr('要出門', 'Travel'), () => { const i = el('input'), l = el('label', '', tr('單程幾分鐘', 'Minutes one way')); i.type = 'number'; i.min = 5; i.max = 180; i.step = 5; i.value = t.travel = t.travel || 20; i.onchange = () => { t.travel = Math.max(0, Math.min(180, Math.round(Number(i.value) || 0))); change(); }; l.append(i); return l; }],
      ['bring', tr('要帶東西', 'Things to bring'), () => { const i = el('input'); i.maxLength = 40; i.value = t.bring || ''; i.placeholder = tr('帶什麼？', 'Bring what?'); i.setAttribute('aria-label', i.placeholder); i.oninput = () => { t.bring = i.value.trim(); }; return i; }],
      ...(t.isNew ? [['who', tr('要先問人', 'Ask someone first'), () => { const i = el('input'); i.maxLength = 20; i.value = t.who || ''; i.placeholder = tr('問誰？例如：家長', 'Who? e.g. a parent'); i.setAttribute('aria-label', i.placeholder); i.oninput = () => { t.who = i.value.trim(); change(); }; return i; }]] : []),
      ...(others.length ? [['after', tr('要等別件事先完成', 'Something comes first'), () => { const s = el('select'); s.setAttribute('aria-label', tr('哪一件？', 'Which one?')); s.append(new Option(tr('哪一件？', 'Which one?'), '')); for (const x of others) s.append(new Option(x.title, x.id)); s.value = t.after || ''; s.onchange = () => { t.after = s.value; change(); }; return s; }]] : [])];
    const on = new Set(EXTRA.map(x => x[0]).filter(k => t[k])), paint4 = () => { [...b4.children].forEach((b, i) => b.setAttribute('aria-pressed', String(on.has(EXTRA[i][0])))); more.replaceChildren(...EXTRA.filter(x => on.has(x[0])).map(x => x[2]())); };
    for (const [k, l] of EXTRA) b4.append(btn('', l, () => { if (on.has(k)) { on.delete(k); delete t[k]; } else on.add(k); paint4(); change(); })); paint4(); q4.append(head(tr('會牽動什麼？（沒有就不用點）', 'Does it involve anything else? (skip if not)')), b4, more); out.push(q4);
    return out;
  }
  /* what happens if you add it: facts from your own timetable, worked out again on every change */
  function effects(t, list, chosen) {
    const li = [], bad = [], say = (s, b) => (b ? bad : li).push([s, b]), limit = dueMin(t), n = need(t), road = (t.travel || 0) * 2;
    if (weekOf() < 0) return [[tr('你正在看過去的週，這件只會放進清單。', 'You are looking at a past week: this will only go on the list.'), true]];
    const free = gaps(swap).reduce((a, g) => a + Math.max(0, Math.min(g.e, limit - g.d * 1440) - g.s), 0), other = list.filter(x => x.id !== t.id && dueMin(x) <= limit).reduce((a, x) => a + need(x), 0);
    if (limit < 7 * 1440) { const room = free - other; n + road > room ? say(tr(`到期前只剩 ${hours(Math.max(0, room))} 空檔，這件要 ${hours(n + road)}：時間不夠`, `Only ${hours(Math.max(0, room))} free before it is due and this needs ${hours(n + road)}: not enough`), true) : say(tr(`到期前還有 ${hours(room)} 空檔${other ? '（已扣掉其他更急的事）' : ''}，這件用掉 ${hours(n + road)}`, `${hours(room)} free before it is due${other ? ' (after the more urgent things)' : ''}; this takes ${hours(n + road)}`)); }
    const mine = chosen.filter(p => p.t.id === t.id), off = pushed(mine); if (off.length) say(tr('會換掉：', 'Replaces: ') + off.map(b => `${WD(b.day)} ${b.start} ${b.name}`).join(tr('、', ', ')));
    for (const p of mine) { const hit = [...fixedFor(p.day), ...blocksFor(p.day).filter(b => !soft(b) && !b.skipped)].filter(b => { const [s, e] = span(p); return s < b.e && b.s < e; }); if (hit.length) say(tr('撞到：', 'Clashes with: ') + hit.map(b => b.name).join(tr('、', ', ')), true); if (p.day * 1440 + p.start + p.minutes > limit) say(tr('這個時間已經超過期限', 'This time is after the due date'), true); }
    if (mine.length) {
      const d = mine[0].day, sumOf = f => blocksFor(d).filter(b => f(b) && !b.skipped && !off.some(o => o.id === b.id)).reduce((a, b) => a + b.minutes, 0), here = mine.filter(p => p.day === d).reduce((a, p) => a + p.minutes, 0), work = sumOf(b => !['rest', 'life', 'buffer'].includes(b.cat)) + (t.cat === 'rest' ? 0 : here), rest = sumOf(b => b.cat === 'rest') + (t.cat === 'rest' ? here : 0), low = typeof restMinPerDay === 'function' ? restMinPerDay() : 0;
      say(tr(`${WD(d)}會變成：要做的事共 ${hours(work)}，休息 ${hours(rest)}`, `${WD(d)} becomes: ${hours(work)} of work, ${hours(rest)} of rest`) + (rest < low ? tr(`，比你設的 ${hours(low)} 少`, `, below your ${hours(low)}`) : ''), rest < low);
      const e = mine.at(-1), end = e.day * 1440 + e.start + e.minutes; if (limit < Infinity && end <= limit) { const m = limit - end; if (m < 180) say(tr(`做完離期限只剩 ${hours(Math.round(m / 5) * 5)}，出狀況就來不及`, `Only ${hours(Math.round(m / 5) * 5)} between finishing and the due time: no room for trouble`), true); }
      const late = Math.max(...mine.map(p => span(p)[1])); if (late > bed(mine[0].day)) say(tr('會做到 ' + hm(late) + '，壓到準備睡覺的時間', 'Runs until ' + hm(late) + ', into bedtime'), true);
    }
    const u = usual(t); if (u) say(tr(`你這類的事，實際花的時間平均是預估的 ${u.toFixed(1)} 倍，可以抓 ${hours(Math.round(t.minutes * u / 5) * 5)}`, `For this kind of thing you usually need ${u.toFixed(1)}× your estimate: consider ${hours(Math.round(t.minutes * u / 5) * 5)}`));
    if (t.imp !== undefined && quad(t) === 4) say(tr('不急也不重要：可以不排進時間表，只放清單，甚至不做', 'Neither urgent nor important: the list is enough, or drop it'));
    if (t.who) say(tr(`會多一件事：先問 ${t.who}`, `Adds a task: ask ${t.who} first`)); if (road && t.travel) say(tr(`前後各留 ${hours(t.travel)} 路程`, `Keeps ${hours(t.travel)} for travel before and after`));
    return [...bad, ...li];
  }
  const facts = (t, list, chosen) => { const ul = el('ul'); for (const [s, b] of effects(t, list, chosen)) ul.append(el('li', b ? 'bad' : '', s.replace(/(分|小時) (?=[\u3400-\u9fff])/g, '$1'))); return ul; };
  const side = kids => { const d = el('div', 'tr-left'); d.append(...kids); return d; };
  const nudge = t => [t.knownDue || one?.slot ? '' : tr('什麼時候要好', 'when it is due'), t.imp === undefined ? tr('放在哪一格', 'where it belongs') : ''].filter(Boolean);
  // an unanswered question is pointed out once; pressing again goes on with what is there
  const ready = (t, then) => { if (!t.title.trim()) { err(tr('先寫要做什麼。', 'Write what it is.')); body.querySelector('.tr-name')?.focus(); return; } const m = nudge(t); if (m.length && !t.asked) { t.asked = true; err(tr(`還沒想到：${m.join('、')}。不確定的話，再按一次就先這樣。`, `Not answered yet: ${m.join(', ')}. Press again to go on without it.`)); return; } err(); then(); };

  /* ---------- adding one thing ---------- */
  const extraTasks = () => [...items, ...state.tasks.filter(t => !t.done && !items.some(i => i.id === t.id) && t.due && (t.showFrom || '') <= D(7))];
  function choices(t) {   // up to three different starts; the first is the earliest
    const road = t.travel || 0, n = need(t), limit = dueMin(t), from = t.after ? endOf(t.after) : 0, out = [];
    if (n > 50 && !road) { const r = build([t], swap); return r.put.length ? [r.put] : []; }
    const add = give => { for (const g of gaps(give)) { const s = Math.max(g.s, from - g.d * 1440) + road; if (s + n + road > g.e || g.d * 1440 + s + n > limit) continue; const p = [{ t, day: g.d, start: s, minutes: n, on: true }]; if (!out.some(o => o[0].day === p[0].day && Math.abs(o[0].start - s) < 30)) out.push(p); } };
    add(false); if (swap) add(true); const seen = {}; return out.sort((a, b) => a[0].day - b[0].day || a[0].start - b[0].start).filter(o => (seen[o[0].day] = (seen[o[0].day] || 0) + 1) <= 1 || out.length <= 3).slice(0, 3);
  }
  function showOne(s, slot) {
    if (!state.config && !state.tasksLoaded) { toast(tr('資料還在載入，等幾秒再試一次。', 'Still loading your data. Try again in a few seconds.')); return; }
    const t = make(s || ''); if (!s) t.title = ''; one = { t, slot, pick: 0 }; $('trTitle').textContent = slot ? tr(`加到 ${WD(slot.day)} ${hm(slot.start)}`, `Add at ${WD(slot.day)} ${hm(slot.start)}`) : tr('加一件事', 'Add something'); dlg.querySelector('.tr-steps').hidden = true; err();
    const panel = el('div', 'tr-panel'); panel.setAttribute('aria-live', 'polite'); let opts = [];
    const draw = () => {
      opts = slot ? [[{ t, day: slot.day, start: slot.start, minutes: Math.min(t.minutes, END - slot.start), on: true }]] : choices(t); if (one.pick >= opts.length) one.pick = 0; const at1 = opts[one.pick] || [], kids = [el('b', '', tr('加進去會變這樣', 'If you add it'))];
      if (!slot) { const o = el('div', 'tr-opts'); opts.forEach((p, i) => { const b = btn('', p.length > 1 ? tr(`分 ${p.length} 段：`, `${p.length} pieces: `) + p.map(x => WD(x.day) + ' ' + hm(x.start)).join(tr('、', ', ')) : `${WD(p[0].day)} ${hm(p[0].start)}–${hm(p[0].start + p[0].minutes)}`, () => { one.pick = i; draw(); }); b.setAttribute('aria-pressed', String(i === one.pick)); o.append(b); }); if (opts.length) kids.push(o); }
      kids.push(facts(t, extraTasks(), at1)); panel.replaceChildren(...kids); put.disabled = !at1.length || weekOf() < 0; put.className = put.disabled ? 'btn' : 'btn primary'; keep.className = put.disabled ? 'btn primary' : 'btn';
    };
    const put = btn('btn primary', tr('排進時間表', 'Put it in'), () => ready(t, () => { items = [t]; finish({ put: opts[one.pick] || [], slot }); })), keep = btn('btn', tr('只放清單', 'List only'), () => ready(t, () => { items = [t]; finish(null); }));
    act.replaceChildren(btn('btn', tr('取消', 'Cancel'), () => dlg.close()), keep, put); body.replaceChildren(side(fields(t, () => { err(); draw(); })), panel); dlg.classList.add('tr-wide'); draw(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; if (!s) body.querySelector('.tr-name').focus(); else body.querySelector('.tr-pad button').focus();
  }
  function showEdit(x) {
    const t = { ...x, minutes: x.minutes || 30, dueTime: x.dueTime || '', knownDue: true, knownMin: true }; one = { t, pick: 0 }; $('trTitle').textContent = tr('編輯任務', 'Change task'); dlg.querySelector('.tr-steps').hidden = true; err();
    const panel = el('div', 'tr-panel'), draw = () => { const left2 = need(t), opts = left2 ? choices(t) : []; one.put = opts[0] || []; panel.replaceChildren(el('b', '', planned(t) ? tr(`這週已經排了 ${hours(planned(t))}`, `${hours(planned(t))} already in this week`) : tr('還沒排進時間表', 'Not in the timetable yet')), facts(t, extraTasks(), one.put)); more.hidden = !one.put.length; };
    const keep = put => ready(t, () => { items = [t]; finish(put ? { put } : null); }), more = btn('btn', tr('儲存並排進時間表', 'Save and put it in'), () => keep(one.put));
    act.replaceChildren(btn('btn', tr('取消', 'Cancel'), () => { one = null; dlg.close(); }), more, btn('btn primary', tr('儲存', 'Save'), () => keep(null))); body.replaceChildren(side(fields(t, () => { err(); draw(); })), panel); dlg.classList.add('tr-wide'); draw(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
  }
  // quick add: something with its own clock time still goes straight in; anything else opens the card with what you typed filled in
  document.addEventListener('submit', e => { if (e.target.id !== 'quickAdd') return; const v = $('qa').value.trim(); if (!v) return; const q = parseQuick(v); if (!q.title || (q.time != null && !q.before)) return; e.preventDefault(); e.stopImmediatePropagation(); $('qa').value = ''; showOne(v); }, true);
  // an empty spot in the timetable: the ready-made blocks as before, and a way in for something new
  if (typeof pickDlg !== 'undefined' && $('pickList')) { const b = btn('btn primary', tr('＋ 加一件新的事', '＋ Something new'), () => { const a = pickAt; pickDlg.close(); showOne('', a && { ...a }); }); b.id = 'trPick'; $('pickList').before(b); }

  /* ---------- a whole list, in four steps ---------- */
  const NAMES = [tr('全部寫下來', 'Write it all down'), tr('一件一件想', 'One at a time'), tr('看放不放得下', 'Does it fit?'), tr('排進時間表', 'Into the week')];
  const go = n => { step = n; err(); dlg.classList.remove('tr-wide'); $('trTitle').textContent = tr('整理待辦', 'Sort my list'); const ol = dlg.querySelector('.tr-steps'); ol.hidden = false; ol.replaceChildren(...NAMES.map((x, i) => { const li = el('li', i === step ? 'on' : i < step ? 'ok' : '', (i + 1) + ' ' + x); if (i === step) li.setAttribute('aria-current', 'step'); return li; })); [dump, ask, fit, place][step](); dlg.scrollTop = 0; };
  const fresh = () => state.tasks.filter(t => !t.done && t.imp === undefined && (t.showFrom || '') <= D(31));
  function showList() {
    if (!state.config && !state.tasksLoaded) { toast(tr('資料還在載入，等幾秒再試一次。', 'Still loading your data. Try again in a few seconds.')); return; }
    if (one) { one = null; items = []; step = 0; } if (!dlg.open) dlg.showModal(); go(items.length ? step : 0);
  }
  const later = () => btn('btn', tr('先離開', 'Leave for now'), () => dlg.close());
  function dump() {
    const ta = el('textarea'); ta.id = 'trText'; ta.placeholder = tr('一行一件，例如：\n數學習作 1小時\n報告 明天\n小論文', 'One thing per line, for example:\nMaths workbook 1h\nReport\nEssay'); ta.value = text; ta.oninput = () => { text = ta.value; };
    const n = fresh().length; body.replaceChildren(el('p', '', tr('先不用管順序，把腦袋裡的事全部寫下來。', 'Never mind the order yet: write down everything on your mind.')), ta);
    if (n) { const l = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = old; c.onchange = () => { old = c.checked; }; l.append(c, tr(`連同清單裡 ${n} 件還沒分過輕重的一起整理`, `Include ${n} tasks already on the list that have not been sorted`)); body.append(l); }
    act.replaceChildren(later(), btn('btn primary', tr('下一步', 'Next'), () => {
      const lines = text.split(/\n+/).map(s => s.replace(/^\s*(?:[-*・•]|\(?\d{1,2}\s*[.、,)）:：])\s*/, '').trim()).filter(Boolean).slice(0, 60); items = lines.map(make);
      if (old) for (const t of fresh()) items.push({ ...t, minutes: t.minutes || 30, dueTime: t.dueTime || '', knownDue: true, knownMin: true });
      if (!items.length) return err(tr('先寫至少一件事。', 'Write down at least one thing.')); cur = 0; go(1);
    })); ta.focus();
  }
  const mix = () => [...items, ...state.tasks.filter(t => !t.done && !items.some(i => i.id === t.id) && (t.showFrom || '') <= D(7) && (t.imp !== undefined || t.due))].filter(t => quad(t) !== 4);
  function ask() {
    const t = items[cur], panel = el('div', 'tr-panel'), draw = () => panel.replaceChildren(el('b', '', tr('加進去會變這樣', 'If you add it')), facts(t, extraTasks().filter(x => !items.includes(x) || items.indexOf(x) < cur), build(mix().filter(x => !items.includes(x) || items.indexOf(x) <= cur), swap).put));
    body.replaceChildren(side([el('div', 'tr-count', tr(`第 ${cur + 1} 件，共 ${items.length} 件`, `${cur + 1} of ${items.length}`)), ...fields(t, () => { err(); draw(); })]), panel); dlg.classList.add('tr-wide'); draw();
    act.replaceChildren(btn('btn', tr('上一步', 'Back'), () => { if (cur) { cur--; go(1); } else go(0); }), btn('btn', t.isNew ? tr('不做了', 'Drop it') : tr('先跳過', 'Skip'), () => { items.splice(cur, 1); if (!items.length) return go(0); if (cur >= items.length) return go(2); go(1); }),
      btn('btn primary', cur + 1 < items.length ? tr('下一件', 'Next') : tr('看結果', 'See the result'), () => ready(t, () => { if (cur + 1 < items.length) { cur++; go(1); } else go(2); })));
  }
  const row = (t, sub, tools) => { const r = el('div', 'tr-item'), s = el('span', '', t.title), o = el('div', 'tr-opts'); s.append(el('small', '', sub)); o.append(...tools); r.append(s, o); return r; };
  function fit() {
    const r = build(mix(), swap), all = [...items].sort(order), short = r.miss.filter(m => dueMin(m.t) < 7 * 1440), over = short.reduce((a, m) => a + m.rest, 0);
    body.replaceChildren(el('p', 'tr-sum' + (over ? ' tr-over' : ''), over ? tr(`老實說，放不下：到期前還差 ${hours(over)}（${short.map(m => m.t.title + ' ' + hours(m.rest)).join('、')}）。可以把時間改小（先做到能交）、延後，或拿掉幾件。`, `Honestly, it does not fit: ${hours(over)} short before the due dates (${short.map(m => m.t.title + ' ' + hours(m.rest)).join(', ')}). Make something smaller, later, or drop it.`) : tr('放得下。這週要好的事，到期前都有空檔。', 'It fits: everything due this week has time before its date.')));
    const l = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = swap; c.onchange = () => { swap = c.checked; fit(); }; l.append(c, tr('可以換掉時間表裡的一般讀書方塊（休息和睡覺不動）', 'May replace ordinary study blocks in the timetable (rest and sleep stay)')); body.append(l);
    for (const [k, ...label] of LANES) { const g = all.filter(t => lane(t) === k); if (!g.length) continue; const box = el('div', 'tr-list'); const hd = el('div', 'tr-lane tr-' + k, label[0]); hd.append(el('small', '', label[1])); box.append(hd); for (const t of g) { const i = el('input'); i.type = 'number'; i.min = 5; i.max = 900; i.step = 5; i.value = t.minutes; i.setAttribute('aria-label', tr('幾分鐘：', 'Minutes: ') + t.title); i.onchange = () => { t.minutes = Math.max(5, Math.min(900, Math.round(Number(i.value) || 5))); fit(); }; box.append(row(t, t.due ? left(t) : tr('有空再做', 'When there is time'), [i, ...(t.due ? [btn('', tr('延一天', '+1 day'), () => { t.due = ymd(addDays(new Date(t.due + 'T00:00:00'), 1)); fit(); })] : []), btn('', t.isNew ? tr('拿掉', 'Drop') : tr('先不管', 'Leave out'), () => { items = items.filter(x => x !== t); if (!items.length) return go(0); fit(); })])); } body.append(box); }
    act.replaceChildren(btn('btn', tr('上一步', 'Back'), () => { cur = items.length - 1; go(1); }), btn('btn', tr('只存清單', 'Save the list only'), () => finish(null)), btn('btn primary', tr('下一步', 'Next'), () => go(3)));
  }
  function place() {
    plan = weekOf() < 0 ? { put: [], miss: [] } : build(mix(), swap); const off = pushed(plan.put);
    body.replaceChildren(el('p', '', plan.put.length ? tr('這是建議的時間。不要的取消勾選，排進去之後也能拖曳調整。', 'These are suggested times. Untick what you do not want; you can still drag things afterwards.') : tr('這週沒有空檔可以排了，清單會先存起來。', 'No free time is left this week. The list will be saved.')));
    for (let d = 0; d < 7; d++) { const g = plan.put.filter(p => p.day === d).sort((a, b) => a.start - b.start); if (!g.length) continue; const box = el('div', 'tr-list'); box.append(el('div', 'tr-day', WD(d) + ' ' + md(ymd(addDays(state.monday, d))))); for (const p of g) { const l = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = p.on; c.onchange = () => { p.on = c.checked; }; l.append(c, hm(p.start) + '–' + hm(p.start + p.minutes) + '　' + p.t.title); box.append(l); } body.append(box); }
    if (off.length) body.append(el('p', 'hint', tr('會換掉：', 'Replaces: ') + off.map(b => `${WD(b.day)} ${b.start} ${b.name}`).join(tr('、', ', ')))); if (plan.miss.length) body.append(el('p', 'tr-sum', tr('這週排不進去，會留在清單：', 'No room this week, kept on the list: ') + plan.miss.map(m => m.t.title + ' ' + hours(m.rest)).join(tr('、', ', '))));
    act.replaceChildren(btn('btn', tr('上一步', 'Back'), () => go(2)), btn('btn primary', plan.put.length ? tr('排進時間表', 'Put it in') : tr('存清單', 'Save the list'), () => finish(plan)));
  }
  function finish(p) {
    const before = JSON.parse(JSON.stringify(state.week.blocks)), was = JSON.parse(JSON.stringify(state.tasks)), touched = [], now = new Date().toISOString(), store = t => { saveTask(t); touched.push(t.id); };
    for (const i of items) {
      let t = state.tasks.find(x => x.id === i.id); if (!t) { if (!i.isNew) continue; t = { id: i.id, showFrom: ymd(new Date()), done: false, createdAt: now }; state.tasks.push(t); }
      Object.assign(t, { title: i.title.trim(), minutes: i.minutes, due: i.due || '', cat: i.cat || 'study', imp: i.imp ?? 1 }); for (const k of ['urg', 'dueTime', 'first', 'bring', 'travel', 'after', 'repeat']) if (i[k]) t[k] = i[k]; else delete t[k]; store(t);
      if (i.who) { const due = i.due && i.due > D(1) ? ymd(addDays(new Date(i.due + 'T00:00:00'), -1)) : i.due ? D(0) : ''; const w = { id: uid(), title: tr(`先問 ${i.who}：${t.title}`, `Ask ${i.who}: ${t.title}`), minutes: 5, cat: t.cat, showFrom: ymd(new Date()), due, done: false, imp: 2, createdAt: now }; state.tasks.push(w); store(w); }
    }
    let n = 0; const put = p ? p.put.filter(x => x.on) : [];
    if (put.length) {
      const off = new Set(pushed(put).map(b => b.id)), by = new Map(); for (const x of put) by.set(x.t.id, [...(by.get(x.t.id) || []), x]); state.week.blocks = state.week.blocks.filter(b => !off.has(b.id));
      for (const [id, list] of by) { const t = state.tasks.find(x => x.id === id) || list[0].t, road = t.travel || 0; list.forEach((x, i) => {
        n++; const b = { id: uid(), day: x.day, start: hm(x.start), minutes: x.minutes, name: t.title + (list.length > 1 ? ` ${i + 1}/${list.length}` : '') + (t.bring ? tr(`（帶 ${t.bring}）`, ` (bring ${t.bring})`) : ''), cat: t.cat || 'study', done: false, ...(x.t.subject ? { subject: x.t.subject } : {}), ...(i === list.length - 1 ? { taskId: id } : { partOf: id }) }; state.week.blocks.push(b);
        if (road) for (const [s, nm] of [[x.start - road, tr('路程：去 ', 'Travel to ')], [x.start + x.minutes, tr('路程：回來 ', 'Travel back from ')]]) if (s >= START && s + road <= END) state.week.blocks.push({ id: uid(), day: x.day, start: hm(s), minutes: road, name: nm + t.title, cat: 'life', done: false });
        if (p.slot) ripple(x.day, b.id);
      }); }
      saveWeek();
    }
    const mon = ymd(state.monday), k = items.length, name = items[0].title, isOld = !items[0].isNew; items = []; text = ''; step = 0; one = null; render(); dispatchEvent(new CustomEvent('pace-added', { detail: { id: touched[0] } })); dlg.close(); if (n && k > 1) window.paceUI?.showView('calendar');
    toast(k > 1 ? tr(`整理好了：${k} 件${n ? '，排進 ' + n + ' 格' : ''}`, `Done: ${k} sorted${n ? ', ' + n + ' blocks placed' : ''}`) : n ? tr(`已排進「${name}」`, `Added “${name}”`) : isOld ? tr(`已儲存「${name}」`, `Saved “${name}”`) : tr(`已放進清單「${name}」`, `On the list: “${name}”`), () => {
      for (const id of touched) { const o = was.find(x => x.id === id), i = state.tasks.findIndex(x => x.id === id); if (o) { state.tasks[i] = o; saveTask(o); } else if (i >= 0) { state.tasks.splice(i, 1); if (state.db) queue(() => state.db.doc('tasks/' + id).delete()); } }
      if (n && ymd(state.monday) === mon) { state.week.blocks = before; saveWeek(); } render();
    });
  }

  /* ---------- fixed items, with the blocks instead of in 設定 ---------- */
  const blocks = $('palette')?.closest('.card'), fh = $('newFixed')?.closest('h3');
  if (blocks && fh) {
    const box = el('section', 'card'), h = el('h2', '', tr('固定行程 ', 'Fixed items ')), hint = fh.nextElementSibling, trash = $('fixTrash'), all2 = el('details'), list = el('div', 'tr-fixed'), sumF = el('summary'); box.id = 'trFixed'; h.append($('newFixed')); fh.remove(); all2.append(sumF, list);
    if (hint?.classList.contains('hint')) { hint.textContent = tr('每週固定的事（上課、補習、社團…），排其他事的時候會自動避開。只想取消這一週，就點時間表上的那一格。', 'Things at the same time every week (school, classes, clubs). Everything else is planned around them. To skip one week only, tap it in the timetable.'); } box.append(h, ...(hint ? [hint] : []), all2, ...(trash ? [trash] : [])); blocks.after(box); let key = '';
    const paintF = () => {
      const l = [...(state.config?.fixed || [])].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start)), k = JSON.stringify(l); if (k === key) return; key = k; sumF.textContent = tr(`看全部（${l.length}）`, `See all (${l.length})`); all2.hidden = !l.length;
      list.replaceChildren(...l.map(f => { const r = el('div'); r.append(el('b', '', WD(f.day)), el('time', '', f.start + '–' + f.end), el('span', '', f.name)); const b = btn('btn plain', tr('刪除', 'Delete'), () => { fixTarget = f; $('fixDel').click(); const m = $('delFixMsg'); if (m) m.textContent = m.textContent.replace('設定 → 固定行程', '任務 → 固定行程'); }); b.setAttribute('aria-label', tr('刪除 ', 'Delete ') + f.name); r.append(f.cat === 'school' ? el('i') : b); return r; }));
    };
    if ($('grid')) new MutationObserver(paintF).observe($('grid'), { childList: true }); paintF();
  }

  /* ---------- tasks and blocks on one page: done once on top, used again and again below ---------- */
  const page = $('paceTasksPanel'), old2 = $('paceBlocksPanel');
  if (page && old2 && blocks) {
    const shelf = el('section'), hd = el('header'), go2 = () => { shelf.scrollIntoView({ block: 'start', behavior: document.body.classList.contains('nofx') || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }; shelf.id = 'trShelf'; shelf.setAttribute('aria-labelledby', 'trShelfT');
    const t2 = el('h2', '', tr('可以重複用的', 'Used again and again')); t2.id = 'trShelfT'; hd.append(t2, el('p', '', tr('常做的事做成方塊，想用幾次就拖幾次進時間表。上面的任務做完就會消失，方塊不會。', 'Make blocks of things you do often and drag them into the timetable as many times as you like. A task above goes away when it is done; a block stays.')));
    shelf.append(hd, ...[old2.querySelector('.pace-category-filters'), blocks, $('trFixed')].filter(Boolean)); page.append(shelf); old2.querySelector('.pace-page-hint')?.remove();
    const jump = btn('btn', tr('方塊 ↓', 'Blocks ↓'), go2); jump.id = 'trJump'; h2.append(jump);
    document.querySelectorAll('[data-pace-nav="blocks"], [data-pace-dnav="blocks"]').forEach(b => b.remove());
    // anything that still asks for the old page lands on the blocks here
    const redirect = () => { if (document.body.dataset.paceView === 'blocks') { window.paceUI?.showView('tasks', { silent: true }); requestAnimationFrame(go2); } }; new MutationObserver(redirect).observe(document.body, { attributes: true, attributeFilter: ['data-pace-view'] }); redirect();
  }

  /* ---------- the side menu, in the order you use it ---------- */
  const nav = document.querySelector('.workspace-nav:not(.rail-utilities)');
  if (nav && nav.querySelector('.viewtabs') && $('toReport')) {
    const find = k => nav.querySelector('[data-pace-dnav="' + k + '"]'), label = t => el('div', 'nav-section-label', t), cd = [...nav.querySelectorAll('button')].find(b => /倒數日|Countdowns/.test(b.textContent)), tabs = nav.querySelector('.viewtabs'); nav.querySelectorAll('.nav-section-label').forEach(x => x.remove());
    const main = (...b) => { const d = el('div', 'nav-main'); d.append(...b.filter(Boolean)); return d; };
    const tk = find('tasks'), word = tk && [...tk.querySelectorAll('span')].find(x => /這週任務|Weekly tasks/.test(x.textContent)); if (word) word.textContent = tr('任務', 'Tasks');
    const more = el('details', 'nav-more'); more.append(el('summary', '', tr('其他', 'MORE'))); try { more.open = localStorage.getItem('pace-nav-more') !== '0'; } catch (e) { more.open = true; } more.addEventListener('toggle', () => { try { localStorage.setItem('pace-nav-more', more.open ? '1' : '0'); } catch (e) {} });
    const groups = find('groups') || find('coach'), review = el('div', 'viewtabs'); review.append($('toReport')); more.append(main(find('wishes'), groups, find('rewards')));
    nav.append(label(tr('今天', 'TODAY')), tabs, main(find('tasks'), find('focus')), label(tr('規劃', 'PLAN')), main(find('goals'), cd, find('blocks')), label(tr('回顧', 'LOOK BACK')), review, main(find('hours')), more);
    new MutationObserver(() => { if (!more.open && more.querySelector('[aria-current="page"]')) more.open = true; }).observe(document.body, { attributes: true, attributeFilter: ['data-pace-view'] });
  }
  setInterval(() => { if (document.hidden) return; try { $('tasks').querySelectorAll('.badge').forEach(b => { const t = state.tasks.find(x => x.id === b.closest('.task')?.querySelector('[data-tdone]')?.dataset.tdone); if (t && t.due && b.title.startsWith(t.due)) b.textContent = left(t); }); } catch (e) {} }, 60000);
  window.paceTriage = { showList, showOne, quad, left, build, gaps, odd }; renderTasks();
})();
