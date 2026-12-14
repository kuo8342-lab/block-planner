/* C-only controls around the existing focus timer; no new fields in planner-focus. */
(() => {
  'use strict';
  const clock = window.paceFocusClock;
  const box = document.getElementById('wFocus');
  const actions = box?.querySelector('.acts');
  if (!clock || !actions || document.getElementById('fPause')) return;
  const button = document.createElement('button');
  button.id = 'fPause'; button.type = 'button'; button.className = 'btn';
  actions.prepend(button);
  const en = () => window.paceLang?.() === 'en';
  const el = id => document.getElementById(id);
  const originalRender = renderFocus;
  let lastSession = null, remoteRender = 0;

  function updateControl() {
    if (!focus) {
      button.hidden = true;
      delete box.dataset.paused;
      // finishFocus computes actual minutes before it renders the empty timer.
      // Another tab must not clear the record while the originating tab computes.
      if (!remoteRender && lastSession) clock.clear(lastSession);
      return;
    }
    lastSession = { start: focus.start };
    const paused = !!clock.read(focus);
    button.hidden = false;
    button.textContent = paused ? (en() ? 'Resume' : '繼續') : (en() ? 'Pause' : '暫停');
    button.setAttribute('aria-pressed', String(paused));
    button.setAttribute('aria-label', paused ? (en() ? 'Resume timer' : '繼續計時') : (en() ? 'Pause timer' : '暫停計時'));
    button.title = paused ? (en() ? 'Paused time does not count toward focus time' : '暫停時間不計入實際專注時間') : (en() ? 'Pause the current work or break timer' : '暫停目前的專注或休息計時');
    box.dataset.paused = String(paused);
    // The original skip handler uses wall time. Resume before using it.
    const skip = el('fSkip');
    if (skip) { skip.disabled = paused; skip.title = paused ? (en() ? 'Resume before skipping the break' : '請先繼續計時，再略過休息') : ''; }
    if (!paused) return;
    const brk = focus.phase === 'break', split = focus.mode !== 'single';
    const rounds = focus.plan ? focus.plan.length : split ? Math.ceil(focus.total / focus.work) : 1;
    const workMs = focusWorkMs(focus), doneMin = Math.floor(workMs / 60000), totalMin = Math.round(focus.total / 60000);
    el('fLbl').textContent = en() ? (brk ? 'Break paused' : 'Focus paused') : (brk ? '休息已暫停' : '專注已暫停');
    el('fRound').textContent = en()
      ? (split ? `Round ${focus.round} / ${rounds} · Paused` : 'Single session · Paused')
      : (split ? `第 ${focus.round} / ${rounds} 輪・已暫停` : '不分割・已暫停');
    el('fAll').textContent = en()
      ? `Overall ${doneMin} / ${totalMin} min (${Math.min(100, Math.round(workMs / focus.total * 100))}%) · Paused time is excluded`
      : `整體進度 ${doneMin} / ${totalMin} 分鐘（${Math.min(100, Math.round(workMs / focus.total * 100))}%）・暫停時間不計入`;
    el('focusPill').textContent = `${en() ? 'Paused' : '已暫停'} ${el('fTime').textContent}`;
  }

  /* the desktop sticky note shows the running timer too: put its state in the synced docs as live/focus whenever it
     changes (start, next round, pause, resume, skip, stop). The note counts down by itself from these times. */
  let liveSig = null;
  function publishLive(force) {
    const paused = focus ? clock.read(focus) : null;
    const sig = focus ? JSON.stringify([focus.start, focus.segStart, focus.segEnd, focus.phase, focus.round, paused && paused.at]) : '';
    if (!force && sig === liveSig) return;
    if (!force && liveSig === null && !focus) { liveSig = sig; return; }   // nothing running when the page opened: no write
    if (!window.paceLive || !window.paceSync?.user?.()) return;
    liveSig = sig;
    window.paceLive.focus(focus ? { id: focus.id ?? null, week: focus.week, taskId: focus.taskId ?? null, name: focus.name, mode: focus.mode, phase: focus.phase, round: focus.round, total: focus.total, work: focus.work, brk: focus.brk,
      doneMs: focus.doneMs, start: focus.start, segStart: focus.segStart, segEnd: focus.segEnd, end: focus.end, plan: focus.plan || null, paused: paused ? paused.at : null } : null);
  }
  window.paceSync?.onUser?.(u => { if (u && focus) publishLive(true); });
  // a timer started, paused or ended on the desktop note: take it over here (the note already recorded the minutes when it ended one)
  window.paceLive?.onAdopt?.(f => {
    if (!f) {
      if (!focus) return;
      const old = focus; focus = null; clock.clear(old); storeFocus(); liveSig = ''; lastSession = null;
      originalRender(); updateControl(); try { renderWidget(); } catch (_) {}
      return;
    }
    focus = normFocus({ id: f.id ?? null, week: f.week, name: f.name, start: f.start, mode: f.mode, total: f.total, work: f.work, brk: f.brk, round: f.round, phase: f.phase,
      segStart: f.segStart, segEnd: f.segEnd, doneMs: f.doneMs || 0, end: f.end, ...(f.plan ? { plan: f.plan } : {}), ...(f.taskId ? { taskId: f.taskId } : {}) });
    try { if (f.paused) localStorage.setItem(clock.key, JSON.stringify({ start: f.start, at: f.paused })); else localStorage.removeItem(clock.key); } catch (_) {}
    storeFocus();
    const p = clock.read(focus); liveSig = JSON.stringify([focus.start, focus.segStart, focus.segEnd, focus.phase, focus.round, p && p.at]);
    renderFocus(); try { renderWidget(); } catch (_) {}
  });

  renderFocus = function (...args) {
    if (focus) lastSession = { start: focus.start };
    const result = originalRender.apply(this, args);
    updateControl();
    try { publishLive(false); } catch (_) {}
    return result;
  };

  function savedTimerMatches(f) {
    try {
      const saved = JSON.parse(localStorage.getItem(FOCUS_KEY) || 'null');
      return saved && saved.start === f.start && saved.segStart === f.segStart && saved.segEnd === f.segEnd && saved.end === f.end;
    } catch (_) { return false; }
  }

  button.addEventListener('click', () => {
    // Settle an elapsed segment before freezing it at the current instant.
    renderFocus();
    if (!focus) return;
    const paused = clock.read(focus);
    if (!paused) {
      storeFocus();
      if (!savedTimerMatches(focus) || !clock.pause(focus)) {
        toast(en() ? 'Unable to save a pause. The timer is still running.' : '無法儲存暫停狀態，計時仍在進行。');
        return;
      }
    } else {
      const duration = Math.max(0, Date.now() - paused.at), previous = {};
      for (const key of ['start', 'segStart', 'segEnd', 'end']) {
        previous[key] = focus[key];
        if (Number.isFinite(focus[key])) focus[key] += duration;
      }
      // Publish shifted deadlines before removing the old pause signature.
      storeFocus();
      if (!savedTimerMatches(focus)) {
        Object.assign(focus, previous);
        toast(en() ? 'Unable to save the timer. It is still paused.' : '無法儲存計時狀態，目前仍維持暫停。');
        return;
      }
      clock.clear(paused);
    }
    renderFocus();
  });

  function sameSession(a, b) {
    return a && b && ['id', 'taskId', 'week', 'name', 'mode', 'total'].every(key => a[key] === b[key]);
  }
  window.addEventListener('storage', event => {
    if (event.key !== clock.key && event.key !== FOCUS_KEY) return;
    if (event.key === FOCUS_KEY) {
      try {
        const before = JSON.parse(event.oldValue || 'null'), after = JSON.parse(event.newValue || 'null');
        // Only synchronize a timer already open in this tab; do not import a new session.
        if (!focus || !before || focus.start !== before.start || (after && !sameSession(focus, after))) return;
        focus = after ? normFocus(after) : null;
      } catch (_) { return; }
    }
    remoteRender++;
    try { renderFocus(); } finally { remoteRender--; }
  });
  renderFocus();
})();
