// 「下一步」面板：把每個專案 STATUS.md 的下一步／卡在排成一張表，點了看細節、複製交接。
// 這一塊不花 token、不用開對話：資料是 read_real.py 直接讀檔算出來的。
// 依賴 window.OFFICE_STATE、window.ORG（部門名字顏色、倉庫規則、釘選）；window.OFFICE（director.js）有的話，點專案會把鏡頭轉到那個部門。
// 分組跟辦公室的空間一致：有桌子的分「卡住了／進行中／還沒有 STATUS.md」，沒桌子的全部在「倉庫」（14 天以上沒動、或 paths.md 標冷凍）。
(function () {
  const S = window.OFFICE_STATE || {};
  const root = document.getElementById('board');
  if (!root) return;
  const listEl = root.querySelector('#bd-list');
  const sumEl = root.querySelector('#bd-sum');
  const privBtn = root.querySelector('#bd-priv');
  const toastEl = document.getElementById('bd-toast');

  const ORG = window.ORG;
  const deptName = (d) => ORG.label(d, S);
  const color = (d) => ORG.colorHex(d);
  const WAREHOUSE = '@warehouse';                   // 篩選用的特殊 id：只看倉庫
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = window.I18N ? window.I18N.t : (k) => k;           // 字串表（i18n.js）
  const ago = (d) => (d == null ? '' : d === 0 ? T('board.today') : d === 1 ? T('board.yesterday') : T('board.ago', { d }));
  const STALE_DAYS = ORG.STALE_DAYS;

  let showPrivate = false;          // 每次打開都是收起來的（截圖、分享畫面時不會不小心露出）
  let open = null;                  // 展開中的專案
  let summary = { you: 0, blocked: 0, filter: null };   // 手機分頁列的小徽章（sheets.js）
  let deptFilter = null;            // 只看某個部門（右邊「今天」或 3D 標籤點的）
  const filterEl = root.querySelector('#bd-filter');
  const movedEl = root.querySelector('#bd-moved');

  const projects = (S.projects || []).map((p, i) => Object.assign({ key: 'p' + i }, p));
  const inWarehouse = (p) => ORG.stage(p) === 'warehouse';

  const asks = {};                  // 每個專案輸入框裡打到一半的要求（只在這次開著的頁面裡，不存檔）
  // 「卡在」是在等 Nick 動手或決定的（規則在 org.js，辦公室裡的信封也用同一條）
  const waitsOnNick = ORG.waitsOnNick;
  const YOU = '@you';                               // 篩選用的特殊 id：只看卡在等你的專案（點 Nick 桌上的信封）

  function handoff(p, ask) {
    const lines = [T('handoff.title', { name: p.name })];
    if (ask) lines.push(T('handoff.ask', { ask }));
    lines.push(
      T('handoff.folder', { path: p.path }),
      T('handoff.read'),
    );
    if (p.updated) lines.push(T('handoff.updated', { updated: p.updated, stale: p.stale }));
    if (p.lastCommit) lines.push(T('handoff.lastCommit', { date: p.lastCommit, commits: p.commits && p.commits.length ? p.commits.join(T('handoff.commitSep')) : '' }));
    if (p.progress) lines.push(T('handoff.progress', { text: p.progress }));
    if (p.next) lines.push(T('handoff.next', { text: p.next }));
    lines.push(T('handoff.blocked', { text: p.blocked }));
    if (p.missing && p.missing.length) lines.push(T('handoff.missing', { list: p.missing }));
    if (p.noStatus) lines.push(T('handoff.noStatus'));
    lines.push(T('handoff.wrap'));
    return lines.join('\n');
  }

  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {                                           // file:// 或舊瀏覽器沒有 clipboard API
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) { /* 真的複製不了就算了，至少有提示 */ }
      ta.remove();
    }
    toast(T('board.copied', { what }));
  }
  let toastT = 0;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 1800);
  }

  function row(p) {
    const isOpen = open === p.key;
    const frozen = ORG.isFrozen(p), pinnedOld = !frozen && ORG.pinned(p) && (p.days || 0) >= STALE_DAYS;
    const meta = [esc(deptName(p.dept)), p.noStatus ? T('board.noProgress') : ago(p.days) + (p.activity === 'status' ? T('board.byStatus') : p.activity === 'mtime' ? T('board.byMtime') : '')];
    if (frozen) meta.push(`<span class="bd-tag">${T('board.frozen')}</span>`);
    if (pinnedOld) meta.push(`<span class="bd-tag">${T('board.pinned')}</span>`);
    if (p.stale) meta.push(`<span class="bd-warn">${T('board.stale')}</span>`);
    if (ORG.hasObstacle(p) && !ORG.isStuck(p) && !waitsOnNick(p)) meta.push(`<span class="bd-warn">${T('board.obstacle')}</span>`);
    if (waitsOnNick(p)) meta.unshift(`<span class="bd-you">${T('board.you')}</span>`);
    let h = `<li class="bd-row${isOpen ? ' open' : ''}${ORG.isStuck(p) ? ' blocked' : ''}">
      <button type="button" class="bd-head" data-key="${p.key}" aria-expanded="${isOpen}">
        <i class="dot" style="background:${color(p.dept)}"></i>
        <span class="bd-name">${esc(p.name)}</span>
        <span class="bd-meta">${meta.filter(Boolean).join(' · ')}</span>
        ${p.next ? `<span class="bd-next">${esc(p.next)}</span>` : ''}
        ${p.blocked ? (ORG.isStuck(p) ? `<span class="bd-block">${T('board.blocked')}${esc(p.blocked)}</span>` : `<span class="bd-block soft">${T('board.obstacleText')}${esc(p.blocked)}</span>`) : ''}
      </button>`;
    if (isOpen) {
      h += '<div class="bd-body">';
      if (p.progress) h += `<p><b>${T('board.progress')}</b>${esc(p.progress)}</p>`;
      if (p.missing && p.missing.length) h += `<p><b>${T('board.missing')}</b></p><ul>${p.missing.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`;
      if (p.commits && p.commits.length) h += `<p><b>${T('board.commits')}</b></p><ul class="bd-commits">${p.commits.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`;
      if (p.private) h += `<p class="bd-note">${T('board.privNote')}</p>`;
      if (p.noStatus) h += `<p class="bd-note">${T('board.noStatusNote')}</p>`;
      if (p.statusFrom) h += `<p class="bd-note">${T('board.statusFrom', { from: esc(p.statusFrom) })}</p>`;
      h += `<p class="bd-path">${esc(p.path)}</p>
        <label class="bd-ask"><b>${T('board.ask')}</b>
          <textarea rows="2" data-ask="${p.key}" placeholder="${esc(T('board.askPh'))}">${esc(asks[p.key] || '')}</textarea></label>
        <div class="bd-acts">
          <button type="button" class="btn primary" data-copy="handoff" data-key="${p.key}">${T('board.copyHandoff')}</button>
          <button type="button" class="btn" data-copy="path" data-key="${p.key}">${T('board.copyPath')}</button>
          ${!frozen && inWarehouse(p) ? `<button type="button" class="btn" data-pin="1" data-key="${p.key}">${T('board.toDesk')}</button>` : ''}
          ${pinnedOld ? `<button type="button" class="btn" data-pin="0" data-key="${p.key}">${T('board.toWarehouse')}</button>` : ''}
        </div>
        <p class="bd-note">${T('board.copyNote')}</p></div>`;
    }
    return h + '</li>';
  }

  function group(title, items, collapsed) {
    if (!items.length) return '';
    const body = items.map(row).join('');
    if (!collapsed) return `<li class="bd-group">${title}</li>${body}`;
    return `<li><details class="bd-more"><summary>${T('board.groupCount', { title, n: items.length })}</summary><ul>${body}</ul></details></li>`;
  }

  function render() {
    const inDept = projects.filter((p) => !deptFilter || (deptFilter === WAREHOUSE ? inWarehouse(p) : deptFilter === YOU ? waitsOnNick(p) : p.dept === deptFilter));
    const hiddenPriv = inDept.filter((p) => p.private && !showPrivate);
    const vis = inDept.filter((p) => !p.private || showPrivate);
    filterEl.hidden = !deptFilter;
    const listN = (S.waitingOnNick || []).length;
    const fname = deptFilter === WAREHOUSE ? T('board.fWarehouse') : deptFilter === YOU ? T('board.fYou') : esc(deptName(deptFilter));
    // 篩選列：講清楚「現在清單被篩過了」，按鈕是取消篩選（只換清單，鏡頭不動）
    const what = deptFilter === YOU ? T('board.whatYou', { n: inDept.length }) : deptFilter === WAREHOUSE ? T('board.whatWarehouse', { n: inDept.length }) : T('board.whatDept', { name: fname, n: inDept.length });
    const extra = deptFilter === YOU && listN ? `<small>${T('board.extraList', { n: listN })}</small>` : '';
    if (deptFilter) filterEl.innerHTML = `<span>${T('board.filtering')}<b>${what}</b>${extra}</span><button type="button" class="btn" data-clear>${T('board.clear')}</button>`;
    document.querySelectorAll('#depts [data-dept]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.dept === deptFilter)));
    const byDays = (a, b) => (a.days || 0) - (b.days || 0);
    const onDesk = vis.filter((p) => !inWarehouse(p));
    const stored = vis.filter(inWarehouse).sort(byDays);
    const blocked = onDesk.filter(ORG.isStuck).sort(byDays);          // 真的卡住：有卡點而且 3 天以上沒進度
    const rest = onDesk.filter((p) => !ORG.isStuck(p));                 // 有卡點但這幾天還在動的，留在進行中（標「有卡點」）
    const active = rest.filter((p) => !p.noStatus).sort(byDays);
    const none = rest.filter((p) => p.noStatus).sort(byDays);
    const openInside = (arr) => arr.some((p) => p.key === open);

    // 這週剛搬進倉庫的（14–20 天沒動、不是冷凍、沒有釘回桌上）：放最上面提醒，一鍵搬回桌上
    const moved = vis.filter(ORG.justMoved).sort(byDays);
    movedEl.hidden = !moved.length;
    movedEl.innerHTML = moved.map((p) => `<p><span>${T('board.moved', { name: esc(p.name), days: p.days })}</span><button type="button" class="btn" data-pin="1" data-key="${p.key}">${T('board.movedBack')}</button></p>`).join('');

    const whTitle = T('board.whTitle', { n: STALE_DAYS });
    let h = group(T('board.gStuck'), blocked) + group(T('board.gActive'), active) + group(T('board.gNone'), none, !openInside(none)) +
      (deptFilter === WAREHOUSE || deptFilter === YOU ? group(whTitle, stored) : group(whTitle, stored, !openInside(stored)));
    if (hiddenPriv.length) {
      const depts = [...new Set(hiddenPriv.map((p) => deptName(p.dept)))].map(esc).join(T('board.listSep'));
      h += `<li class="bd-priv-note">${T('board.hiddenPriv', { depts, n: hiddenPriv.length })}</li>`;
    }
    listEl.innerHTML = h || `<li class="bd-empty">${deptFilter === WAREHOUSE ? T('board.emptyWarehouse') : deptFilter === YOU ? T('board.emptyYou') : deptFilter ? T('board.emptyDept') : T('board.empty')}</li>`;

    const stale = vis.filter((p) => p.stale).length;
    const when = S.generatedAt ? new Date(S.generatedAt) : null;
    const time = when && !isNaN(when) ? `${when.getMonth() + 1}/${when.getDate()} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}` : '';
    const you = vis.filter(waitsOnNick).length;
    sumEl.textContent = [you ? T('board.sumYou', { n: you }) : '', T('board.sumStuck', { n: blocked.length }), stale ? T('board.sumStale', { n: stale }) : '', stored.length ? T('board.sumWarehouse', { n: stored.length }) : '', S.stress ? T('board.sumStress', { n: S.stress }) : '', S.source === 'real' ? T('board.sumRead', { time }) : T('board.sumDemo')].filter(Boolean).join(' · ');
    privBtn.setAttribute('aria-pressed', String(showPrivate));
    privBtn.textContent = showPrivate ? T('html.hidePriv') : T('html.showPriv');
    privBtn.hidden = !projects.some((p) => p.private);
    summary = { you, blocked: blocked.length, filter: deptFilter };
  }

  // 搬回桌上／放回倉庫：記在這台瀏覽器（用資料夾路徑當 key），桌子要重新排，所以重新整理頁面
  function onPin(btn) {
    const p = projects.find((x) => x.key === btn.dataset.key); if (!p) return;
    const on = btn.dataset.pin === '1';
    ORG.pin(p, on);
    toast(on ? T('board.pinOn', { name: p.name }) : T('board.pinOff', { name: p.name }));
    setTimeout(() => location.reload(), 650);
  }
  movedEl.addEventListener('click', (e) => { const b = e.target.closest('[data-pin]'); if (b) onPin(b); });
  listEl.addEventListener('click', (e) => {
    const pb = e.target.closest('[data-pin]');
    if (pb) { onPin(pb); return; }
    const c = e.target.closest('[data-copy]');
    if (c) {
      const p = projects.find((x) => x.key === c.dataset.key); if (!p) return;
      if (c.dataset.copy === 'handoff') { const ask = (asks[p.key] || '').trim(); copy(handoff(p, ask), ask ? T('board.whatHandoffAsk') : T('board.whatHandoff')); }
      else copy(p.path, T('board.whatPath'));
      return;
    }
    const head = e.target.closest('.bd-head');
    if (!head) return;
    const p = projects.find((x) => x.key === head.dataset.key); if (!p) return;
    open = open === p.key ? null : p.key;
    render();
    if (open && window.OFFICE) window.OFFICE.focusDept(inWarehouse(p) ? 'warehouse' : p.dept);
  });
  listEl.addEventListener('input', (e) => { const t = e.target.closest('[data-ask]'); if (t) asks[t.dataset.ask] = t.value; });
  listEl.addEventListener('keydown', (e) => {
    const t = e.target.closest('[data-ask]');
    if (t && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const b = listEl.querySelector(`[data-copy="handoff"][data-key="${t.dataset.ask}"]`); if (b) b.click(); }
  });
  privBtn.addEventListener('click', () => { showPrivate = !showPrivate; if (!showPrivate) open = null; render(); });
  filterEl.addEventListener('click', (e) => { if (e.target.closest('[data-clear]')) window.BOARD.filter(null, { camera: false }); });   // 取消篩選只換清單，鏡頭留在原地

  window.BOARD = {
    summary: () => Object.assign({}, summary),
    // 再點一次同一個部門＝取消篩選；camera:false 時不動鏡頭（「看全部」按鈕自己會拉回全景）
    filter(dept, opts) {
      deptFilter = dept && dept !== deptFilter ? dept : null;
      open = null; root.open = true; render();
      if (!opts || opts.camera !== false) {
        if (deptFilter && window.OFFICE) window.OFFICE.focusDept(deptFilter);
        if (!deptFilter) { const all = document.getElementById('cam-all'); if (all) all.click(); }
      }
    },
  };

  // 收合狀態記在這台瀏覽器（私密開關不記，永遠預設收起）
  const KEY = 'agent-office:board-open';
  try { const v = localStorage.getItem(KEY); if (v === '0') root.open = false; if (v === '1') root.open = true; } catch (e) { /* 被擋也照樣能用 */ }
  // 手機（≤760px）的「下一步」是分頁列拉出來的面板，打開時一定展開：那不算使用者收合，不記
  root.addEventListener('toggle', () => { if (window.matchMedia('(max-width:760px)').matches) return; try { localStorage.setItem(KEY, root.open ? '1' : '0'); } catch (e) { /* ignore */ } });

  render();
})();
