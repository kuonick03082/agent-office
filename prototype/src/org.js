// 組織設定：部門是「設定」不是程式。新增部門只要在 REGISTRY 加一筆；資料裡出現登記外的部門也照樣畫得出來（自動顏色、通用角色、自己的區域）。
// 四條規則（2026-09-12 Nick 核准）：
//   1. 每個專案長一樣：資料夾＋STATUS.md，在人生辦公室 paths.md 登記主責部門
//   2. 人＝部門、桌子＝專案：一個部門一個角色；專案變多是桌子變多，不是人變多
//   3. 空間＝生命週期：只有進行中的專案有桌子；14 天以上沒動自動搬進倉庫（這週剛搬的會在「下一步」提醒，可以搬回桌上）；
//      paths.md 狀態欄寫 ❄️／冷凍／封存／暫停 的也在倉庫
//   4. 部門是設定：下面 REGISTRY（tools/read_real.py 也讀同一份，對照 paths.md 的「主責部門」文字）
// 另外：?stress=12（每個部門多 12 個假的進行中專案）、?stress=biz:20,home:6（指定部門，可以是登記外的）只在記憶體裡加，測試排桌子與分館用。
// 依賴 window.OFFICE_STATE（載入時就把 ?stress 的假專案加進去，所以要放在 director.js、board.js 前面）。
(function () {
  // ---- 部門登記表：下面 ORG-JSON 標記之間必須是嚴格 JSON（read_real.py 直接解析）----
  // id：程式用的代號　name：畫面上的名字　color：部門色（衣服、椅墊、識別證頸繩）
  // body：KayKit 身體（Knight／Mage／Rogue／Barbarian，臉跟著身體）　style：髮型（long 長直髮、ponytail 馬尾、twin 雙馬尾、bun 包包頭、bob 鮑伯頭；null＝身體原本的頭髮）
  // hair：髮色（null＝原色）　acc：配件（badge 識別證、glasses 眼鏡、headset 耳麥、headphones 耳機、cap 棒球帽、camera 相機、ribbon 髮夾／蝴蝶結、book 書）
  // 2026-09-13 Nick：部門角色預設都是女生（Barbarian 光頭大鬍子不用在她們身上）；Nick 自己在 LOOKS 的 nick 預設。每個人在畫面上都可以換（換造型面板，只存這台瀏覽器）
  // private：畫面上預設收起內容（辦公室螢幕只顯示 🔒）　order：排序　aliases：paths.md「主責部門」裡出現這些字就算這個部門
  // desk：這個部門第一張桌子的道具　deskAll：每張桌子都有的道具
  const REGISTRY = /*ORG-JSON*/[
    { "id": "chief", "name": "幕僚長", "color": "#3b4352", "body": "Rogue", "style": "long", "hair": "#231b1f", "acc": ["badge", "headset"], "private": false, "order": 0, "aliases": ["幕僚長", "系統"], "desk": { "globe": true }, "deskAll": {} },
    { "id": "cfo", "name": "CFO", "color": "#4fa57e", "body": "Mage", "style": "bun", "hair": "#4f3326", "acc": ["badge", "glasses"], "private": true, "order": 1, "aliases": ["CFO", "財務"], "desk": { "piggy": true }, "deskAll": {} },
    { "id": "personal", "name": "個人部", "color": "#9a7ee0", "body": "Rogue", "style": "twin", "hair": "#d9a3b4", "acc": ["badge", "headphones"], "private": true, "order": 2, "aliases": ["個人"], "desk": { "plant": true }, "deskAll": {} },
    { "id": "family", "name": "家庭部", "color": "#f5a05a", "body": "Rogue", "style": "bob", "hair": "#8e4a2c", "acc": ["camera", "ribbon"], "private": true, "order": 3, "aliases": ["家庭"], "desk": { "bare": true }, "deskAll": {} },
    { "id": "work", "name": "工作部", "color": "#5b8def", "body": "Knight", "style": "ponytail", "hair": "#dcab5f", "acc": ["badge", "headset"], "private": false, "order": 4, "aliases": ["工作"], "desk": { "books": true }, "deskAll": { "laptop": true } },
    { "id": "biz", "name": "創業部", "color": "#e8687f", "body": "Mage", "style": "long", "hair": "#a9553a", "acc": ["badge", "cap"], "private": false, "order": 5, "aliases": ["創業", "副業"], "desk": {}, "deskAll": {} }
  ]/*END-ORG-JSON*/;

  const STALE_DAYS = 14;          // 幾天沒動就搬進倉庫
  const RECENT_DAYS = 7;          // 搬進倉庫幾天內算「這週剛搬」（14–20 天）→ 在下一步面板提醒
  // 英文版（作品集）另外認英文寫法；中文版只用原本的規則（真實資料的判斷一字不變，read_real.py 也是同一條）
  const I18N = window.I18N || { en: false, t: (k) => k, has: () => false };
  const T = I18N.t;
  const FROZEN_RE = I18N.en ? /❄|冷凍|封存|暫停|\b(frozen|archived|paused|on hold)\b/i : /❄|冷凍|封存|暫停/;
  // 登記外的部門：通用角色（身體＋髮色＋配件的組合，照 id 固定挑一個）
  const GENERIC_LOOKS = [
    { body: 'Rogue', style: 'ponytail', hair: '#3a2a22', acc: ['badge'] },
    { body: 'Rogue', style: 'bob', hair: '#1e1b1a', acc: ['badge', 'glasses'] },
    { body: 'Mage', style: 'twin', hair: '#b5793f', acc: ['badge', 'ribbon'] },
    { body: 'Knight', style: 'bun', hair: '#6d4c3d', acc: ['badge', 'headphones'] },
  ];

  const S0 = window.OFFICE_STATE || (window.OFFICE_STATE = { projects: [], departments: {} });
  const byId = Object.fromEntries(REGISTRY.map((r) => [r.id, r]));
  const hash = (str) => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const hsl2int = (h, s, l) => {
    const k = (n) => (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return (f(0) << 16) | (f(8) << 8) | f(4);
  };
  const toInt = (hex) => parseInt(String(hex).replace('#', ''), 16);

  // ---- 部門資訊（登記表優先，其次資料裡帶的 label，最後用 id）----
  function label(id, S = S0) {
    if (id === 'nick') return 'Nick';
    if (byId[id]) return I18N.en && I18N.has('dept.' + id) ? T('dept.' + id) : byId[id].name;   // 英文版：登記表的中文名換成英文（ORG-JSON 本身不動）
    const d = S && S.departments && S.departments[id];
    return (d && d.label) || id;
  }
  function color(id) {                                  // → 0xRRGGBB
    if (id === 'nick') return 0xf3f1ec;
    if (byId[id]) return toInt(byId[id].color);
    return hsl2int((hash('dept:' + id) % 360) / 360, 0.55, 0.58);   // 自動顏色：同一個 id 永遠同一色
  }
  const colorHex = (id) => '#' + color(id).toString(16).padStart(6, '0');
  const isPrivate = (id) => !!(byId[id] && byId[id].private);
  // 預設造型；cute＝外眼角睫毛＋腮紅（部門的女生才有，面板不改這個）
  const NICK_LOOK = { gender: 'm', body: 'Mage', style: null, hair: null, acc: ['glasses'], shirt: null, cute: false };   // 法師黑色短髮＋眼鏡＋深藍上衣，不戴識別證
  function character(id) {
    if (id === 'nick') return Object.assign({}, NICK_LOOK, { acc: NICK_LOOK.acc.slice() });
    const r = byId[id] || GENERIC_LOOKS[hash('model:' + id) % GENERIC_LOOKS.length];
    return { gender: 'f', body: r.body, style: r.style || null, hair: r.hair || null, acc: (r.acc || []).slice(), shirt: null, cute: true };
  }

  // ---- 換造型（2026-09-13）：每個人的身體、髮型、髮色、配件（Nick 另外可以選上衣顏色），只存這台瀏覽器 ----
  // localStorage「agent-office:looks」＝{ id: { body, style, hair, acc, shirt } }；被擋（無痕、封鎖網站資料）就只記在這次開著的頁面
  // 預覽用 ?look=nick:Rogue,bob,222222,glasses+ribbon,shirt-7a3b5c;work:Mage,long （只影響這次開的畫面，不存）
  const LOOK_KEY = 'agent-office:looks';
  const BODIES = ['Knight', 'Mage', 'Rogue', 'Barbarian'], STYLES = ['long', 'ponytail', 'twin', 'bun', 'bob'];
  const ACCS = ['glasses', 'headset', 'headphones', 'cap', 'camera', 'badge', 'ribbon'];
  const HEX_RE = /^#?[0-9a-f]{6}$/i, hexOf = (v) => (v && HEX_RE.test(v) ? '#' + v.replace('#', '').toLowerCase() : null);
  const clean = (v) => {                                   // 只留認得的欄位（存檔壞掉、舊版格式都不會讓角色蓋不出來）
    if (!v || typeof v !== 'object') return null;
    const o = {};
    if (v.gender === 'f' || v.gender === 'm') o.gender = v.gender;
    if (BODIES.includes(v.body)) o.body = v.body;
    if (v.style === null || STYLES.includes(v.style)) o.style = v.style;
    if (v.hair === null || hexOf(v.hair)) o.hair = v.hair && hexOf(v.hair);
    if (Array.isArray(v.acc)) o.acc = ACCS.filter((a) => v.acc.includes(a));
    if (v.shirt === null || hexOf(v.shirt)) o.shirt = v.shirt && hexOf(v.shirt);
    return Object.keys(o).length ? o : null;
  };
  let memLooks = null;
  const readLooks = () => { if (memLooks) return memLooks; try { const v = JSON.parse(localStorage.getItem(LOOK_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } };
  const writeLooks = (all) => { memLooks = all; try { if (Object.keys(all).length) localStorage.setItem(LOOK_KEY, JSON.stringify(all)); else localStorage.removeItem(LOOK_KEY); memLooks = null; } catch (e) { /* 被擋：留在記憶體 */ } };
  const urlLooks = {};
  try {
    const q = new URLSearchParams(location.search).get('look');
    if (q) q.split(';').forEach((part) => {
      const m = part.match(/^([A-Za-z0-9_-]+):(.*)$/); if (!m) return;
      const [body, style, hair, ...rest] = m[2].split(','), o = {};
      if (body) o.body = body;
      if (style) o.style = style === 'orig' ? null : style;
      if (hair) o.hair = hair === 'orig' ? null : hair;
      const acc = rest.filter((t) => !/^shirt-/.test(t)).join('+').split(/[+ ]/).filter(Boolean);   // 網址裡的 + 會被讀成空白
      if (rest.length) o.acc = acc.filter((a) => a !== 'none');
      const sh = rest.find((t) => /^shirt-/.test(t)); if (sh) o.shirt = sh.slice(6);
      urlLooks[m[1]] = clean(o);
    });
  } catch (e) { /* 網址參數壞掉就當沒有 */ }
  // 性別（2026-09-13 Nick：「給我選擇男生或女生吧，女生的話應該就不能光頭大鬍子了」）
  //   女生：不用鬍子臉（Barbarian）；可以選所有髮型與蝴蝶結；有腮紅（cute）
  //   男生：髮型只有原本的；不戴蝴蝶結；沒有腮紅
  function fitGender(L) {
    if (L.gender === 'm') { L.style = null; L.acc = L.acc.filter((a) => a !== 'ribbon'); L.cute = false; }
    else { L.gender = 'f'; if (L.body === 'Barbarian') L.body = 'Rogue'; L.cute = true; }
    return L;
  }
  const looks = {
    BODIES, STYLES, ACCS, fitGender,
    defaults: character,
    // 現在的造型＝預設＋存檔（＋網址預覽）
    get(id) { return fitGender(Object.assign(character(id), clean(readLooks()[id]) || {}, urlLooks[id] || {})); },
    isCustom: (id) => !!clean(readLooks()[id]) || !!urlLooks[id],
    set(id, patch) {
      const all = Object.assign({}, readLooks()), def = character(id), cur = Object.assign({}, clean(all[id]) || {}, clean(patch) || {});
      delete urlLooks[id];
      // 跟預設一樣的欄位不存（之後改預設，沒動過的人會跟著變）
      Object.keys(cur).forEach((k) => { if (JSON.stringify(cur[k]) === JSON.stringify(def[k])) delete cur[k]; });
      if (Object.keys(cur).length) all[id] = cur; else delete all[id];
      writeLooks(all); return looks.get(id);
    },
    reset(id) { const all = Object.assign({}, readLooks()); delete all[id]; delete urlLooks[id]; writeLooks(all); return looks.get(id); },
    resetAll() { Object.keys(urlLooks).forEach((k) => delete urlLooks[k]); writeLooks({}); },
  };
  // 要畫的部門：登記表裡資料有提到的（照 order）＋資料裡登記外的（照出現順序）
  function depts(S = S0) {
    const seen = new Set(Object.keys((S && S.departments) || {}));
    ((S && S.projects) || []).forEach((p) => p.dept && seen.add(p.dept));
    ((S && S.waitingOnNick) || []).forEach((q) => q.dept && seen.add(q.dept));
    if (!seen.size) REGISTRY.forEach((r) => seen.add(r.id));
    const known = REGISTRY.filter((r) => seen.has(r.id)).sort((a, b) => a.order - b.order).map((r) => r.id);
    const extra = [...seen].filter((id) => !byId[id] && id !== 'nick');
    return known.concat(extra);
  }

  // ---- 釘選：「搬回桌上」的專案（用資料夾路徑當 key，存這台瀏覽器）----
  const PIN_KEY = 'agent-office:pinned';
  const pins = {
    all() { try { const v = JSON.parse(localStorage.getItem(PIN_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
    has(path) { return !!path && pins.all().includes(path); },
    set(path, on) {
      try {
        const list = pins.all().filter((x) => x !== path); if (on) list.push(path);
        localStorage.setItem(PIN_KEY, JSON.stringify(list)); return true;
      } catch (e) { return false; }                   // 被擋（無痕、封鎖網站資料）：這次開著的頁面裡照樣生效
    },
  };
  const memPins = new Set();                          // localStorage 不能用時的後備
  const pinned = (p) => memPins.has(p.path) || pins.has(p.path);
  function pin(p, on) { if (on) memPins.add(p.path); else memPins.delete(p.path); pins.set(p.path, on); }

  // ---- 生命週期：desk（有桌子）或 warehouse（倉庫）----
  // 冷凍：paths.md 狀態欄標了，或 STATUS.md「卡在」寫明暫停／冷凍（例：「⏸ 暫停（Nick 2026-09-12）…Nick 選擇先不動」）→ 放倉庫，不算等你
  const PAUSED_RE = I18N.en ? /⏸|❄|(^|[\s（(【「])(暫停|冷凍|封存)|(^|[\s(\[“"])(paused|frozen|archived|on hold)\b/i : /⏸|❄|(^|[\s（(【「])(暫停|冷凍|封存)/;
  const isFrozen = (p) => !!p.frozen || FROZEN_RE.test(p.state || '') || PAUSED_RE.test(p.blocked || '');
  function stage(p) {
    if (isFrozen(p)) return 'warehouse';
    if ((p.days || 0) >= STALE_DAYS && !pinned(p)) return 'warehouse';
    return 'desk';
  }
  // 這週剛因為沒動搬進倉庫（不含冷凍、不含釘回桌上的）
  const justMoved = (p) => !isFrozen(p) && !pinned(p) && (p.days || 0) >= STALE_DAYS && (p.days || 0) < STALE_DAYS + RECENT_DAYS;

  // 每個部門的桌子：進行中的專案照新鮮度排（最新的在第一張）；沒有進行中專案的部門也留一張「自己的座位」
  function plan(S = S0) {
    const ids = depts(S), desks = {}, warehouse = [];
    ids.forEach((d) => (desks[d] = []));
    (S.projects || []).forEach((p, i) => {
      p._i = i;
      if (!desks[p.dept]) desks[p.dept] = [];
      if (stage(p) === 'warehouse') { warehouse.push(p); p.deskIndex = -1; return; }
      desks[p.dept].push(p);
    });
    Object.values(desks).forEach((list) => { list.sort((a, b) => (a.days || 0) - (b.days || 0) || a._i - b._i); list.forEach((p, k) => (p.deskIndex = k)); });
    return { depts: ids, desks, counts: Object.fromEntries(ids.map((d) => [d, Math.max(1, desks[d].length)])), warehouse };
  }

  // ---- ?stress：在記憶體裡加假的進行中專案（不寫檔、不影響真實資料檔）----
  function applyStress(S, spec) {
    if (!spec) return 0;
    const add = {};
    if (/^\d+$/.test(spec)) depts(S).forEach((d) => (add[d] = +spec));
    else spec.split(',').forEach((part) => { const m = part.trim().match(/^([A-Za-z0-9_-]+)\s*:\s*(\d+)$/); if (m) add[m[1]] = (add[m[1]] || 0) + +m[2]; });
    let n = 0;
    S.departments = S.departments || {}; S.projects = S.projects || [];
    Object.entries(add).forEach(([d, count]) => {
      if (!S.departments[d]) S.departments[d] = byId[d] ? { status: 'ok' } : { status: 'ok', label: d === 'home' ? T('dept.home') : d };
      for (let i = 0; i < Math.min(count, 200); i++) {
        S.projects.push({ dept: d, name: T('stress.name', { dept: label(d, S), i: i + 1 }), path: `D:\\stress\\${d}-${i + 1}`, days: i % STALE_DAYS, private: isPrivate(d),
          updated: '2026-09-10', next: T('stress.next'), blocked: '', stress: true });
        n++;
      }
    });
    S.stress = n;
    return n;
  }
  try { applyStress(S0, new URLSearchParams(location.search).get('stress')); } catch (e) { /* 網址參數壞掉就當沒有 */ }

  // ---- 等你：「卡在」是在等 Nick 動手或決定的（只提到 Nick 的名字、例如引用他說過的話，不算）----
  // ---- 卡住：「卡在」有寫東西，而且 STUCK_DAYS 天以上沒進度（2026-09-13 Nick：「這為什麼會算卡住？我今天一直在處理」）----
  // 有寫卡點但這幾天還在動的，只是「有卡點」，留在進行中
  const STUCK_DAYS = 3;
  const hasObstacle = (p) => !!(p && p.blocked);
  const isStuck = (p) => hasObstacle(p) && (p.days || 0) >= STUCK_DAYS;
  const WAITS_RE = /(等|要|需要|請)\s*Nick|Nick\s*(要|決定|確認|拍板|動手|自己|同意|選)|等你|你決定|你確認/;
  // 英文版另外認：「Waiting on Nick」「Nick to decide」「needs Nick」「your call」這類寫法（只是提到 Nick 的名字不算）
  const WAITS_EN = /\b(waiting on|waits on|waiting for|needs|need|ask|asks)\s+Nick\b|\bNick\s+(to\s+(decide|confirm|approve|pick|choose|review|sign off)|needs to|has to|must)\b|\bwaiting on you\b|\byour call\b/i;
  const waitsOnNick = (p) => !!p && !isFrozen(p) && (WAITS_RE.test(p.blocked || '') || (I18N.en && WAITS_EN.test(p.blocked || '')));

  // ---- 辦公室小物件的訊號（2026-09-13）：排程機櫃、等你的信封、點子盆栽、研究白板、決策布告欄 ----
  // 只用數量與日期（OFFICE_STATE.office，見 data/sample/office-state.js 開頭說明）；「現在」一律用資料讀取時間 generatedAt（跟專案天數同一個基準）
  const DAY = 86400000;
  const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
  const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  // 照字面讀「寫下來的當地時間」（忽略 +08:00 這種時區尾巴）：資料是在 Nick 的電腦上用當地時間寫的，換時區的瀏覽器看也不會差一天
  const parseDay = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(s || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3], m[4] != null ? +m[4] : 12, m[5] != null ? +m[5] : 0) : null;
  };
  const SHORT = { scan: T('sched.short.scan'), research: T('sched.short.research') };
  function signals(S = S0) {
    const O = (S && S.office) || {};
    const now = parseDay(S && S.generatedAt) || new Date();
    const daysSince = (d) => Math.max(0, Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / DAY));
    const schedules = (O.schedules || []).map((s) => {
      const d = parseDay(s.lastRun), ok = s.ok === true ? true : s.ok === false ? false : null;
      const state = ok === true ? 'ok' : ok === false ? 'late' : 'unknown';
      const ago = d ? daysSince(d) : null;
      const when = d ? `${md(d)}${/[T ]\d{2}:\d{2}/.test(s.lastRun) ? ' ' + hm(d) : ''}` : '';
      const text = !d ? T('sched.unknown', { label: s.label }) : state === 'late' ? T('sched.late', { label: s.label, when, ago }) : T('sched.ok', { label: s.label, when });
      return { id: s.id, label: s.label, short: SHORT[s.id] || String(s.label || s.id).slice(0, I18N.en ? 8 : 2), state, lastRun: d, ago, text, icon: { ok: '✅', late: '🔴', unknown: '⚪' }[state] };
    });
    const projects = (S && S.projects) || [];
    const listN = ((S && S.waitingOnNick) || []).length, projN = projects.filter(waitsOnNick).length;
    const mail = { count: listN + projN, list: listN, projects: projN };
    const ideas = O.ideas ? { count: O.ideas.count | 0, old: O.ideas.oldCount | 0, frozen: O.ideas.frozen | 0, known: true } : { count: 0, old: 0, frozen: 0, known: false };
    const rd = O.research && parseDay(O.research.latest);
    const research = rd ? { date: rd, label: md(rd), ago: daysSince(rd), isNew: daysSince(rd) <= 3 } : { date: null, label: '', ago: null, isNew: false };
    const dd = O.decisions && parseDay(O.decisions.date);
    const decisions = O.decisions && O.decisions.latest ? { latest: O.decisions.latest, date: dd, label: dd ? md(dd) : '', count: O.decisions.count | 0 } : null;
    const texts = {
      rack: schedules.length ? schedules.map((s) => s.text).join('\n') : T('sig.rackNone'),
      mail: mail.count ? T('sig.mail', { count: mail.count, list: listN }) : T('sig.mailNone'),
      ideas: !ideas.known ? T('sig.ideasUnknown') : ideas.count ? T('sig.ideas', { count: ideas.count, old: ideas.old }) : T('sig.ideasNone'),
      whiteboard: research.date ? T('sig.research', research) : T('sig.researchNone'),
      notice: decisions ? T('sig.notice', decisions) : T('sig.noticeNone'),
    };
    return { schedules, mail, ideas, research, decisions, texts, late: schedules.filter((s) => s.state === 'late').length };
  }

  window.ORG = { REGISTRY, byId, STALE_DAYS, RECENT_DAYS, STUCK_DAYS, hasObstacle, isStuck, label, color, colorHex, isPrivate, character, looks, depts, stage, isFrozen, justMoved, pinned, pin, plan, applyStress, waitsOnNick, signals };
})();
