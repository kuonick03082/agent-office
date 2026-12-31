// 手機版（≤760px，2026-09-13 Nick：「可以更好的優化手機版的 UI」）：底部分頁列「下一步／今天／換造型」，
// 點一下從下面拉出那個面板，一次只開一個；再點同一個分頁、面板上面那條（把手、✕）或往下滑就收起來。沒開面板時整個畫面是辦公室。
// 桌機（>760px）分頁列藏起來，面板照舊浮在兩邊，這個檔什麼都不改。
// 「換造型」面板本身在 looks.js：點辦公室裡的人打開時發 ao:looks 事件，這裡跟著選「換造型」分頁。
// 預覽：?sheet=next|today|looks（只這次，不記）
// 依賴 window.BOARD（小徽章）、window.LOOKS、window.OFFICE（版面變了讓鏡頭重量擋住的高度、今天的紅點數）；都沒有也能開關面板。
(function () {
  const tabs = document.getElementById('tabs');
  if (!tabs) return;
  const mq = window.matchMedia('(max-width:760px)');
  const body = document.body;
  const board = document.getElementById('board'), today = document.getElementById('today'), looks = document.getElementById('looks');
  const PANEL = { next: board, today };
  const L = () => window.LOOKS || null;
  let cur = null;
  // 桌機的收合狀態：切到手機時面板一律展開，切回桌機時還原
  const desk = { board: board ? board.open : true, today: today ? today.open : true };

  function paint(snap) {
    if (cur) body.dataset.sheet = cur; else delete body.dataset.sheet;
    tabs.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === cur)));
    if (window.OFFICE && window.OFFICE.layoutChanged) window.OFFICE.layoutChanged(snap);
  }
  function open(name, snap) {
    if (!PANEL[name] && name !== 'looks') return;
    if (!mq.matches) { if (name === 'looks' && L() && !L().isOpen()) L().open(undefined, snap); return; }
    if (name === cur) return;
    if (cur === 'looks' && L() && L().isOpen()) L().close();       // 事件會把 cur 清掉
    cur = name;
    if (name === 'looks') { if (L() && !L().isOpen()) L().open(undefined, snap); }
    else if (!PANEL[name].open) PANEL[name].open = true;
    paint(snap);
  }
  function close() {
    if (!cur) return;
    const was = cur; cur = null;
    if (was === 'looks' && L() && L().isOpen()) L().close();
    paint();
  }
  const toggle = (name) => (cur === name ? close() : open(name));

  tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) toggle(b.dataset.tab); });

  // 面板上面那條（下一步、今天的 summary；換造型的標題列）：點一下或往下滑＝收起來（手機上不要變成 details 的收合）
  function grip(el) {
    if (!el) return;
    el.addEventListener('click', (e) => {
      if (!mq.matches) return;
      if (e.target.closest('button') && !e.target.closest('#lk-close')) return;
      e.preventDefault(); close();
    });
    let y0 = null;
    el.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchend', (e) => { if (y0 != null && mq.matches && e.changedTouches[0].clientY - y0 > 30) close(); y0 = null; }, { passive: true });
  }
  grip(board && board.querySelector(':scope > summary'));
  grip(today && today.querySelector(':scope > summary'));
  grip(looks && looks.querySelector('.lk-head'));

  document.addEventListener('ao:looks', (e) => {
    if (e.detail && e.detail.open) { if (mq.matches && cur !== 'looks') { cur = 'looks'; paint(); } }
    else if (cur === 'looks') { cur = null; paint(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mq.matches && cur && cur !== 'looks') close(); });

  mq.addEventListener('change', () => {
    if (mq.matches) {
      if (board) desk.board = board.open;
      if (today) desk.today = today.open;
      cur = L() && L().isOpen() ? 'looks' : null;
    } else {
      cur = null;
      if (board) board.open = desk.board;
      if (today) today.open = desk.today;
    }
    paint();
  });

  // 分頁上的小徽章：下一步＝等你幾件（藍）、篩選中加 🔎；今天＝🔴 部門＋漏跑的排程（紅）
  function badge(tab, n, kind, label) {
    const b = tabs.querySelector(`[data-tab="${tab}"]`); if (!b) return;
    let el = b.querySelector('.tab-n');
    if (!n) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('b'); el.className = 'tab-n'; b.appendChild(el); }
    el.dataset.kind = kind; el.textContent = n > 9 ? '9+' : String(n); el.setAttribute('aria-label', label);
  }
  function badges() {
    const s = window.BOARD && window.BOARD.summary ? window.BOARD.summary() : null;
    const T = window.I18N ? window.I18N.t : (k) => k;
    badge('next', s ? s.you : 0, 'you', s ? T('sheets.you', { n: s.you }) : '');
    const f = tabs.querySelector('.tab-f'); if (f) f.hidden = !(s && s.filter);
    const a = window.OFFICE && window.OFFICE.alerts ? window.OFFICE.alerts() : 0;
    badge('today', a, 'alert', T('sheets.alerts', { n: a }));
  }
  badges(); setInterval(badges, 1000);

  window.SHEETS = { open, close, toggle, current: () => cur, mobile: () => mq.matches };

  // 載入時：?panel=looks 已經打開換造型（looks.js 先跑），分頁跟著選；?sheet= 預覽
  if (mq.matches && L() && L().isOpen()) cur = 'looks';
  try {
    const q = new URLSearchParams(location.search).get('sheet');
    if (q && mq.matches) open(q, true);
  } catch (e) { /* 網址參數壞掉就當沒有 */ }
  paint(true);
})();
