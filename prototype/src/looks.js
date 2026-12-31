// 「換造型」面板（2026-09-13 Nick：「幫我做面板吧，我想要自己選一下，至少我自己 NICK 我想要可以選」）
// 點辦公室裡的人，或「今天」面板的「👤 換造型」→ 選身體、髮型、髮色、配件；Nick 另外可以選上衣顏色（部門角色的上衣是部門色，不改）。
// 改了馬上重蓋那一個人（位置、正在做的事照舊），鏡頭跟著他；造型只存這台瀏覽器的 localStorage（ORG.looks，key agent-office:looks），不寫任何檔案。
// 預覽：?panel=looks（打開面板，預設 Nick）、?panel=looks:work（打開某個人）
// 手機（≤760px）是分頁列的「換造型」拉出面板（sheets.js）；開關時發 ao:looks 事件讓分頁列同步
// 依賴 window.ORG、window.OFFICE（director.js）；OFFICE 不在（沒有 WebGL）時面板照樣能選、存，只是看不到人。
(function () {
  const ORG = window.ORG;
  const root = document.getElementById('looks');
  if (!root || !ORG || !ORG.looks) return;
  const L = ORG.looks;
  const O = () => window.OFFICE || null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 身體的名字不用 KayKit 原本的奇幻職業（盜賊／法師／騎士／野蠻人）：人已經換成上班族了，按外觀叫（2026-09-13 Nick）
  // 名字都在字串表（i18n.js）：looks.body.*／looks.style.*／looks.hair.<色碼>／looks.shirt.<色碼>／looks.acc.*
  const T = window.I18N ? window.I18N.t : (k) => k;
  const BODY = Object.fromEntries(['Rogue', 'Mage', 'Knight', 'Barbarian'].map((b) => [b, [T('looks.body.' + b), T('looks.bodyD.' + b)]]));
  const STYLE = [null, 'long', 'ponytail', 'twin', 'bun', 'bob'].map((v) => [v, T('looks.style.' + (v || 'orig'))]);
  const HAIR = [null, '#231b1f', '#4f3326', '#8e4a2c', '#a9553a', '#dcab5f', '#d9a3b4', '#b9b4ad'].map((v) => [v, T('looks.hair.' + (v ? v.slice(1) : 'orig'))]);
  const SHIRT = [null, '#f0ece4', '#3a3f48', '#5b8def', '#4fa57e', '#e8687f', '#f5c83a', '#9a7ee0'].map((v) => [v, T('looks.shirt.' + (v ? v.slice(1) : 'orig'))]);
  const ACC = ['glasses', 'headset', 'headphones', 'cap', 'camera', 'badge', 'ribbon'].map((v) => [v, T('looks.acc.' + v)]);
  const EXCLUSIVE = { headset: 'headphones', headphones: 'headset' };        // 兩個都戴在耳朵上，選一個

  const whoEl = root.querySelector('#lk-who'), bodyEl = root.querySelector('#lk-body'), hintEl = root.querySelector('#lk-hint');
  let cur = 'nick', isOpen = false;

  const cast = () => (O() ? O().cast() : [{ id: 'nick', name: 'Nick', color: '#d9d6cf', dept: false }]);
  const nameOf = (id) => (cast().find((c) => c.id === id) || { name: id }).name;

  function chips(key, list, value, cls = '') {
    return list.map(([v, label]) => `<button type="button" class="lk-chip ${cls}" data-k="${key}" data-v="${v == null ? '' : esc(v)}" aria-pressed="${v === value}">${label}</button>`).join('');
  }
  function swatches(key, list, value, origHex) {
    return list.map(([v, label]) => {
      const bg = v || origHex || 'transparent';
      return `<button type="button" class="lk-sw${v ? '' : ' orig'}" data-k="${key}" data-v="${v || ''}" aria-pressed="${v === value}" title="${label}" aria-label="${label}"><i style="background:${esc(bg)}"></i><span>${label}</span></button>`;
    }).join('');
  }

  function render() {
    const list = cast();
    if (!list.some((c) => c.id === cur)) cur = 'nick';
    whoEl.innerHTML = list.map((c) => `<button type="button" class="lk-who" data-who="${esc(c.id)}" role="tab" aria-selected="${c.id === cur}"><i style="background:${esc(c.color)}"></i>${esc(c.name)}${L.isCustom(c.id) ? `<b title="${T('looks.custom')}">•</b>` : ''}</button>`).join('');
    const look = L.get(cur), isNick = cur === 'nick', female = look.gender === 'f';
    const origHair = window.PEOPLE && window.PEOPLE.hairOf ? window.PEOPLE.hairOf(look.body) : null;
    const state = O() && O().lookOf(cur);
    bodyEl.innerHTML = `
      <section class="lk-sec"><h3>${T('looks.gender')}</h3><div class="lk-row">${chips('gender', [['f', T('looks.female')], ['m', T('looks.male')]], look.gender)}</div></section>
      <section class="lk-sec"><h3>${T('looks.secBody')}</h3><div class="lk-row">${Object.entries(BODY).filter(([v]) => !(female && v === 'Barbarian')).map(([v, [n, d]]) => `<button type="button" class="lk-chip lk-bodychip" data-k="body" data-v="${v}" aria-pressed="${v === look.body}"><span>${n}</span><small>${d}</small></button>`).join('')}</div></section>
      <section class="lk-sec"><h3>${T('looks.secStyle')}${female ? '' : ` <small>${T('looks.maleOnly')}</small>`}</h3><div class="lk-row lk-styles">${chips('style', female ? STYLE : STYLE.slice(0, 1), look.style)}</div></section>
      <section class="lk-sec"><h3>${T('looks.secHair')}</h3><div class="lk-row lk-sws">${swatches('hair', HAIR, look.hair, origHair)}</div></section>
      <section class="lk-sec"><h3>${T('looks.secAcc')} <small>${T('looks.accMulti')}</small></h3><div class="lk-row">${ACC.filter(([v]) => female || v !== 'ribbon').map(([v, label]) => `<button type="button" class="lk-chip" data-k="acc" data-v="${v}" aria-pressed="${look.acc.includes(v)}">${label}</button>`).join('')}</div></section>
      ${isNick ? `<section class="lk-sec"><h3>${T('looks.secShirt')}</h3><div class="lk-row lk-sws">${swatches('shirt', SHIRT, look.shirt, '#2f3b55')}</div></section>` : ''}`;
    hintEl.textContent = isNick
      ? (state && state.hidden ? T('looks.nickAway') : T('looks.nickHint'))
      : T('looks.deptHint', { name: nameOf(cur) }) + (state && state.hidden ? (female ? T('looks.awayF') : T('looks.awayM')) : '');
    root.querySelector('#lk-reset').disabled = !L.isCustom(cur);
    root.querySelector('#lk-reset-all').disabled = !list.some((c) => L.isCustom(c.id));
  }

  function rebuild(id) { const o = O(); if (o && o.castReady()) o.setLook(id); }
  function apply(patch) { L.set(cur, patch); rebuild(cur); render(); }

  bodyEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k, v = b.dataset.v || null, look = L.get(cur);
    if (k === 'acc') {
      let acc = look.acc.includes(v) ? look.acc.filter((a) => a !== v) : look.acc.concat(v);
      if (!look.acc.includes(v) && EXCLUSIVE[v]) acc = acc.filter((a) => a !== EXCLUSIVE[v]);
      apply({ acc });
    } else if (k === 'gender') {
      // 換性別：女生不能用鬍子臉、短髮臉／金髮臉沒選髮型就先給長直髮
      const patch = { gender: v };
      if (v === 'f') { if (look.body === 'Barbarian') patch.body = 'Rogue'; const body = patch.body || look.body; if (!look.style && body !== 'Rogue') patch.style = 'long'; }
      // 換成男生時不改存檔裡的髮型和配件（畫面上由 ORG.looks.fitGender 暫時拿掉）：換回女生，原本選的髮型、蝴蝶結都還在
      apply(patch);
    } else apply({ [k]: v });
  });
  whoEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-who]'); if (!b) return;
    cur = b.dataset.who; render();
    if (O()) O().focusAgent(cur);
  });
  root.querySelector('#lk-reset').addEventListener('click', () => { L.reset(cur); rebuild(cur); render(); });
  root.querySelector('#lk-reset-all').addEventListener('click', () => {
    const changed = cast().filter((c) => L.isCustom(c.id)).map((c) => c.id);
    L.resetAll(); changed.forEach(rebuild); render();
  });
  root.querySelector('#lk-close').addEventListener('click', () => close());
  document.addEventListener('keydown', (e) => { if (isOpen && e.key === 'Escape') close(); });

  // snap：鏡頭直接跳到那個人（網址 ?panel=looks 開的；截圖時不用等鏡頭慢慢飛過去）
  function open(id, snap) {
    if (id) cur = id;
    const again = isOpen;
    isOpen = true; root.hidden = false; document.body.classList.add('looks-open');
    render();
    if (!again) document.dispatchEvent(new CustomEvent('ao:looks', { detail: { open: true, id: cur } }));   // 手機分頁列（sheets.js）跟著選「換造型」
    if (O()) O().onCast(() => { if (isOpen) { O().focusAgent(cur, snap); render(); } });
    if (!again) { const t = root.querySelector('[aria-selected="true"]'); if (t) t.focus({ preventScroll: true }); }
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; root.hidden = true; document.body.classList.remove('looks-open');
    document.dispatchEvent(new CustomEvent('ao:looks', { detail: { open: false } }));
    if (O()) O().restoreView();
  }
  const btn = document.getElementById('looks-open');
  if (btn) btn.addEventListener('click', () => (isOpen ? close() : open('nick')));

  window.LOOKS = { open, close, isOpen: () => isOpen, current: () => cur, render };
  try {
    const p = new URLSearchParams(location.search).get('panel');
    if (p && /^looks(:|$)/.test(p)) open(p.split(':')[1] || 'nick', true);
  } catch (e) { /* 網址參數壞掉就當沒有 */ }
})();
