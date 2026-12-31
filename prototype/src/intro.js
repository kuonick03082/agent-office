// 作品集版的首次造訪說明卡（2026-09-13）：第一次打開時說明這是什麼、資料是虛構的、怎麼玩；關掉後記在 localStorage（agent-office:intro-seen）。
// 左下「看全部」旁邊多一顆「About this demo」可以再打開。
// 只在 window.AO_BUILD.intro（python build.py --portfolio）或網址 ?intro=1 時有；?intro=1 一定打開、?intro=0 不自動打開（截圖用，About 按鈕還在）。本機中文版什麼都不做。
// 依賴 window.I18N。
(function () {
  const B = window.AO_BUILD || {};
  let q = null;
  try { q = new URLSearchParams(location.search).get('intro'); } catch (e) { /* 網址參數壞掉就當沒有 */ }
  if (!(B.intro || q === '1')) return;
  const t = window.I18N ? window.I18N.t : (k) => k;
  const KEY = 'agent-office:intro-seen';
  const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
  const remember = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { /* 被擋：這次關掉就好 */ } };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const card = document.createElement('aside');
  card.id = 'intro'; card.hidden = true;
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'intro-h');
  card.innerHTML = `
    <button type="button" class="lk-x" data-close aria-label="${esc(t('intro.close'))}">✕</button>
    <p class="intro-kicker">${esc(t('intro.kicker'))}</p>
    <h2 id="intro-h">${esc(t('intro.title'))}</h2>
    <p>${esc(t('intro.body'))}</p>
    <p class="intro-fic">${esc(t('intro.fiction'))}</p>
    <p class="intro-how"><b>${esc(t('intro.howLabel'))}</b>${esc(t('intro.how'))}</p>
    <div class="intro-acts"><button type="button" class="btn primary" data-close>${esc(t('intro.go'))}</button></div>`;
  document.body.appendChild(card);

  let about = null;
  const cam = document.querySelector('.cam');
  if (cam) {
    about = document.createElement('button');
    about.type = 'button'; about.id = 'about-demo'; about.className = 'txt';
    about.setAttribute('aria-label', t('intro.about')); about.title = t('intro.about');
    about.setAttribute('aria-controls', 'intro'); about.setAttribute('aria-expanded', 'false');
    about.innerHTML = `<span class="cam-ico" aria-hidden="true">ⓘ</span><span class="cam-txt">${esc(t('intro.about'))}</span>`;
    cam.appendChild(about);
  }

  function open() {
    card.hidden = false;
    if (about) about.setAttribute('aria-expanded', 'true');
    const b = card.querySelector('.btn.primary'); if (b) b.focus({ preventScroll: true });
  }
  function close() {
    if (card.hidden) return;
    card.hidden = true; remember();
    if (about) { about.setAttribute('aria-expanded', 'false'); }
  }
  card.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !card.hidden) close(); });
  if (about) about.addEventListener('click', () => (card.hidden ? open() : close()));
  // 開始操作辦公室（拖、點面板）也算看過了：卡片收起來，不擋路
  const canvas = document.getElementById('gl');
  if (canvas) canvas.addEventListener('pointerdown', () => { if (!card.hidden) close(); });

  window.INTRO = { open, close, isOpen: () => !card.hidden };
  if (q === '1' || (q !== '0' && !seen())) open();
})();
