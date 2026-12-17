/* 步調 Pace: optional sign-in and cloud sync (Firebase Auth + Cloud Firestore).
   Every local document is mirrored to users/{uid}/docs/{path with / → ~} as { p, t, d, del }.
   The copy with the newer t wins; deletions are kept as del:true so other devices see them.
   Without window.PACE_FIREBASE (no project set up yet) this does nothing and shows nothing. */
(() => {
  const CFG = window.PACE_FIREBASE;
  if (!CFG || !window.paceStore) return;
  const V = '12.19.0', CDN = 'https://www.gstatic.com/firebasejs/' + V + '/';
  const $ = id => document.getElementById(id);

  /* ---------- settings section ---------- */
  const privacyHead = [...document.querySelectorAll('#skinDlg .set-h')].find(h => h.textContent.startsWith('資料與隱私'));
  const box = document.createElement('div');
  box.innerHTML = '<h3 class="set-h">同步（登入帳號）</h3>' +
    '<p class="hint" style="margin:0">登入後，手機、電腦和 App 會自動同步同一份資料。不登入也能用，資料只存在這台裝置。登入後，資料會存到 Google Firebase 雲端（台灣彰化機房）；加入群組後，群組裡的人看得到你選擇分享的部分。這台裝置的提醒設定不會上傳。</p>' +
    '<div id="syncOut">' +
      '<label class="check"><input type="checkbox" id="syncAge"> 我年滿 13 歲；未滿 18 歲，我已經讓家長或老師知道我在用。（註冊和用 Google 登入前要勾）</label>' +
      '<p class="hint" style="margin:0">資料怎麼用、怎麼刪，請看<a href="privacy.html" target="_blank" rel="noopener">隱私權政策</a>。</p>' +
      '<button class="btn primary" type="button" id="syncGoogle">用 Google 帳號登入</button>' +
      '<details class="sync-mail"><summary>用 Email 登入</summary><div class="sync-form">' +
        '<label>Email<input id="syncEmail" type="email" autocomplete="email"></label>' +
        '<label>密碼（至少 6 個字）<input id="syncPass" type="password" autocomplete="current-password"></label>' +
        '<div class="sync-acts"><button class="btn primary" type="button" id="syncIn">登入</button><button class="btn" type="button" id="syncUp">註冊新帳號</button><button class="btn plain" type="button" id="syncReset">忘記密碼</button></div>' +
      '</div></details>' +
    '</div>' +
    '<div id="syncInBox" hidden><p style="margin:0">已登入：<b id="syncWho"></b></p>' +
      '<div class="sync-acts"><button class="btn" type="button" id="syncOutBtn">登出</button><button class="btn danger" type="button" id="syncWipe">刪除雲端資料</button><button class="btn danger" type="button" id="syncDelAcct">刪除帳號和所有資料</button></div>' +
      '<div id="widgetLinkBox" hidden><button class="btn" type="button" id="widgetLink">連結 Android 桌面小工具</button>' +
      '<p class="hint" style="margin:0">按一下，桌面的「步調・今天」小工具就會顯示你今天的方塊，還能直接開始專注、暫停、完成，按 ＋ 記下想到的事。不用開 App，大約每 5 分鐘自動更新，點 ↻ 會立刻更新。只會連結這支手機。（App 1.5.0 起）</p></div>' +
      '<div id="noteLinkBox" hidden><button class="btn" type="button" id="noteLink">連結電腦桌面便利貼</button>' +
      '<p class="hint" style="margin:0">還沒安裝？到選單的「便利貼」頁按「安裝桌面便利貼」。已經裝好的話，按這顆按鈕，桌面的便利貼幾秒內就會自己連上。</p></div></div>' +
    '<p class="hint" id="syncMsg" aria-live="polite" style="margin:0"></p>';
  privacyHead.before(...box.childNodes);
  const msg = t => { $('syncMsg').textContent = t; };
  const status = $('status');

  /* ---------- firebase, loaded only when needed ---------- */
  let fb = null;
  async function load() {
    if (fb) return fb;
    const [app, auth, fs] = await Promise.all(['firebase-app', 'firebase-auth', 'firebase-firestore'].map(n => import(CDN + n + '.js')));
    const a = app.initializeApp(CFG);
    let db;
    try { db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache() }); } catch (e) { db = fs.getFirestore(a); }
    const au = auth.getAuth(a);
    if (CFG.emulator) { auth.connectAuthEmulator(au, 'http://127.0.0.1:9099', { disableWarnings: true }); fs.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
    fb = { auth, fs, au, db };
    auth.onAuthStateChanged(au, u => u ? start(u) : stop());
    return fb;
  }
  const signedBefore = () => { try { return localStorage.getItem('pace-sync-on') === '1'; } catch (e) { return false; } };
  const remember = on => { try { on ? localStorage.setItem('pace-sync-on', '1') : localStorage.removeItem('pace-sync-on'); } catch (e) {} };
  if (signedBefore()) load().catch(() => { msg('連不上同步服務，資料先存在這台裝置。'); markSynced(); });

  /* ---------- sync ---------- */
  let unsub = null, unhook = null, user = null, synced = false;
  // the cloud copy has arrived (or there is no account): until then the page shows this device's copy, which may be the starter one
  const markSynced = () => { if (synced) return; synced = true; dispatchEvent(new Event('pace-synced')); };
  const userHooks = [];   // c-group.js listens for sign-in and sign-out
  window.paceSync = { ready: () => synced || !signedBefore(), load: () => load(), fb: () => fb, user: () => user, onUser: f => { userHooks.push(f); if (user) f(user); } };
  const idOf = p => p.split('/').join('~');
  function start(u) {
    user = u; remember(true); userHooks.forEach(f => f(u));
    $('syncOut').hidden = true; $('syncInBox').hidden = false; $('syncWho').textContent = u.email || u.displayName || '已登入';
    const { fs, db } = fb, col = fs.collection(db, 'users', u.uid, 'docs');
    const push = (p, d, t) => fs.setDoc(fs.doc(col, idOf(p)), { p, t, d: d ?? null, del: d == null }).catch(() => msg('有些變更還沒上傳，連上網路後會自動補傳。'));
    const unhookWrite = paceStore.onWrite(push), unhookLive = paceStore.onWrite(() => live.touch());
    unhook = () => { unhookWrite(); unhookLive(); };
    live.touch();
    let first = true;
    unsub = fs.onSnapshot(col, snap => {
      const seen = new Set();
      for (const ch of snap.docChanges()) {
        if (ch.type === 'removed') continue;
        const r = ch.doc.data(); if (!r || !r.p) continue;
        if (r.p === 'live/state') { live.remote(r.d); continue; }   // live/ is between this page and the desktop note, not part of the plan
        if (r.p.startsWith('live/')) continue;
        seen.add(r.p);
        const mine = paceStore.read(r.p);
        if (r.t > mine.t || mine.t === 0) paceStore.apply(r.p, r.del ? null : r.d, r.t);   // t 0 = never edited here (e.g. the starter settings)
        else if (r.t < mine.t) push(r.p, mine.d, mine.t);
      }
      if (first) {   // things only this device has go up once, right after signing in
        first = false;
        for (const p of paceStore.paths()) if (!snap.docs.some(d => d.data().p === p)) { const m = paceStore.read(p); if (m.d != null) push(p, m.d, m.t || 1); }
        msg('同步完成，之後的變更會自動同步。');
        markSynced();
      }
      if (status) status.textContent = snap.metadata.hasPendingWrites ? '同步中…' : '已同步';
    }, () => { msg('同步中斷了，請重新登入。'); markSynced(); });
  }
  /* ---------- live/state: tells the desktop sticky note that this page is open and when something changed, plus the running
     focus timer. While it is fresh the note checks every 10 seconds instead of every minute. */
  const live = (() => {
    let changed = Date.now(), timer = 0, beat = 0, lastRev = 0, adopt = null;
    const me = Math.random().toString(36).slice(2, 10);   // this open page, so another page or the phone can tell its own timer writes from ours
    const ref = () => fb.fs.doc(fb.fs.collection(fb.db, 'users', user.uid, 'docs'), 'live~state');
    // each writer replaces only its own fields, so the page's heartbeat never undoes a timer the note just changed
    const put = (d, fields) => { if (!fb || !user) return; try { fb.fs.setDoc(ref(), { p: 'live/state', t: Date.now(), del: false, d }, { mergeFields: ['p', 't', 'del', ...fields.map(k => 'd.' + k)] }).catch(() => {}); } catch (e) {} };
    const write = () => {
      clearTimeout(timer); timer = 0;
      const now = Date.now(), pomo = typeof pomoPrefs === 'function' ? pomoPrefs() : null;
      put({ changed, openUntil: document.hidden ? 0 : now + 150000, pomo, noteVer: window.PACE_NOTE_VERSION || '' }, ['changed', 'openUntil', 'pomo', 'noteVer']);   // noteVer: an older desktop note updates itself
    };
    const soon = ms => { if (!timer) timer = setTimeout(write, ms); };
    if (!beat) beat = setInterval(() => { if (!document.hidden) write(); }, 60000);
    document.addEventListener('visibilitychange', () => soon(500));
    return {
      touch: () => { changed = Date.now(); soon(1500); },
      focus: d => { const now = Date.now(); lastRev = now; put({ focus: d, focusBy: 'web', focusFrom: me, focusRev: now }, ['focus', 'focusBy', 'focusFrom', 'focusRev']); },
      // the desktop note, the phone or another open page started, paused or ended a timer: this page takes it over
      remote: d => { if (d && (d.focusBy === 'note' || (d.focusBy === 'web' && d.focusFrom && d.focusFrom !== me)) && Number(d.focusRev) > lastRev) { lastRev = Number(d.focusRev); try { adopt && adopt(d.focus || null); } catch (e) {} } },
      onAdopt: fn => { adopt = fn; }
    };
  })();
  window.paceLive = live;

  function stop() {
    markSynced();
    unsub?.(); unhook?.(); unsub = unhook = null; user = null; userHooks.forEach(f => f(null));
    $('syncOut').hidden = false; $('syncInBox').hidden = true;
  }

  /* ---------- Android home-screen widget: hand this sign-in to the app so its widget can read today's blocks ---------- */
  const isAndroid = /Android/.test(navigator.userAgent);
  $('widgetLinkBox').hidden = !isAndroid;
  // an intent: address names the package, so only the 步調 app can receive the sign-in token
  const toApp = extras => { location.href = 'intent://link#Intent;scheme=pacewidget;package=app.pace.planner;' + Object.entries(extras).map(([k, v]) => 'S.' + k + '=' + encodeURIComponent(v)).join(';') + ';end'; };
  const linked = on => { try { on ? localStorage.setItem('pace-widget-linked', '1') : localStorage.removeItem('pace-widget-linked'); } catch (e) {} };
  $('widgetLink').addEventListener('click', () => {
    if (!user) return;
    toApp({ rt: user.refreshToken, uid: user.uid, lang: window.paceLang?.() || 'zh' });
    linked(true); msg('已送到 App。如果沒有反應，請先安裝最新版的 Android App（設定 → 安裝 App）。');
  });
  /* ---------- Windows desktop note (pace-note.ps1): it has no browser, so the sign-in goes over as a code in the clipboard ---------- */
  const onWindows = /Windows/.test(navigator.userAgent) && !matchMedia('(pointer: coarse)').matches;
  $('noteLinkBox').hidden = !onWindows;
  // the code is this sign-in; the note reads it from the clipboard, links itself and clears the clipboard
  const copyNoteCode = async () => { if (!user) return false; try { await navigator.clipboard.writeText('pace-note:' + btoa(JSON.stringify({ rt: user.refreshToken, uid: user.uid }))); return true; } catch (e) { return false; } };
  $('noteLink').addEventListener('click', async () => { if (!user) return; msg(await copyNoteCode() ? '已送出連結，桌面的便利貼幾秒內就會出現你的行程。' : '複製不了連結碼，請換用 Chrome 或 Edge 再試一次。'); });
  /* install card under the sticky note page: one button downloads the installer and hands over the sign-in */
  if (onWindows && $('widget')) {
    const card = document.createElement('div'); card.id = 'noteInstall'; card.className = 'note-install';
    card.innerHTML = '<h2>把便利貼放到電腦桌面</h2>' +
      '<p class="ni-lead">桌面便利貼會一直貼在 Windows 桌面上，不用開瀏覽器，每 5 分鐘自動同步。</p>' +
      '<div class="ni-acts"><button class="btn primary" type="button" id="noteInstallBtn">安裝桌面便利貼</button><button class="btn" type="button" id="noteRelink">連結桌面便利貼</button><button class="btn" type="button" id="noteSignIn">先登入同步</button></div>' +
      '<p class="hint" id="noteInstallMsg" aria-live="polite"></p>' +
      '<ol class="ni-steps" id="noteSteps" hidden><li>打開剛下載的「安裝步調便利貼」（在瀏覽器的下載清單或「下載」資料夾）。</li>' +
      '<li>瀏覽器或 Windows 如果跳出警告，選「保留」，或按「其他資訊 → 仍要執行」。這是因為它是新的小程式。</li>' +
      '<li>等幾秒，便利貼出現在桌面右上角，而且已經連好你的帳號。</li></ol>' +
      '<a id="noteSetupFile" href="note/setup.cmd" download="安裝步調便利貼.cmd" hidden></a>';
    $('widget').after(card);
    const say = t => { $('noteInstallMsg').textContent = t; };
    const paint = () => { const on = !!user; $('noteInstallBtn').hidden = !on; $('noteRelink').hidden = !on; $('noteSignIn').hidden = on; if (!on) { $('noteSteps').hidden = true; say('要先登入同步帳號，桌面便利貼才讀得到你的計畫。'); } else if ($('noteSteps').hidden) say(''); };
    userHooks.push(paint); paint();
    $('noteInstallBtn').addEventListener('click', async () => {
      const ok = await copyNoteCode();
      $('noteSetupFile').click(); $('noteSteps').hidden = false;
      say(ok ? '安裝檔下載好了，照下面三步做。' : '安裝檔下載好了。裝好之後，請回來按一次「連結桌面便利貼」。');
    });
    $('noteRelink').addEventListener('click', async () => { say(await copyNoteCode() ? '已送出連結，桌面的便利貼幾秒內就會出現你的行程。' : '複製不了連結碼，請換用 Chrome 或 Edge 再試一次。'); });
    $('noteSignIn').addEventListener('click', () => { $('skinBtn')?.click(); setTimeout(() => $('syncGoogle')?.scrollIntoView({ block: 'center' }), 300); });
    const css = document.createElement('style');
    css.textContent = '.note-install{display:none;width:100%;box-sizing:border-box;max-width:min(440px,100%);margin:18px auto 24px;padding:16px 18px;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--ink,inherit);flex-direction:column;gap:10px}' +
      'body.w .note-install{display:flex}.note-install h2{margin:0;font-size:1rem}.note-install p{margin:0}.note-install .ni-lead{font-size:.9rem}' +
      '.note-install .ni-acts{display:flex;flex-wrap:wrap;gap:8px}.note-install .ni-steps{margin:0;padding-left:1.3em;display:flex;flex-direction:column;gap:6px;font-size:.9rem}';
    document.head.append(css);
  }
  const unlinkWidget = () => { try { if (isAndroid && localStorage.getItem('pace-widget-linked') === '1') { linked(false); toApp({ rt: '', uid: '' }); } } catch (e) {} };

  /* ---------- buttons ---------- */
  const errText = e => ({
    'auth/invalid-email': 'Email 格式不對。', 'auth/missing-password': '請輸入密碼。', 'auth/weak-password': '密碼至少要 6 個字。',
    'auth/email-already-in-use': '這個 Email 已經註冊過了，請直接登入。', 'auth/invalid-credential': 'Email 或密碼不對。', 'auth/wrong-password': 'Email 或密碼不對。',
    'auth/user-not-found': '找不到這個帳號，要先註冊。', 'auth/too-many-requests': '嘗試太多次了，請稍後再試。', 'auth/network-request-failed': '連不上網路，請稍後再試。',
    'auth/popup-closed-by-user': '登入視窗被關掉了。', 'auth/cancelled-popup-request': '', 'auth/unauthorized-domain': '這個網址還沒加到 Firebase 的授權網域。'
  })[e?.code] ?? ('登入失敗：' + (e?.code || e?.message || e));
  const run = f => async () => { msg('處理中…'); try { await load(); await f(); } catch (e) { msg(errText(e)); } };
  const ageOk = () => { if ($('syncAge').checked) return true; msg('請先勾選「我年滿 13 歲；未滿 18 歲，我已經讓家長或老師知道」。'); return false; };
  $('syncGoogle').addEventListener('click', run(async () => {
    if (!ageOk()) return;
    const { auth, au } = fb, p = new auth.GoogleAuthProvider();
    try { await auth.signInWithPopup(au, p); msg(''); }
    catch (e) { if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e?.code)) { remember(true); await auth.signInWithRedirect(au, p); } else throw e; }
  }));
  const creds = () => [$('syncEmail').value.trim(), $('syncPass').value];
  $('syncIn').addEventListener('click', run(async () => { await fb.auth.signInWithEmailAndPassword(fb.au, ...creds()); msg(''); }));
  $('syncUp').addEventListener('click', run(async () => { if (!ageOk()) return; await fb.auth.createUserWithEmailAndPassword(fb.au, ...creds()); msg('註冊完成，已登入。'); }));
  $('syncReset').addEventListener('click', run(async () => { await fb.auth.sendPasswordResetEmail(fb.au, creds()[0]); msg('已寄出重設密碼的信，請去收信。'); }));
  $('syncOutBtn').addEventListener('click', run(async () => { await fb.auth.signOut(fb.au); remember(false); msg('已登出。資料還留在這台裝置，但不會再同步。'); unlinkWidget(); }));
  /* delete the account itself: group data first (chat, 搞定, plan, numbers, membership), then my synced documents, then the login */
  $('syncDelAcct').addEventListener('click', run(async () => {
    if (!user || !confirm('要刪除帳號嗎？雲端上的資料、你在群組裡的計畫、數字和說過的話都會刪掉，帳號也會消失，而且不能復原。這台裝置上的資料會保留。')) { msg(''); return; }
    if (!confirm('再確認一次：真的要刪除帳號和所有雲端資料嗎？')) { msg(''); return; }
    const { fs, db } = fb;
    try {
      if (window.paceGroupLeaveAll) await window.paceGroupLeaveAll();
      const docs = (await fs.getDocs(fs.collection(db, 'users', user.uid, 'docs'))).docs;
      for (let i = 0; i < docs.length; i += 400) { const b = fs.writeBatch(db); docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
      await fb.auth.deleteUser(fb.au.currentUser);
    } catch (e) {
      if (e?.code === 'auth/requires-recent-login') { msg('為了安全，請先登出、重新登入，再按一次「刪除帳號和所有資料」。群組和雲端資料已經刪掉了。'); return; }
      throw e;
    }
    remember(false); msg('帳號和雲端資料都已刪除。這台裝置上的資料還在。'); unlinkWidget();
  }));
  $('syncWipe').addEventListener('click', run(async () => {
    if (!user || !confirm('要刪除雲端上的所有資料嗎？包含你在群組裡的計畫、數字和說過的話，也會退出所有群組。這台裝置上的資料會保留，並且登出。')) { msg(''); return; }
    if (window.paceGroupLeaveAll) await window.paceGroupLeaveAll();   // c-group.js: my chat, 搞定, plan and numbers, then my membership
    const { fs, db } = fb, col = fs.collection(db, 'users', user.uid, 'docs');
    const docs = (await fs.getDocs(col)).docs;
    for (let i = 0; i < docs.length; i += 400) { const b = fs.writeBatch(db); docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
    await fb.auth.signOut(fb.au); remember(false); msg('雲端資料已刪除，也已登出。'); unlinkWidget();
  }));
})();
