// 導演：角色的行為、事件、鏡頭、HUD。依賴 THREE、MOCHI、ORG、WORLD、window.OFFICE_STATE。
// 部門清單、名字、顏色、角色都來自 org.js（登記表＋資料），這裡不寫死部門。
(function () {
  const T = THREE;
  const { toon, mk } = window.MOCHI;
  const { Person } = window.PEOPLE;
  const ORG = window.ORG;
  const I18N = window.I18N || { en: false, t: (k) => k, FONT: '"Noto Sans TC","Microsoft JhengHei",sans-serif' };
  const tr = I18N.t;
  const BUILD = window.AO_BUILD || {};                       // 作品集版的 build 預設（clock／weekday）；本機版沒有
  const reduce =window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s) => document.querySelector(s);

  // ---------- renderer ----------
  const canvas = $('#gl');
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
  catch (e) { $('#nogl').hidden = false; return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = T.sRGBEncoding;
  const scene = new T.Scene();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  // ---------- state + plan：誰有桌子（進行中）、誰在倉庫；辦公室照這個蓋 ----------
  const S = JSON.parse(JSON.stringify(window.OFFICE_STATE));
  const PLAN = ORG.plan(S);
  const world = window.WORLD.build(scene, PLAN);
  world.setWarehouse(PLAN.warehouse);

  // ---------- today's place（places.js）：每天一個世界各地的地方＋天氣；🎲 可以換 ----------
  // 預覽用網址參數：?place=tokyo&weather=rain&hour=22（hour 只改場景的光線，不改誰在辦公室）
  const PL = window.PLACES;
  const qs = new URLSearchParams(location.search);
  const urlPlace = PL.byId(qs.get('place')), urlWx = PL.WEATHER[qs.get('weather')] ? qs.get('weather') : null;
  const urlHour = qs.has('hour') && isFinite(parseFloat(qs.get('hour'))) ? Math.max(0, Math.min(24, parseFloat(qs.get('hour')))) % 24 : null;
  let dayStr = PL.dateKey(new Date());
  const overrideKey = () => 'agent-office:place:' + dayStr;     // 🎲 換過的地方只算今天，明天自動回到當天的地方
  function readOverride() { try { const v = JSON.parse(localStorage.getItem(overrideKey()) || 'null'); return v && PL.byId(v.place) ? v : null; } catch (e) { return null; } }
  function writeOverride(v) { try { if (v) localStorage.setItem(overrideKey(), JSON.stringify(v)); else localStorage.removeItem(overrideKey()); } catch (e) { /* 被擋也照樣能換，只是不記 */ } }
  function todays() { const d = new Date(), p = PL.placeFor(d); return { place: p, weather: PL.weatherFor(p, d), mode: 'today' }; }
  function resolveWhere() {
    if (urlPlace || urlWx) { const p = urlPlace || todays().place; return { place: p, weather: urlWx || PL.weatherFor(p, new Date()), mode: 'url' }; }
    const o = readOverride();
    if (o) { const p = PL.byId(o.place); return { place: p, weather: PL.WEATHER[o.weather] ? o.weather : PL.weatherFor(p, new Date()), mode: 'reroll' }; }
    return todays();
  }
  let where = resolveWhere();
  function usePlace(w) {
    where = w; world.setPlace(w.place, w.weather);
    document.documentElement.style.setProperty('--accent', w.place.accent || '#2f64c8');
    document.body.dataset.place = w.place.id; document.body.dataset.weather = w.weather;
    lastLoc = ''; if (typeof applyTime === 'function' && hourReady) hour = applyTime();
  }
  let lastLoc = '', hourReady = false;

  // ---------- time: the scene follows the city's real local time; who is at the office follows Nick's own clock ----------
  const weekendUI = { mode: new URLSearchParams(location.search).get('weekday') === '1' || (BUILD.weekday && qs.get('weekday') !== '0') ? 'weekday' : 'auto' };   // 預覽用：?weekday=1 週末也當平日（Nick 會在）；作品集版預設就是平日
  const nowHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
  // 上下班、加班、自動事件：永遠是 Nick 自己的時間（預覽用 ?clock=10.5 假裝現在幾點，半夜也能截到上班的畫面）
  // 作品集版（AO_BUILD.clock）：不管訪客幾點打開，都從上午那個時間開始、照真實速度往前走（示範忙碌的上班日）
  const urlClock = qs.has('clock') && isFinite(parseFloat(qs.get('clock'))) ? parseFloat(qs.get('clock')) % 24 : null;
  const t0 = performance.now();
  const buildClock = urlClock == null && isFinite(parseFloat(BUILD.clock)) ? parseFloat(BUILD.clock) : null;
  const hourNow = () => (urlClock != null ? urlClock : buildClock != null ? (buildClock + (performance.now() - t0) / 3600000) % 24 : nowHour());
  const cityHour = () => (urlHour != null ? urlHour : PL.hourIn(where.place.tz));
  let cityH = 12;
  const fmt = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  let lastBg = '';
  const $loc = { name: $('#loc-name'), wx: $('#loc-wx'), time: $('#loc-time'), back: $('#loc-back'), roll: $('#loc-roll'), sky: $('#skyfx') };
  function applyTime() {
    if (where.mode !== 'url' && PL.dateKey(new Date()) !== dayStr) { dayStr = PL.dateKey(new Date()); usePlace(resolveWhere()); }   // 過了午夜：換成新的一天的地方
    cityH = cityHour();
    const s = world.setTime(cityH), night = s.lamp > 0.6;
    const bg = `radial-gradient(120% 90% at 50% 35%, ${s.bg[0]} 0%, ${s.bg[1]} 100%)`;
    if (bg !== lastBg) { document.body.style.background = bg; lastBg = bg; }
    document.body.classList.toggle('night', night);
    if ($loc.sky) $loc.sky.style.opacity = s.weather.aurora ? (0.85 * Math.max(0, Math.min(1, (s.star - 0.2) / 0.6))).toFixed(2) : '0';
    const w = PL.weatherLabel(where.weather, s.star > 0.3 || night);
    const key = [where.place.id, w.label, fmt(cityH), where.mode].join('|');
    if (key !== lastLoc && $loc.name) {
      lastLoc = key;
      // 手機收成一行時只留城市名、「當地 18:23」（loc-pre／loc-cty／loc-pv 藏起來，展開才看得到）
      const e = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      $loc.name.innerHTML = `<span class="loc-pre">${tr('loc.pre')}</span>${e(where.place.name)}<span class="loc-cty">${tr('loc.sep')}${e(where.place.country)}</span>`;
      $loc.wx.textContent = `${w.icon} ${w.label}`;
      $loc.time.innerHTML = `${tr('loc.local', { time: fmt(cityH) })}${urlHour != null ? `<span class="loc-pv">${tr('loc.preview')}</span>` : ''}`;
      $loc.back.hidden = where.mode === 'today';
    }
    return hourNow();
  }
  usePlace(where);
  // 地點卡高度會變（按鈕換行、手機版），下一步面板跟著往下排，不會疊在一起
  const locEl = $('#loc');
  if (locEl) { const setH = () => document.documentElement.style.setProperty('--loc-h', locEl.offsetHeight + 'px'); setH(); if (window.ResizeObserver) new ResizeObserver(setH).observe(locEl); }
  if ($loc.roll) $loc.roll.addEventListener('click', () => {
    const others = PL.list.filter((p) => p.id !== where.place.id), p = others[(Math.random() * others.length) | 0];
    const w = { place: p, weather: PL.pickWeather(p, Math.random()), mode: where.mode === 'url' ? 'url' : 'reroll' };
    if (w.mode === 'reroll') writeOverride({ place: p.id, weather: w.weather });
    usePlace(w);
  });
  if ($loc.back) $loc.back.addEventListener('click', () => { writeOverride(null); usePlace(todays()); });
  // 手機：地點卡收成一行，點一下（按鈕以外的地方）展開／收起
  const MQ = window.matchMedia('(max-width:760px)'), mobile = () => MQ.matches;
  const locTog = $('#loc-tog');
  if (locEl && locTog) locEl.addEventListener('click', (e) => {
    if (!mobile() || e.target.closest('.loc-btn')) return;
    const on = !locEl.classList.contains('open');
    locEl.classList.toggle('open', on); locTog.setAttribute('aria-expanded', String(on)); locTog.setAttribute('aria-label', on ? tr('html.locClose') : tr('html.locOpen'));
  });

  // ---------- state ----------
  S.departments = S.departments || {}; S.waitingOnNick = S.waitingOnNick || []; S.projects = S.projects || [];
  S.queue = S.waitingOnNick.slice(); S.board = null; S.warnSince = {};
  let clock = 0;
  Object.keys(S.departments).forEach((d) => { if (S.departments[d].status === 'warn') S.warnSince[d] = -6; });

  const DEPTS = PLAN.depts;
  const GUEST = { cap: tr('guest.cap'), glasses: tr('guest.glasses') };
  const nameOf = (id) => GUEST[id] || ORG.label(id, S);
  const colorOf = (id) => (id === 'nick' ? 0xd9d6cf : GUEST[id] ? 0xb4bac4 : ORG.color(id));
  const hexOf = (id) => '#' + new T.Color(colorOf(id)).getHexString();
  const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // KayKit 上班族：一個部門一個角色（身體、髮型、髮色、配件在 org.js 的登記表；衣服是部門色）
  // Nick：法師的身體（黑色短髮）＋眼鏡＋深藍上衣，不戴識別證——一眼就知道是老闆
  // 造型可以在「換造型」面板改（ORG.looks，只存這台瀏覽器）；CAST 只記 id，造型每次從 ORG.looks.get 拿
  const CAST = ['nick'].concat(DEPTS).map((id) => ({ id }));
  // 客人：送信員（騎士身體、深色頭髮、棒球帽、卡其制服）、研究員（盜賊身體、灰髮、眼鏡、抱一本書）
  const GUEST_LOOK = { cap: { body: 'Knight', hair: '#3a2a22', acc: ['cap'], color: 0xb58b5a, pants: 0x4a3f33, accent: 0x5a4632 },
    glasses: { body: 'Rogue', hair: '#b9b4ad', acc: ['glasses', 'book'], color: 0xf0ece4, pants: 0x55606e } };
  // clothes change every day: seeded by the date, so everyone looks the same all day and different tomorrow
  const today = new Date(), dayKey = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  const seeded = (str) => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) % 10000) / 10000; };
  const PANTS = [0x3b4a6b, 0x5a4632, 0x2f3a2f, 0x444a55, 0x7a6a58, 0x2e3e5e, 0x6b3b4a];
  const TOPS_ANY = [0xe8687f, 0x5b8def, 0x4fa57e, 0xf5c83a, 0x9a7ee0, 0xf29a6b, 0x7cc4f0, 0x86c47e, 0xd9793b];
  const weekend = () => (weekendUI.mode === 'auto' ? [0, 6].includes(new Date().getDay()) : weekendUI.mode === 'weekend');
  const TOPS = { nick: [0x2f3b55, 0x283349, 0x33405e] };      // Nick 永遠是深藍系
  function outfit(id) {
    const r = seeded(id + ':' + dayKey), pick = (arr) => arr[Math.floor(r() * arr.length)];   // same outfit all day, new one tomorrow
    const top = DEPTS.includes(id) ? '#' + new T.Color(ORG.color(id)).offsetHSL((r() - 0.5) * 0.04, (r() - 0.5) * 0.15, (r() - 0.5) * 0.24).getHexString() : pick(TOPS[id] || TOPS_ANY);
    return { color: top, pants: pick(PANTS) };
  }
  // 造型（ORG.looks）＋今天的衣服 → Person 要的 look；Nick 在面板選了上衣顏色就用那個
  function lookFor(id) {
    const L = ORG.looks.get(id), o = outfit(id);
    return { body: L.body, style: L.style, hair: L.hair, acc: L.acc, cute: L.cute, color: id === 'nick' && L.shirt ? L.shirt : o.color, pants: o.pants, accent: id === 'nick' ? null : ORG.color(id) };
  }
  const projectsOf = (dept) => S.projects.filter((p) => p.dept === dept);
  const activeOf = (dept) => PLAN.desks[dept] || [];                    // 有桌子的（進行中＋釘回桌上的）
  const desksOf = (dept) => world.deptDesks[dept] || [];
  const deskOfProject = (p) => (p.deskIndex >= 0 ? desksOf(p.dept)[p.deskIndex] : null);
  const status = (d) => (S.departments[d] ? S.departments[d].status : 'ok');
  const sleepy = (d) => { const ps = projectsOf(d); return ps.length > 0 && Math.min(...ps.map((p) => p.days || 0)) >= 21; };
  // 坐哪張桌子：最新鮮的進行中專案那張；沒有進行中專案就坐部門自己的第一張
  const workDesk = (spec) => {
    if (spec.id === 'nick') return world.desks.nick;
    const ps = activeOf(spec.id); if (!ps.length) return desksOf(spec.id)[0];
    const fresh = ps.reduce((a, b) => ((b.days || 0) < (a.days || 0) ? b : a)); return deskOfProject(fresh) || desksOf(spec.id)[0];
  };

  const rnd = (a, b) => a + Math.random() * (b - a);
  const faceTo = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
  const wrap = (x) => { while (x > Math.PI) x -= Math.PI * 2; while (x < -Math.PI) x += Math.PI * 2; return x; };

  // ---------- agents ----------
  const agents = [];
  class Agent {
    constructor(spec, mochi, at) {
      this.spec = spec; this.id = spec.id; this.m = mochi; this.guest = !!spec.guest;
      this.pos = new T.Vector3(at[0], 0, at[1]); this.heading = 0; this.target = 0;
      this.tasks = []; this.cur = null; this.path = null; this.speed = this.guest ? 2.1 : 1.7; this.cheer = false;
      this.off = Math.random(); this.place = null; // off: staggers when each person arrives / leaves
      scene.add(mochi.root); world.enableShadows(mochi.root); agents.push(this);
    }
    go(x, z) { this.tasks.push({ k: 'walk', to: [x, z] }); return this; }
    act(anim, dur, face, tick) { this.tasks.push({ k: 'act', anim, dur, face, tick }); return this; }
    call(fn) { this.tasks.push({ k: 'call', fn }); return this; }
    interrupt() { this.tasks.length = 0; this.cur = null; this.path = null; }
    start(c) {
      if (c.k === 'walk') { this.path = world.findPath(this.pos.x, this.pos.z, c.to[0], c.to[1]); this.m.setAnim('walk'); }
      else if (c.k === 'act') { c.left = c.dur; c.t = 0; this.m.setAnim(c.anim); if (c.face != null) this.target = c.face; }
    }
    update(dt, t) {
      if (!this.cur) {
        if (!this.tasks.length && !this.guest) decide(this);
        this.cur = this.tasks.shift() || null;
        if (this.cur) this.start(this.cur); else if (!this.guest) this.m.setAnim('sit');
      }
      const c = this.cur;
      if (c && c.k === 'walk') {
        let step = this.speed * dt;
        while (step > 0 && this.path && this.path.length) {
          const [px, pz] = this.path[0], dx = px - this.pos.x, dz = pz - this.pos.z, dist = Math.hypot(dx, dz);
          if (dist < 1e-4) { this.path.shift(); continue; }
          const s = Math.min(step, dist);
          this.pos.x += (dx / dist) * s; this.pos.z += (dz / dist) * s; this.m.walkPhase += s * 2.4; step -= s;
          this.target = Math.atan2(dx, dz);
          if (s >= dist) this.path.shift();
        }
        if (!this.path || !this.path.length) this.cur = null;
      } else if (c && c.k === 'act') {
        c.t += dt; c.left -= dt; if (c.tick) c.tick(c.t, c.dur);
        if (c.left <= 0) this.cur = null;
      } else if (c && c.k === 'call') { c.fn(this); this.cur = null; }
      this.heading += wrap(this.target - this.heading) * Math.min(1, dt * 10);
      this.m.root.position.copy(this.pos); this.m.root.rotation.y = this.heading;
      if (this.follower) {
        const f = this.follower; f.position.set(this.pos.x + Math.sin(this.heading) * 0.55, 0, this.pos.z + Math.cos(this.heading) * 0.55); f.rotation.y = this.heading;
      }
      this.m.update(dt, t);
    }
    remove() { scene.remove(this.m.root); if (this.follower) scene.remove(this.follower); agents.splice(agents.indexOf(this), 1); }
  }
  const byId = {};
  let castReady = false;
  function spawnCast() {
    castReady = true;
    CAST.forEach((spec) => {
      const d = workDesk(spec);
      const a = byId[spec.id] = new Agent(spec, new Person(lookFor(spec.id)), d.seat);
      if (placeFor(a) === 'away') { a.pos.set(world.spawn[0], 0, world.spawn[1]); hide(a); }   // 開起來時已經下班的人，就不在辦公室裡
    });
    makeNameTags();
    // 預覽用：?pose=work:type,biz:sleep 讓角色一開始就在座位上做那個動作（截圖檢查坐姿、椅子高度用）
    if (qs.has('pose')) qs.get('pose').split(',').forEach((kv) => { const [id, an] = kv.split(':'); const a = byId[id]; if (a && an) { a.interrupt(); a.act(an, 1e9, 0); } });
    if (qs.has('lineup')) lineup(qs.get('lineup'));
    castListeners.forEach((fn) => fn());
  }
  const castListeners = [];

  // ---------- 換造型：只重蓋那一個人的模型，位置、正在做的事、動作都接著 ----------
  function rebuildLook(id) {
    const a = byId[id]; if (!a) return false;
    const old = a.m, np = new Person(lookFor(id));
    np.setAnim(old.anim); np.animT = old.animT; np.walkPhase = old.walkPhase;
    if (old.clip && np.clip && old.clip.getClip() === np.clip.getClip()) np.clip.time = old.clip.time;   // 動作接著同一格
    np.snap();
    np.root.position.copy(old.root.position); np.root.rotation.copy(old.root.rotation); np.root.visible = old.root.visible;
    scene.remove(old.root); scene.add(np.root); world.enableShadows(np.root);
    a.m = np; old.dispose();
    np.update(0, clock);
    return true;
  }
  // 預覽用：?lineup=front（或 side、back）[:動作[:id]] 把全部角色排成一排站在主辦公室南邊的空地上，鏡頭正對；第三段給 id 就拉近那個人
  // 例：?lineup=front:walk、?lineup=side:sit:chief（坐姿沒有椅子，只是看頭髮）。不影響資料，重新整理就回原狀
  const LINEUP = { gap: 1.05 };
  function lineup(spec) {
    const [dir = 'front', anim = 'idle', who] = String(spec || '').split(':');
    const face = { front: 0, side: Math.PI / 2, back: Math.PI, three: Math.PI / 5 }[dir] ?? 0;
    const b = world.buildings[0], z = b.z1 + 1.1, ids = CAST.map((c) => c.id).filter((id) => byId[id]);
    const x0 = (b.x0 + b.x1) / 2 - ((ids.length - 1) * LINEUP.gap) / 2;
    auto && (autoT = 1e9);                                        // 排隊時不跑自動事件
    S.board = null; SHOW.big = false; document.body.classList.add('lineup');   // 大螢幕、面板收起來（截圖只看人）
    if (world.surround && world.surround.group) world.surround.group.visible = false;   // 鏡頭會退到城市的房子裡，城市先藏起來
    ids.forEach((id, i) => {
      const a = byId[id]; show(a); a.interrupt();
      a.pos.set(x0 + i * LINEUP.gap, 0, z); a.heading = a.target = face;
      a.act(anim, 1e9, face); a.lineup = true;
      a.cur = null; a.update(0, clock); a.m.snap();                // 馬上開始這個動作（截圖時不會停在淡入的半路）
    });
    const k = who ? ids.indexOf(who) : -1;
    setFollow(null); atHome = false;
    if (k >= 0) { goal.target.set(x0 + k * LINEUP.gap, 0.62, z); goal.dist = 4.2; goal.pitch = rad(10); }
    else { goal.target.set(x0 + ((ids.length - 1) * LINEUP.gap) / 2, 0.55, z); goal.dist = fitDist(ids.length * LINEUP.gap / 2 + 0.4, 0.9); goal.pitch = rad(9); }
    goal.yaw = 0;
    if (qs.has('zoom') && isFinite(parseFloat(qs.get('zoom')))) goal.dist *= parseFloat(qs.get('zoom'));
    if (qs.has('yaw') && isFinite(parseFloat(qs.get('yaw')))) goal.yaw = rad(parseFloat(qs.get('yaw')));
    view.yaw = goal.yaw; view.pitch = goal.pitch; view.dist = goal.dist; view.target.copy(goal.target);
  }

  // ---------- behaviour: where each person should be, then what they do there ----------
  const WORK = [8.5, 18.5];                        // office hours by the real clock (preview hour when previewing)
  const overtime = (id) => !!(S.departments[id] && S.departments[id].overtime);
  // 'office' 或 'away'：下班、週末的人從門口走出去，就不在畫面上了
  function placeFor(a) {
    if (S.board) return 'office';
    if (a.id === 'nick' && weekend()) return 'away';
    if (a.id !== 'nick' && status(a.id) === 'alert') return 'office';   // 🔴 departments stay at the office
    if (overtime(a.id)) return 'office';                                // 下班後還有 commit：留下來加班
    const h = hourNow(), start = WORK[0] + a.off * 0.5, end = WORK[1] + a.off * 0.6;
    return h >= start && h < end ? 'office' : 'away';
  }
  function hide(a) { a.hidden = true; a.m.root.visible = false; }
  function show(a) { a.hidden = false; a.onLens = false; a.m.root.visible = true; }
  function decideAway(a) {
    if (a.hidden) { a.act('idle', 6); return; }
    a.go(...world.entryFor(a.pos.x, a.pos.z)).go(...world.spawn).call((g) => hide(g)).act('idle', 6);
  }
  function decide(a) {
    const id = a.id;
    a.place = placeFor(a);
    if (a.place === 'away') { decideAway(a); return; }
    if (a.hidden) { const d0 = workDesk(a.spec); a.pos.set(world.spawn[0], 0, world.spawn[1]); show(a); a.go(...world.entryFor(d0.x, d0.z)); }   // 從自己那棟的門口走進來上班
    if (S.board) {
      const bs = world.boardSeat(Math.max(0, CAST.findIndex((c) => c.id === id))), seat = bs.at;
      a.go(...seat).act(bs.sit ? 'sit' : 'idle', 1e9, faceTo(seat, world.boardCenter));
      return;
    }
    const qi = S.queue.findIndex((q) => q.dept === id);
    if (qi >= 0) {
      const slot = world.queueSlots[Math.min(qi, world.queueSlots.length - 1)];
      a.go(...slot).act('queue', 1e9, faceTo(slot, world.nickDoor));
      return;
    }
    if (a.cheer) { a.cheer = false; a.act('cheer', 2.6); return; }
    const desk = workDesk(a.spec), seat = desk.seat;
    if (id === 'nick') {
      a.go(...seat).act('type', rnd(6, 10), 0);
      if (S.queue.length) a.act('wave', 1.6, faceTo(seat, world.queueSlots[0]));
      return;
    }
    const st = status(id);
    if (st === 'alert') { a.go(...seat).act('worry', 1.0, 0).go(seat[0] - 0.8, seat[1]).act('worry', 0.6, Math.PI).go(seat[0] + 0.8, seat[1]).go(...seat); return; }
    if (sleepy(id)) { a.go(...seat).act('sleep', rnd(9, 14), 0).act('stretch', 1.4, 0).act('type', 3, 0); return; }
    if (st === 'warn') { a.go(...seat).act('scratch', rnd(2.5, 3.5), 0).act('type', rnd(3, 5), 0); return; }
    a.go(...seat).act('type', rnd(6, 11), 0);
    const r = Math.random();
    if (r < 0.22) a.go(...world.pantry).act('coffee', 3.2, -Math.PI / 2).go(...seat);
    else if (r < 0.36) a.act('stretch', 1.4, 0);
    else if (r < 0.5) {
      const others = CAST.filter((s) => s.id !== id && s.id !== 'nick' && !S.queue.some((q) => q.dept === s.id));
      const o = others[(Math.random() * others.length) | 0];
      if (!o) return;
      const s2 = workDesk(o).seat, spot = [s2[0] + 0.7, s2[1]];
      a.go(...spot).act('chat', 3, faceTo(spot, s2)).go(...seat);
    }
  }

  // ---------- events ----------
  // 「剛剛發生」面板拿掉了；最新一句只留給大螢幕底下的跑馬燈
  const logs = [];
  function log(msg) { logs.unshift(msg); logs.length = Math.min(logs.length, 5); }
  function guest(acc) {
    const a = new Agent({ id: acc, guest: true }, new Person(GUEST_LOOK[acc]), world.spawn);
    a.m.setAnim('walk'); tagFor(a); return a;
  }
  const EV = {
    scan() {
      if (agents.some((a) => a.id === 'cap')) return;
      Object.values(world.desks).forEach((d) => (d.mail.visible = false));
      const g = guest('cap');
      const cart = new T.Group(); cart.add(mk(new T.BoxGeometry(0.42, 0.26, 0.34), toon(0x8a929e), 0, 0.26, 0, 0.04));
      cart.add(mk(new T.BoxGeometry(0.34, 0.08, 0.26), toon(0xffffff), 0, 0.42, 0, 0.04));
      [[-0.15, -0.12], [0.15, -0.12], [-0.15, 0.12], [0.15, 0.12]].forEach(([x, z]) => cart.add(mk(new T.SphereGeometry(0.045, 10, 8), toon(0x3a3f48), x, 0.045, z)));
      scene.add(cart); world.enableShadows(cart); g.follower = cart;
      // 每個部門一份（發到它第一張桌子）＋Nick；照所在的建築排，分館的最後送
      const route = [world.desks.nick].concat(DEPTS.map((d) => desksOf(d)[0]).filter(Boolean)).sort((p, q) => (p.building || 0) - (q.building || 0) || p.z - q.z);
      let inB = 0; g.go(...world.entry);
      route.forEach((d) => {
        const b = d.building || 0;
        if (b !== inB) { g.go(...world.entryFor(d.x, d.z)); inB = b; }
        g.go(...d.front).act('drop', 0.6, Math.PI, (k) => { if (k > 0.3) d.mail.visible = true; });
      });
      const lastD = route[route.length - 1];
      g.go(...world.entryFor(lastD.x, lastD.z)).go(...world.spawn).call((a) => a.remove());
      log(tr('log.scan', { n: route.length }));
    },
    research() {
      if (agents.some((a) => a.id === 'glasses')) return;
      world.whiteboard.clear();
      const g = guest('glasses');
      g.go(...world.entry).go(...world.research).act('write', 8, -Math.PI / 2, (k, dur) => world.whiteboard.draw(k / dur)).go(...world.entry).go(...world.spawn).call((a) => a.remove());
      log(tr('log.research'));
    },
    commit(dept) {
      if (S.source === 'real') {                                         // 真實資料：只替今天真的有 commit 的部門歡呼，不改任何天數
        const real = Object.keys(S.commitsToday || {}).filter((k) => S.commitsToday[k] > 0 && byId[k]);
        if (!real.length) return;
        dept = dept && real.includes(dept) ? dept : real[(Math.random() * real.length) | 0];
        const a = byId[dept]; a.cheer = true;
        if (!S.board && !S.queue.some((q) => q.dept === dept)) a.interrupt();
        log(tr('log.commitsToday', { name: nameOf(dept), n: S.commitsToday[dept] }));
        return;
      }
      const pool = DEPTS.filter((d) => d !== 'chief' && activeOf(d).length);
      dept = dept || pool[(Math.random() * pool.length) | 0];
      const ps = activeOf(dept || ''); if (!ps.length || !byId[dept]) return;          // 示範：只替有桌子的專案 commit（倉庫裡的不動）
      const stale = ps.filter((p) => p.days > 0), p = (stale.length ? stale : ps)[(Math.random() * (stale.length || ps.length)) | 0];
      p.days = 0; refreshDesks();
      const a = byId[dept]; a.cheer = true;
      if (!S.board && !S.queue.some((q) => q.dept === dept)) a.interrupt();
      log(tr('log.commit', { name: nameOf(dept), project: p.name }));
    },
    addWaiting(dept) {
      const pool = DEPTS.filter((d) => d !== 'chief' && byId[d] && !S.queue.some((q) => q.dept === d));
      dept = dept || pool[(Math.random() * pool.length) | 0]; if (!dept || !byId[dept]) return;
      S.queue.push({ dept, label: tr('log.sampleItem') }); byId[dept].interrupt(); byId.nick.interrupt();
      log(tr('log.addWaiting', { name: nameOf(dept) })); renderHud();
    },
    handle() {
      const q = S.queue.shift(); if (!q) return;
      [q].concat(S.queue).forEach((r) => byId[r.dept] && byId[r.dept].interrupt()); byId.nick.interrupt();
      log(tr('log.handle', { name: nameOf(q.dept) })); renderHud();
    },
    board() {
      if (S.board) return;
      S.board = { until: clock + 16 }; CAST.forEach((s) => byId[s.id] && byId[s.id].interrupt());
      log(tr('log.board'));
    },
    cycle(dept) {
      const next = { ok: 'warn', warn: 'alert', alert: 'ok' }[status(dept)];
      S.departments[dept].status = next; if (next === 'warn') S.warnSince[dept] = clock;
      if (!S.board && !S.queue.some((q) => q.dept === dept)) byId[dept].interrupt();
      log(tr('log.cycle', { name: nameOf(dept), icon: ICON[next] })); renderHud();
    },
  };

  // ---------- desk props follow the data ----------
  // 桌上跟著資料變：今天有進度（days 0）→ 冒煙的咖啡；7～13 天沒動 → 薄薄一層灰；14 天以上（釘回桌上的，其他都搬進倉庫了）→ 厚灰＋蜘蛛網
  // 螢幕上的專案名、卡住的紅色便利貼在蓋辦公室時就畫好（world.js）；私密部門的螢幕永遠只顯示 🔒
  function refreshDesks() {
    DEPTS.forEach((d) => activeOf(d).forEach((p) => {
      const desk = deskOfProject(p); if (!desk) return;
      const days = p.days || 0;
      desk.coffee.visible = days === 0;
      desk.dustLight.visible = days >= 7 && days < ORG.STALE_DAYS;
      desk.dust.visible = days >= ORG.STALE_DAYS;
    }));
  }
  refreshDesks();
  // 🔴 紅燈、⚠️ 文件堆：放在角色現在坐的那張桌子（最新鮮的專案）
  function updateProps(t) {
    DEPTS.forEach((d) => {
      const list = desksOf(d); if (!list.length) return;
      const st = status(d), lead = workDesk({ id: d });
      const n = st === 'warn' ? Math.min(6, 1 + Math.floor((clock - (S.warnSince[d] || clock)) / 3)) : 0;
      list.forEach((desk) => {
        const on = desk === lead;
        desk.lamp.visible = on && st === 'alert';
        if (desk.lamp.visible) { const blink = Math.sin(t * 6) > -0.3; desk.bulb.visible = blink; desk.halo.visible = blink; desk.halo.scale.setScalar(1 + Math.sin(t * 6) * 0.25); }
        desk.stack.children.forEach((s, i) => (s.visible = on && i < n));
      });
    });
    if (S.board && clock > S.board.until) { S.board = null; CAST.forEach((s) => byId[s.id] && byId[s.id].interrupt()); log(tr('log.boardEnd')); }
  }

  // ---------- HUD ----------
  const ICON = { ok: '✅', warn: '⚠️', alert: '🔴' };
  const LABEL = { ok: tr('status.ok'), warn: tr('status.warn'), alert: tr('status.alert') };
  // 「今天」面板：部門燈號（唯讀）＋今天幾個 commit；點一個部門 → 下一步清單只看那個部門
  const deptList = $('#depts');
  const pickDept = (d) => { if (window.BOARD) window.BOARD.filter(d); if (window.SHEETS && mobile()) window.SHEETS.open('next'); };   // 手機：切到「下一步」看篩過的清單
  deptList.innerHTML = DEPTS.map((d, i) => `
    <li><button type="button" class="dept" data-dept="${escH(d)}">
      <span class="dot" style="background:${hexOf(d)}"></span>
      <span class="nm">${escH(nameOf(d))}<small data-sub="${i}"></small></span>
      <span class="chip" data-chip="${i}"></span></button></li>`).join('');
  const hudEls = DEPTS.map((d, i) => ({ d, chip: deptList.querySelector(`[data-chip="${i}"]`), sub: deptList.querySelector(`[data-sub="${i}"]`) }));
  deptList.addEventListener('click', (e) => { const b = e.target.closest('[data-dept]'); if (b) pickDept(b.dataset.dept); });
  function renderHud() {
    hudEls.forEach(({ d, chip, sub }) => {
      const st = status(d); chip.textContent = `${ICON[st]} ${LABEL[st]}`; chip.dataset.st = st;
      const ps = projectsOf(d), n = (S.commitsToday || {})[d] || 0;
      const stuck = ps.filter(window.ORG.isStuck).length, stored = ps.length - activeOf(d).length;
      const parts = [!ps.length ? tr('hud.noProjects') : activeOf(d).length ? tr('hud.desks', { n: activeOf(d).length }) : tr('hud.noActive')];
      if (stored) parts.push(tr('hud.warehouse', { n: stored }));
      if (stuck) parts.push(tr('hud.stuck', { n: stuck }));
      if (S.source === 'real') parts.push(n ? tr('hud.commitsToday', { n }) : tr('hud.noCommits'));
      sub.textContent = parts.join(' · ');
    });
    const when = S.generatedAt ? new Date(S.generatedAt) : null;
    const el = $('#today-when');
    if (el) el.textContent = S.source === 'real' && when && !isNaN(when)
      ? tr('hud.readAt', { time: `${when.getMonth() + 1}/${when.getDate()} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}` })
      : tr('hud.demo');
  }
  renderHud();

  // 辦公室自己會動（送信、研究員、歡呼、開會），但不再有按鈕；真實資料不會被這些動畫改掉
  const auto = !reduce; let autoT = 4, autoI = 0;
  const AUTO = S.source === 'real' ? ['scan', 'commit', 'research', 'commit', 'board'] : ['scan', 'commit', 'research', 'addWaiting', 'board', 'commit', 'handle'];

  // ---------- camera: free 360 orbit + preset angles ----------
  const cam = new T.PerspectiveCamera(30, 1, 0.3, 1500);          // far 1500：城市地面一路到霧裡（霧最遠 520，地面半徑 1000）
  const rad = (d) => (d * Math.PI) / 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const TAN = Math.tan(rad(15));
  const FOC = world.focus;                                   // 所有建築＋預留地的範圍（layout 算出來的）
  const view = { yaw: rad(45), pitch: rad(35), dist: 30, target: new T.Vector3(FOC.cx, 3.6, FOC.cz) };
  const goal = { yaw: view.yaw, pitch: view.pitch, dist: 30, target: view.target.clone() };
  let Wpx = 1, Hpx = 1, fit = 30, follow = null, followI = -1;
  const fitDist = (halfW, halfH) => Math.max(halfH / TAN, halfW / (TAN * (Wpx / Hpx)));
  const clampDist = (d) => clamp(d, 3, Math.max(fit * 3.2, 40));

  // ---------- 要顯示什麼：大螢幕（記在這台瀏覽器）、人物名牌 ----------
  // 大螢幕：localStorage agent-office:show-big（'1'／'0'）；沒選過時桌機開、手機（≤760px）關——手機直的畫面上它會佔掉上面三分之一，資訊「今天」面板都有
  // 預覽：?big=0｜1（只這次，按開關也不記）
  // 人物名牌預設關掉：區域標籤已經寫了部門名稱，兩個疊在一起只會變成「工作部工作部」
  const BIG_KEY = 'agent-office:show-big';
  const urlBig = qs.get('big') === '1' ? true : qs.get('big') === '0' ? false : null;
  function readBig() {
    if (urlBig != null) return urlBig;
    try { const v = localStorage.getItem(BIG_KEY); if (v === '1') return true; if (v === '0') return false; } catch (e) { /* 被擋就用預設 */ }
    return !mobile();
  }
  const SHOW = { big: readBig(), names: false };

  // ---------- 手機：上面那一行地點、下面分頁列（或拉出來的面板）擋住的高度；鏡頭把畫面中心移到中間露出來的那一塊 ----------
  // 用 camera.setViewOffset 平移投影（lookAt 不變，標籤投影、滑鼠點選跟著一起移）；桌機永遠是 0，跟以前一樣
  const ui = { top: 0, bottom: 0, top0: 0, bottom0: 0, boxes: [], d: 0 };
  const rectOf = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  function measureUI() {
    ui.boxes.length = 0;
    if (!mobile()) { ui.top = ui.bottom = ui.top0 = ui.bottom0 = 0; return; }
    const loc = rectOf($('#loc')), tabs = rectOf($('#tabs')), camB = rectOf($('#cam-all'));
    const sheet = ['#board', '#today', '#looks'].map((s) => rectOf($(s))).find(Boolean);
    ui.top0 = loc ? Math.min(loc.bottom, 64) : 0;                // 展開的地點卡是暫時的，不算
    ui.bottom0 = tabs ? Hpx - tabs.top : 0;
    ui.top = loc ? loc.bottom : 0; ui.bottom = sheet ? Hpx - sheet.top : ui.bottom0;
    [loc, tabs, camB, sheet].forEach((r) => r && ui.boxes.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]));
  }
  const underUI = (x, y) => ui.boxes.some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3]);

  // 「看全部」的距離與瞄準高度：大螢幕開著時瞄高一點（辦公室往下、上面留給螢幕）；關掉就把辦公室往上移
  // 手機直的：寬度決定距離，高度只算中間露出來那一塊
  function homeGoal() {
    const span = (FOC.hw + FOC.hd) * 2;
    if (!mobile()) return { dist: fit, y: SHOW.big ? 3.6 : 1.6, pitch: rad(35) };
    const hu = Math.max(160, Hpx - ui.top0 - ui.bottom0);
    const halfW = 9.2 * span / 28, halfH = (SHOW.big ? 11.5 : 7.4) * span / 28;   // 寬度切掉一點點邊（茶水間、倉庫的外緣），辦公室大一點；直的畫面稍微往下看
    return { dist: clampDist(Math.max(halfW / (TAN * (Wpx / Hpx)), (halfH / TAN) * (Hpx / hu))), y: SHOW.big ? 3.9 : 0.6, pitch: rad(SHOW.big ? 35 : 42) };
  }
  let atHome = true;                                       // 鏡頭現在是不是「看全部」（換大螢幕開關、手機轉方向時跟著重算）
  let homeReady = false;                                   // goHome 用到的東西都宣告好了才能叫
  function resize() {
    // 尺寸為 0 時（隱藏的 iframe、背景分頁）除下去會讓相機變成 NaN，而且不會自己恢復
    Wpx = Math.max(1, window.innerWidth); Hpx = Math.max(1, window.innerHeight);
    renderer.setSize(Wpx, Hpx, false); cam.aspect = Wpx / Hpx;
    if (cam.view && cam.view.enabled) cam.setViewOffset(Wpx, Hpx, 0, ui.d, Wpx, Hpx); else cam.updateProjectionMatrix();
    // 原本 16×12 的辦公室用 (11, 9.4)；範圍變大就等比例放大
    const span = (FOC.hw + FOC.hd) * 2;
    fit = fitDist(11 * span / 28, 9.4 * span / 28);
    measureUI();
    if (mobile() && atHome && homeReady) goHome();
  }
  window.addEventListener('resize', resize); resize();
  { const h = homeGoal(); view.dist = goal.dist = h.dist; view.target.y = goal.target.y = h.y; view.pitch = goal.pitch = h.pitch; }
  // 預覽用：?zoom=2.5 一開始就拉遠（看城市地面到地平線）；?yaw=135 換個方向看
  if (qs.has('zoom') && isFinite(parseFloat(qs.get('zoom')))) { view.dist = goal.dist = clampDist(goal.dist * parseFloat(qs.get('zoom'))); atHome = false; }
  if (qs.has('yaw') && isFinite(parseFloat(qs.get('yaw')))) view.yaw = goal.yaw = rad(parseFloat(qs.get('yaw')));
  const quarter = (y, off) => off + Math.round((y - off) / (Math.PI / 2)) * (Math.PI / 2);
  const followShift = { right: 0, y: 0 };                  // 跟著人時瞄準點偏一點（換造型面板擋住的那一邊）
  let savedView = null;                                    // 換造型面板打開前的鏡頭
  const setFollow = (a) => { follow = a; if (a) atHome = false; else { followShift.right = 0; followShift.y = 0; } };
  function goHome() { setFollow(null); const h = homeGoal(); goal.pitch = h.pitch; goal.dist = h.dist; goal.target.set(FOC.cx, h.y, FOC.cz); atHome = true; }
  const PRESETS = {
    iso() { goHome(); goal.yaw = quarter(goal.yaw, Math.PI / 4); },
  };
  function focus(x, z, zf) { setFollow(null); atHome = false; goal.target.set(x, 0, z); goal.dist = clampDist(fit / zf); }
  // 辦公室小物件（world.spots：rack、mail、ideas、whiteboard、notice）：拉得比區域更近
  function focusSpot(id, zf = 5.5) { const s = world.spots[id]; if (!s) return false; setFollow(null); atHome = false; goal.target.set(s[0], s[1], s[2]); goal.dist = clampDist(fit / zf); return true; }
  // 大螢幕開關（「今天」面板）：鏡頭在「看全部」時跟著把辦公室往上／往下挪
  const bigBtn = $('#big-toggle');
  function setBig(on, persist) {
    SHOW.big = !!on;
    if (bigBtn) bigBtn.setAttribute('aria-checked', String(SHOW.big));
    if (persist) { try { localStorage.setItem(BIG_KEY, SHOW.big ? '1' : '0'); } catch (e) { /* 被擋就只這次 */ } }
    if (atHome) goHome();
  }
  homeReady = true; setBig(SHOW.big, false);
  if (bigBtn) bigBtn.addEventListener('click', () => setBig(!SHOW.big, urlBig == null));
  // 預覽用：?focus=work（部門 id，或 nick、board、pantry、lounge、warehouse；小物件 rack、mail、ideas、whiteboard、notice）一開始就拉近那一區；?zoom= 再乘上距離（0.6＝更近）
  if (qs.has('focus')) {
    const L = world.labels.find((l) => l.id === qs.get('focus'));
    const zq = qs.has('zoom') && isFinite(parseFloat(qs.get('zoom'))) ? parseFloat(qs.get('zoom')) : 1;
    const ok = world.spots[qs.get('focus')] ? focusSpot(qs.get('focus')) : L ? (focus(L.at[0], L.at[2] + 0.4, 3.4), true) : false;
    if (ok) { goal.dist = clampDist(goal.dist * zq); view.target.copy(goal.target); view.dist = goal.dist; }
  }
  // 只留一顆「看全部」：鏡頭回到全景，下一步清單也取消部門篩選
  $('#cam-all').addEventListener('click', () => { PRESETS.iso(); if (window.BOARD) window.BOARD.filter(null, { camera: false }); });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); atHome = false; goal.dist = clampDist(goal.dist * Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  const pts = new Map(); let pinch = null;
  function pan(dx, dy) {
    setFollow(null); atHome = false;
    const u = (2 * TAN * view.dist) / Hpx, s = Math.sin(view.yaw), c = Math.cos(view.yaw), k = 1 / Math.max(0.35, Math.sin(view.pitch));
    goal.target.x = clamp(goal.target.x - c * dx * u - s * dy * u * k, world.land.x0 - 2, world.land.x1 + 2);
    goal.target.z = clamp(goal.target.z + s * dx * u - c * dy * u * k, world.land.z0 - 3, world.land.z1 + 3);
  }
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }); pinch = null; });
  const lift = (e) => { pts.delete(e.pointerId); pinch = null; };
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size >= 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) goal.dist = clampDist((goal.dist * pinch) / d);
      pinch = d; pan(dx / 2, dy / 2); return;
    }
    if (p.pan) pan(dx, dy);
    else { goal.yaw -= dx * 0.006; goal.pitch = clamp(goal.pitch + dy * 0.004, rad(8), rad(86)); }
  });
  function updateCamera(dt) {
    if (follow) { if (follow.hidden || !agents.includes(follow)) setFollow(null); else goal.target.set(follow.pos.x + Math.cos(view.yaw) * followShift.right, 0.55 + followShift.y, follow.pos.z - Math.sin(view.yaw) * followShift.right); }
    const k = Math.min(1, dt * 5);
    // 手機：畫面中心移到上面那一行和下面分頁列（或拉出來的面板，最多移 30% 高）中間；桌機是 0
    const dGoal = mobile() ? clamp((ui.bottom - ui.top) / 2, -Hpx * 0.2, Hpx * 0.3) : 0;
    const d = Math.abs(dGoal - ui.d) < 0.5 ? dGoal : ui.d + (dGoal - ui.d) * (dt > 0 ? k : 1);
    if (d !== ui.d || (d !== 0) !== !!(cam.view && cam.view.enabled)) {
      ui.d = d;
      if (d === 0) cam.clearViewOffset(); else cam.setViewOffset(Wpx, Hpx, 0, d, Wpx, Hpx);
    }
    view.yaw += (goal.yaw - view.yaw) * k; view.pitch += (goal.pitch - view.pitch) * k; view.dist += (goal.dist - view.dist) * k; view.target.lerp(goal.target, k);
    const cp = Math.cos(view.pitch), cx = Math.sin(view.yaw), cz = Math.cos(view.yaw);
    cam.position.set(view.target.x + cx * cp * view.dist, view.target.y + Math.sin(view.pitch) * view.dist, view.target.z + cz * cp * view.dist);
    cam.lookAt(view.target);
    const top = view.pitch > rad(70);
    world.walls.forEach((w) => (w.m.visible = top || w.n[0] * cx + w.n[1] * cz < 0.25));
  }

  // ---------- presence: re-plan when it's time to come in or leave ----------
  function updatePresence() {
    if (!castReady) return;
    CAST.forEach((spec) => { const a = byId[spec.id]; if (a && !a.lineup && a.place && placeFor(a) !== a.place) a.interrupt(); });
  }


  // （大螢幕、人物名牌開不開：SHOW 在鏡頭那段上面）

  // ---------- name tags over everyone's head (click one to follow that person) ----------
  const nameLayer = $('#names'), nameTags = [];
  function tagFor(a) {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'who';
    el.innerHTML = `<i style="background:${hexOf(a.id)}"></i>${escH(nameOf(a.id))}`;
    el.addEventListener('click', () => { if (DEPTS.includes(a.id) && window.BOARD) window.BOARD.filter(a.id); });
    nameLayer.appendChild(el); nameTags.push({ a, el, v: new T.Vector3() });
  }
  function makeNameTags() { agents.forEach((a) => { if (!nameTags.some((t) => t.a === a)) tagFor(a); }); }
  function updateNames() {
    nameLayer.hidden = !SHOW.names;
    if (!SHOW.names) return;
    for (let i = nameTags.length - 1; i >= 0; i--) {
      const t = nameTags[i];
      if (!agents.includes(t.a)) { t.el.remove(); nameTags.splice(i, 1); continue; }
      t.v.set(t.a.pos.x, 1.25 + t.a.m.body.position.y, t.a.pos.z).project(cam);
      const off = t.a.hidden || t.a.onLens || t.v.z > 1;
      t.el.style.visibility = off ? 'hidden' : 'visible';
      if (!off) t.el.style.transform = `translate(${((t.v.x * 0.5 + 0.5) * Wpx).toFixed(1)}px, ${((-t.v.y * 0.5 + 0.5) * Hpx).toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  // ---------- zone labels ----------
  const layer = $('#labels');
  const tags = world.labels.map((L) => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'zone'; layer.appendChild(el);
    el.addEventListener('click', () => {
      if (window.BOARD && DEPTS.includes(L.id)) window.BOARD.filter(L.id);
      else if (window.BOARD && L.id === 'warehouse') window.BOARD.filter('@warehouse');
      else focus(L.at[0], L.at[2] + 0.4, 2.2);
    });
    return { L, el, v: new T.Vector3() };
  });
  const lbBox = [];
  function updateLabels() {
    // 標籤太多會糊成一團：近的優先，疊到別人就讓位
    lbBox.length = 0;
    ui.boxes.forEach((b) => lbBox.push(b));            // 手機：地點那一行、分頁列、看全部、拉出來的面板底下不放標籤（桌機是空的）
    const list = [];
    tags.forEach((t) => {
      t.v.set(t.L.at[0], t.L.at[1], t.L.at[2]);
      const d = cam.position.distanceTo(t.v);
      t.v.project(cam);
      if (t.v.z > 1) { t.el.style.visibility = 'hidden'; return; }
      list.push({ t, d, x: (t.v.x * 0.5 + 0.5) * Wpx, y: (-t.v.y * 0.5 + 0.5) * Hpx });
    });
    list.sort((a, b) => a.d - b.d);
    list.forEach((o) => {
      const el = o.t.el, L = o.t.L;
      const txt = (DEPTS.includes(L.id) ? ICON[status(L.id)] + ' ' : '') + L.name;
      if (el.textContent !== txt) { el.textContent = txt; o.t.w = 0; }
      if (!o.t.w) o.t.w = el.offsetWidth || 80;
      const w = o.t.w, h = 22, x0 = o.x - w / 2, x1 = o.x + w / 2, y0 = o.y - h, y1 = o.y;
      const clash = lbBox.some((b) => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]);
      el.style.visibility = clash ? 'hidden' : 'visible';
      if (clash) return;
      lbBox.push([x0, y0, x1, y1]);
      el.style.transform = `translate(${o.x.toFixed(1)}px, ${o.y.toFixed(1)}px) translate(-50%, -100%)`;
    });
  }

  // ---------- 辦公室小物件：滑鼠移上去看意思、點一下（手機上點）固定提示；需要注意的才在上面掛小徽章 ----------
  // 排程機櫃、等你的信封、點子盆栽、研究白板、決策布告欄（world.js 蓋的，world.props 是看不見的點擊盒子）；文字來自 ORG.signals，只有數量與日期
  const SIG = world.signals;
  const tipEl = document.getElementById('prop-tip');
  const ray = new T.Raycaster(), ndc = new T.Vector2(), tipV = new T.Vector3();
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };   // 牆藏起來時，牆上的東西也不算
  function pickProp(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(world.props.map((p) => p.hit), false).find((h) => shown(h.object));
    return hit ? world.props.find((p) => p.hit === hit.object) : null;
  }
  // 人物（CAST 裡的人，不含送信員、研究員）：身上看不見的圓柱；跟小物件一起點時，離鏡頭近的算數
  function pickAgent(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const list = CAST.map((c) => byId[c.id]).filter((a) => a && !a.hidden && a.m.root.visible);
    const hit = ray.intersectObjects(list.map((a) => a.m.hit), false)[0];
    if (!hit) return null;
    const agent = list.find((a) => a.m.hit === hit.object);
    const ph = ray.intersectObjects(world.props.map((p) => p.hit), false).find((h) => shown(h.object));
    return ph && ph.distance < hit.distance ? null : agent;
  }
  let hoverId = null, pinned = null;                    // pinned：{ id, until }（點了之後貼在物件旁邊幾秒，跟著鏡頭走）
  function showTip(id, x, y, text) {
    if (!tipEl) return;
    const txt = text || SIG.texts[id] || '';
    if (tipEl.textContent !== txt) tipEl.textContent = txt;
    tipEl.hidden = false;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    tipEl.style.transform = `translate(${clamp(x - w / 2, 8, Wpx - w - 8).toFixed(0)}px, ${clamp(y - h - 14, 8, Hpx - h - 8).toFixed(0)}px)`;
  }
  const hideTip = () => { if (tipEl) tipEl.hidden = true; };
  function pinTip(id, secs = 4.5) { pinned = { id, until: performance.now() + secs * 1000 }; }
  function propClick(id) {
    if (id === 'mail' && window.BOARD) window.BOARD.filter('@you');       // 信封 → 左邊只看卡在等你的專案（鏡頭也轉過來）
    else focusSpot(id);
    pinTip(id);
  }
  let downAt = null;
  canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y), quick = performance.now() - downAt.t < 450; downAt = null;
    if (moved > 6 || !quick) return;                                       // 拖曳轉鏡頭不算點
    const who = pickAgent(e.clientX, e.clientY);
    if (who) { if (window.LOOKS) window.LOOKS.open(who.id); return; }     // 點人物 → 換造型面板
    const p = pickProp(e.clientX, e.clientY); if (p) propClick(p.id);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) { if (hoverId) { hoverId = null; canvas.style.cursor = ''; } return; }
    const who = pickAgent(e.clientX, e.clientY);
    if (who) { hoverId = '@' + who.id; canvas.style.cursor = 'pointer'; pinned = null; showTip(null, e.clientX, e.clientY, tr('tip.person', { name: nameOf(who.id) })); return; }
    const p = pickProp(e.clientX, e.clientY);
    hoverId = p ? p.id : null; canvas.style.cursor = p ? 'pointer' : '';
    if (p) { pinned = null; showTip(p.id, e.clientX, e.clientY); } else if (!pinned) hideTip();
  });
  canvas.addEventListener('pointerleave', () => { hoverId = null; canvas.style.cursor = ''; if (!pinned) hideTip(); });
  // 小徽章：排程有紅燈、有等你的信
  const badges = [];
  const addBadge = (id, text, kind) => {
    const P = world.props.find((p) => p.id === id); if (!P || !P.badgeAt) return;
    const el = document.createElement('button'); el.type = 'button'; el.className = 'pbadge'; el.dataset.kind = kind; el.textContent = text;
    el.setAttribute('aria-label', SIG.texts[id]);
    el.addEventListener('click', () => propClick(id));
    el.addEventListener('mouseenter', () => { const r = el.getBoundingClientRect(); pinned = null; showTip(id, r.left + r.width / 2, r.top); });
    el.addEventListener('mouseleave', () => { if (!pinned) hideTip(); });
    layer.appendChild(el); badges.push({ P, el, v: new T.Vector3() });
  };
  if (SIG.late) addBadge('rack', tr('badge.rack', { n: SIG.late }), 'alert');
  if (SIG.mail.count) addBadge('mail', `✉ ${SIG.mail.count}`, 'mail');
  function updatePropUI() {
    badges.forEach((b) => {
      b.v.set(...b.P.badgeAt).project(cam);
      const bx = (b.v.x * 0.5 + 0.5) * Wpx, by = (-b.v.y * 0.5 + 0.5) * Hpx;
      const off = b.v.z > 1 || !shown(b.P.hit) || view.dist > fit * 1.9 || underUI(bx, by - 10);   // 拉很遠時不掛（太小、會糊在一起）
      b.el.style.visibility = off ? 'hidden' : 'visible';
      if (!off) b.el.style.transform = `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px) translate(-50%, -100%)`;
    });
    if (pinned && !hoverId) {
      const P = world.props.find((p) => p.id === pinned.id);
      if (!P || performance.now() > pinned.until) { pinned = null; hideTip(); return; }
      P.hit.getWorldPosition(tipV); tipV.y += 0.25; tipV.project(cam);
      if (tipV.z > 1) { hideTip(); return; }
      showTip(P.id, (tipV.x * 0.5 + 0.5) * Wpx, (-tipV.y * 0.5 + 0.5) * Hpx);
    }
  }
  // 「今天」面板最下面一行：排程 ✅🔴 · 等你 3 · 點子 12 · 最新決策 D-042（點了鏡頭轉過去、貼提示）
  const sigEl = $('#today-sig');
  if (sigEl) {
    const item = (id, html) => `<button type="button" class="sig-item" data-prop="${id}" title="${escH(SIG.texts[id])}">${html}</button>`;
    const parts = [
      item('rack', tr('sigbar.rack', { icons: SIG.schedules.length ? SIG.schedules.map((s) => s.icon).join('') : '⚪' })),
      item('mail', tr('sigbar.mail', { n: SIG.mail.count })),
      SIG.ideas.known ? item('ideas', tr('sigbar.ideas', { n: SIG.ideas.count })) : '',
      SIG.decisions ? item('notice', tr('sigbar.notice', { id: escH(SIG.decisions.latest) })) : '',
    ].filter(Boolean);
    sigEl.innerHTML = parts.join('<span aria-hidden="true">·</span>');
    sigEl.addEventListener('click', (e) => { const b = e.target.closest('[data-prop]'); if (b) { focusSpot(b.dataset.prop); pinTip(b.dataset.prop); } });
  }



  // ---------- big floating screen: what everyone is doing right now ----------
  const ACT = Object.fromEntries(['type', 'walk', 'coffee', 'chat', 'sleep', 'scratch', 'worry', 'queue', 'sit', 'cheer', 'stretch', 'wave', 'idle', 'drop', 'write'].map((k) => [k, tr('act.' + k)]));
  // 大螢幕最多 7 列；部門太多時：Nick＋最需要注意的 5 個部門（🔴 → ⚠️ → 登記順序）＋「還有 M 個部門」
  const MAX_ROWS = 7;
  function screenRows() {
    if (CAST.length <= MAX_ROWS) return { ids: CAST.map((c) => c.id), more: 0 };
    const rank = { alert: 0, warn: 1, ok: 2 };
    const top = DEPTS.slice().sort((p, q) => rank[status(p)] - rank[status(q)] || DEPTS.indexOf(p) - DEPTS.indexOf(q)).slice(0, MAX_ROWS - 2);
    return { ids: ['nick'].concat(DEPTS.filter((d) => top.includes(d))), more: DEPTS.length - top.length };
  }
  function activity(a) {
    const an = a.m.anim;
    if (a.place === 'away') return a.hidden ? (a.id === 'nick' && weekend() ? tr('act.weekend') : tr('act.off')) : tr('act.leaving');
    if (an === 'walk' && !world.inBuilding(a.pos.x, a.pos.z, 0.2)) return tr('act.outside');
    let s = ACT[an] || tr('act.idle');
    const h = hourNow();
    if (an === 'type' && overtime(a.id) && (h < WORK[0] || h >= WORK[1])) s = tr('act.overtime');
    if (a.m.anim === 'type' && a.id !== 'nick') { const d = workDesk(a.spec), p = activeOf(a.id).find((q) => deskOfProject(q) === d); if (p) s += tr('act.project', { name: p.private || ORG.isPrivate(p.dept) ? tr('world.private') : p.name }); }
    if (a.m.anim === 'sleep') { const ps = projectsOf(a.id); if (ps.length) s += tr('act.idleDays', { n: Math.min(...ps.map((p) => p.days)) }); }
    return s;
  }
  let bigT = 0;
  function updateBigScreen(dt) {
    const B = world.bigScreen; if (!B) return;
    // stands behind the office (seen from the camera) like a stadium screen, so it never covers the room
    // 距離＝範圍在視線方向的半寬＋2.5（原本 16×12 的辦公室約 12.5）；範圍大時螢幕也跟著放大一點
    const R = FOC.hw * Math.abs(Math.sin(view.yaw)) + FOC.hd * Math.abs(Math.cos(view.yaw)) + 2.5, sc = 2.0 * clamp(Math.sqrt((FOC.hw + FOC.hd) / 14), 1, 1.8);
    B.group.position.set(FOC.cx - Math.sin(view.yaw) * R, 3.3 * sc / 2 + Math.sin(clock * 0.9) * 0.08, FOC.cz - Math.cos(view.yaw) * R);
    B.group.scale.setScalar(sc);
    B.group.rotation.order = 'YXZ'; B.group.rotation.set(-0.1, view.yaw, 0);
    B.group.visible = SHOW.big && view.pitch < rad(66);
    bigT -= dt; if (bigT > 0) return; bigT = 0.5;
    const g = B.ctx, Wc = 1024, Hc = 420;
    g.fillStyle = '#161826'; g.fillRect(0, 0, Wc, Hc);
    g.textBaseline = 'middle';
    if (Math.floor(clock * 2) % 2 === 0) { g.fillStyle = '#ff4d4d'; g.beginPath(); g.arc(38, 40, 10, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffffff'; g.font = '700 28px "IBM Plex Mono", monospace'; g.fillText('LIVE', 58, 41);
    // 字型：中文照原本；英文版用 Familjen Grotesk，名字欄比較寬（「Chief of Staff」），燈號與活動往右挪
    const SF = I18N.en ? I18N.FONT : '"Noto Sans TC", "Microsoft JhengHei", sans-serif';
    const COL = I18N.en ? { name: 170, icon: 240, act: 280, nameFont: 26, actFont: 26 } : { name: 128, icon: 200, act: 244, nameFont: 28, actFont: 27 };
    g.font = `700 30px ${SF}`; g.fillText(tr('screen.title'), 150, 41);
    g.textAlign = 'right'; g.font = '500 28px "IBM Plex Mono", monospace'; g.fillText(fmt(hour), Wc - 28, 41);
    if (S.source === 'real') { g.font = `500 18px ${I18N.en ? SF : '"Noto Sans TC", sans-serif'}`; g.fillStyle = '#86c47e'; g.fillText(tr('screen.real'), Wc - 128, 41); }
    else if (S.source === 'sample' || (I18N.en && S.source)) { g.font = `500 18px ${I18N.en ? SF : '"Noto Sans TC", sans-serif'}`; g.fillStyle = '#f5c83a'; g.fillText(tr('screen.sample'), Wc - 128, 41); }
    g.textAlign = 'left'; g.fillStyle = '#2c2f45'; g.fillRect(24, 72, Wc - 48, 2);
    const rows = screenRows();
    rows.ids.forEach((id, i) => {
      const a = byId[id]; if (!a) return;
      const y = 102 + i * 38;
      g.fillStyle = hexOf(id); g.beginPath(); g.arc(42, y, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.font = `700 ${COL.nameFont}px ${SF}`;
      const full = nameOf(id); let nm = full; while (nm.length > 1 && g.measureText(nm).width > COL.name) nm = nm.slice(0, -1);
      g.fillText(nm === full ? nm : nm + '…', 62, y);
      if (id !== 'nick') { g.font = '22px sans-serif'; g.fillText(ICON[status(id)], COL.icon, y); }
      g.fillStyle = '#dfe2f0'; g.font = `500 ${COL.actFont}px ${SF}`; g.fillText(activity(a), COL.act, y);
    });
    if (rows.more) { g.fillStyle = '#9aa3bd'; g.font = `500 24px ${SF}`; g.fillText(tr('screen.more', { n: rows.more }), 62, 102 + rows.ids.length * 38); }
    g.fillStyle = '#2c2f45'; g.fillRect(24, 372, Wc - 48, 2);
    g.fillStyle = '#f5c83a'; g.font = `500 25px ${SF}`; g.fillText('▶ ' + (logs[0] || tr('screen.open')), 30, 398);
    B.tex.needsUpdate = true;
  }

  // ---------- people right on the lens are not drawn (the near plane would slice them into a blob) ----------
  const NEAR_CAM = 2.4;
  function hidePeopleOnLens() {
    agents.forEach((a) => {
      if (a.hidden) return;
      const near = cam.position.distanceTo(a.pos) < NEAR_CAM;
      if (near !== !!a.onLens) { a.onLens = near; a.m.root.visible = !near; }
    });
  }

  // ---------- loop ----------
  let last = performance.now(), hudT = 0, hour = applyTime(); hourReady = true;
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('ao-ready')));
  // 更新狀態和「畫出來」分兩段各自接住：一段出錯，另一段照樣跑，畫面不會定格
  const seenErr = new Set();
  function report(err) {
    const key = String(err && err.message);
    if (seenErr.has(key)) return; seenErr.add(key);
    console.error('[agent-office] 這一幀出錯了：', err);
    (window.__aoErrors = window.__aoErrors || []).push(key);
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    try { step(dt); } catch (err) { report(err); }
    try { draw(dt); } catch (err) { report(err); }
    requestAnimationFrame(frame);
  }
  function draw(dt) {
    if (window.innerWidth !== Wpx || window.innerHeight !== Hpx) resize();   // 有些嵌入情境不發 resize 事件
    updateCamera(dt);
    world.setView(view.dist, cam.position);
    renderer.render(scene, cam);
    updateLabels();
    updatePropUI();
    updateNames();
  }
  function step(dt) {
    clock += dt;
    if (auto && castReady) {
      autoT -= dt;
      if (autoT <= 0) {
        const off = hour < WORK[0] || hour >= WORK[1];   // after hours the demo only shows late-night commits
        if (off) EV.commit(DEPTS.filter((d) => d !== 'chief' && overtime(d))[0]); else EV[AUTO[autoI % AUTO.length]]();
        autoI++; autoT = 11; renderHud();
      }
    }
    hidePeopleOnLens();
    agents.slice().forEach((a) => a.update(dt, clock));
    updateProps(clock);
    world.tick(clock, cityH, dt);                      // 牆上的鐘跟著城市當地時間
    updateBigScreen(dt);
    hudT -= dt; if (hudT <= 0) { renderHud(); hour = applyTime(); updatePresence(); measureUI(); hudT = 0.25; }
  }
  // 給「下一步」面板（board.js）用：點專案時鏡頭轉到那個部門
  window.OFFICE = {
    focusDept(id) { if (id === '@warehouse') id = 'warehouse'; if (id === '@you') id = 'mail'; if (focusSpot(id)) return; const L = world.labels.find((l) => l.id === id); if (L) focus(L.at[0], L.at[2] + 0.4, 2.2); },
    focusProp: (id) => { const ok = focusSpot(id); if (ok) pinTip(id); return ok; },
    // 驗證用：小物件的訊號（只有數量、日期、燈號）
    props: () => ({ schedules: SIG.schedules.map((s) => ({ id: s.id, state: s.state, ago: s.ago })), mail: SIG.mail, ideas: SIG.ideas, research: { label: SIG.research.label, isNew: SIG.research.isNew }, decisions: SIG.decisions && { latest: SIG.decisions.latest, label: SIG.decisions.label, count: SIG.decisions.count }, ids: world.props.map((p) => p.id) }),
    tip: (id) => SIG.texts[id],
    // 驗證用（背景分頁不跑動畫時也能測）：把鏡頭推到目標位置，對每個小物件的中心點做一次滑鼠點選，回傳點到的是誰
    probeProps: () => {
      for (let i = 0; i < 60; i++) updateCamera(0.1);
      scene.updateMatrixWorld(true);
      const v = new T.Vector3();
      return world.props.map((p) => {
        p.hit.getWorldPosition(v); v.project(cam);
        const x = (v.x * 0.5 + 0.5) * Wpx, y = (-v.y * 0.5 + 0.5) * Hpx, on = v.z < 1 && x >= 0 && y >= 0 && x <= Wpx && y <= Hpx;
        const got = on ? pickProp(x, y) : null;
        return { id: p.id, shown: shown(p.hit), onScreen: on, picked: got ? got.id : null };
      });
    },
    where: () => ({ place: where.place.id, weather: where.weather, mode: where.mode, cityHour: cityH, nickHour: hourNow() }),   // 驗證用
    presence: () => Object.fromEntries(CAST.map((c) => [c.id, byId[c.id] ? (byId[c.id].hidden ? 'away' : 'office') : 'loading'])),
    // 驗證用：版面（幾棟、幾張桌子、底座大小）與每個角色現在的位置、要去的桌子（只有數字，沒有專案內容）
    layout: () => ({ annexes: world.layout.annexes, buildings: world.buildings.map((b) => [b.kind, b.x0, b.z0, b.x1, +b.z1.toFixed(2)]), land: world.land, plots: Object.keys(world.plots),
      desks: Object.fromEntries(DEPTS.map((d) => [d, desksOf(d).length])), warehouse: PLAN.warehouse.length, depts: DEPTS.slice() }),
    path: (ax, az, bx, bz) => world.findPath(ax, az, bx, bz),
    // 驗證用：畫 n 幀量平均毫秒數，回傳 draw call／三角形數，以及城市地面的頂點數與蓋的時間
    perf: (n = 20) => { renderer.info.autoReset = false; const t0 = performance.now(); for (let i = 0; i < n; i++) { renderer.info.reset(); renderer.render(scene, cam); } renderer.getContext().finish(); const ms = (performance.now() - t0) / n; const r = renderer.info.render; renderer.info.autoReset = true; return { ms: +ms.toFixed(2), calls: r.calls, triangles: r.triangles, memory: Object.assign({}, renderer.info.memory), surround: world.surround && { verts: world.surround.verts, meshes: world.surround.meshes, buildMs: world.surround.ms } }; },
    // 驗證用：看得見的 mesh 大概從哪裡來（合併的家具、人、其他），找 draw call 大戶
    meshes: () => {
      const out = { batched: 0, people: 0, other: 0, otherByParent: {} };
      scene.children.forEach((top) => {
        if (!top.visible) return;
        const isPerson = !!top.userData.person;
        top.traverseVisible((o) => {
          if (!(o.isMesh || o.isSprite || o.isPoints || o.isLine)) return;
          if (o.userData.batched) out.batched++;
          else if (isPerson) out.people++;
          else { out.other++; const c0 = top.children[0], k = top.type + ':' + (top.name || (top.children.length + 'ch')) + ':' + (top.geometry ? top.geometry.type : c0 ? (c0.geometry ? c0.geometry.type : c0.type) : ''); out.otherByParent[k] = (out.otherByParent[k] || 0) + 1; }
        });
      });
      out.otherByParent = Object.fromEntries(Object.entries(out.otherByParent).sort((a, b) => b[1] - a[1]).slice(0, 15));
      out.batch = world.batchInfo; return out;
    },
    // 驗證用：讓某個角色在原地做某個動作（type、sleep、coffee、cheer、chat、worry、queue、drop、write、sit…）dur 秒
    pose: (id, anim, dur = 60) => { const a = byId[id]; if (!a || a.hidden) return false; a.interrupt(); a.act(anim, dur, 0); return true; },
    reroll: () => $loc.roll && $loc.roll.click(),
    // 大螢幕開關（persist=false 只這次）；手機分頁列（sheets.js）用：版面變了馬上重量擋住的高度、「今天」分頁的紅點數
    big: () => SHOW.big,
    setBig: (on, persist = true) => setBig(on, persist && urlBig == null),
    layoutChanged: (snap) => { measureUI(); if (snap) { updateCamera(0); view.yaw = goal.yaw; view.pitch = goal.pitch; view.dist = goal.dist; view.target.copy(goal.target); } },   // snap：預覽截圖用，鏡頭直接到位
    alerts: () => DEPTS.filter((d) => status(d) === 'alert').length + (SIG.late || 0),
    ui: () => ({ mobile: mobile(), top: Math.round(ui.top), bottom: Math.round(ui.bottom), offset: Math.round(ui.d), atHome, big: SHOW.big }),   // 驗證用
    // 換造型面板（looks.js）用：誰可以換、重蓋一個人、鏡頭跟著那個人（關面板時回到打開前的鏡頭）
    cast: () => CAST.map((c) => ({ id: c.id, name: nameOf(c.id), color: hexOf(c.id), dept: c.id !== 'nick' })),
    castReady: () => castReady,
    onCast: (fn) => { if (castReady) fn(); else castListeners.push(fn); },
    setLook: (id) => rebuildLook(id),
    _agent: (id) => byId[id],                                    // 除錯用
    camera: () => ({ follow: follow && follow.id, dist: +view.dist.toFixed(2), goalDist: +goal.dist.toFixed(2), target: view.target.toArray().map((v) => +v.toFixed(2)), goalTarget: goal.target.toArray().map((v) => +v.toFixed(2)) }),
    lookOf: (id) => { const a = byId[id]; if (!a) return null; const L = a.m.look; return { body: L.body, style: L.style || null, hair: L.hair || null, acc: (L.acc || []).slice(), color: '#' + new T.Color(L.color).getHexString(), hidden: !!a.hidden, anim: a.m.anim }; },
    focusAgent: (id, snap) => {
      const a = byId[id]; if (!a || a.hidden) return false;
      if (!savedView) savedView = { yaw: goal.yaw, pitch: goal.pitch, dist: goal.dist, target: goal.target.clone(), atHome };
      setFollow(a); goal.dist = clampDist(mobile() ? 7.5 : 6.2); goal.pitch = rad(28);
      // 從人的斜前方看（臉朝的方向偏 45°），坐在桌前時螢幕不會正好擋住臉；轉最短的那一邊
      const want = a.heading + rad(45); goal.yaw = view.yaw + wrap(want - view.yaw);
      // 瞄準點不偏：桌機左邊「下一步」、右邊面板差不多寬，人放正中間；手機面板擋住的下半部由 setViewOffset 讓開，人自然在上半部
      followShift.right = 0; followShift.y = 0;
      if (snap) { measureUI(); updateCamera(0); view.yaw = goal.yaw; view.pitch = goal.pitch; view.dist = goal.dist; view.target.copy(goal.target); }
      return true;
    },
    restoreView: () => { if (!savedView) return; setFollow(null); atHome = !!savedView.atHome; goal.yaw = savedView.yaw; goal.pitch = savedView.pitch; goal.dist = savedView.dist; goal.target.copy(savedView.target); savedView = null; },
    // 驗證用：對每個看得到的角色中心點做一次點選，回傳點到的是誰（背景分頁也能測）
    probeAgents: () => {
      for (let i = 0; i < 60; i++) updateCamera(0.1);
      scene.updateMatrixWorld(true);
      const v = new T.Vector3();
      return CAST.map((c) => { const a = byId[c.id]; if (!a || a.hidden) return { id: c.id, hidden: true }; a.m.hit.getWorldPosition(v); v.project(cam); const x = (v.x * 0.5 + 0.5) * Wpx, y = (-v.y * 0.5 + 0.5) * Hpx, on = v.z < 1 && x >= 0 && y >= 0 && x <= Wpx && y <= Hpx; const got = on ? pickAgent(x, y) : null; return { id: c.id, onScreen: on, x: Math.round(x), y: Math.round(y), picked: got ? got.id : (on && pickProp(x, y) ? 'prop:' + pickProp(x, y).id : null) }; });
    },
    walkTest: (id) => { const a = byId[id]; if (!a || a.hidden) return false; a.interrupt(); a.pos.set(world.spawn[0], 0, world.spawn[1]); return true; },   // 把角色放到步道盡頭，看它走不走得回自己的桌子
    // 驗證用：每張有專案的桌子上現在擺了什麼（天數、咖啡、灰塵、便利貼；不含專案名）
    deskProps: () => DEPTS.flatMap((d) => activeOf(d).map((p) => { const k = deskOfProject(p); return k && { desk: k.id, days: p.days || 0, coffee: k.coffee.visible, dustLight: k.dustLight.visible, dust: k.dust.visible, blocked: !!p.blocked }; })).filter(Boolean),
    seats: () => Object.values(world.deptDesks).flat().map((d) => ({ id: d.id, seat: d.seat, building: d.building || 0 })),
    agents: () => CAST.map((c) => { const a = byId[c.id]; if (!a) return { id: c.id }; const d = workDesk(c); return { id: c.id, x: +a.pos.x.toFixed(2), z: +a.pos.z.toFixed(2), anim: a.m.anim, hidden: !!a.hidden, desk: d && d.id, seat: d && d.seat, building: d && (d.building || 0) }; }),
  };
  requestAnimationFrame(frame); // the office renders right away; characters join once their models are ready
  window.PEOPLE.ready.then(spawnCast)
    .catch((e) => { const n = $('#nogl'); n.hidden = false; n.textContent = tr('err.models') + e.message; });
})();
