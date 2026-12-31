// 開放式辦公室（配置 A）：咖啡木質場景、跟著時間變化的光線、道具、走路用的格子與 A* 尋路。依賴 THREE、MOCHI。
(function () {
  const T = THREE;
  const { toon, basic, mk, sph, shadowMat, grad, OL } = window.MOCHI;

  // 部門色來自 org.js 的登記表（登記外的部門自動配色）；COLORS 只留給舊程式參考
  const ORG = window.ORG;
  const I18N = window.I18N || { en: false, t: (k) => k, FONT: '"Noto Sans TC","Microsoft JhengHei",sans-serif' };   // 字串表（辦公室裡畫出來的字）
  const tr = I18N.t;
  const COLORS = Object.assign({ nick: 0xf3f1ec, guest: 0xb4bac4 }, Object.fromEntries(ORG.REGISTRY.map((r) => [r.id, ORG.color(r.id)])));
  const deptColor = (d) => (COLORS[d] != null ? COLORS[d] : ORG.color(d));
  const tint = (c, t) => new T.Color(c).lerp(new T.Color(0xffffff), t);
  const shade = (c, t) => new T.Color(c).lerp(new T.Color(0x000000), t);
  const ZONE = { nick: 0x7f8fd6, board: 0xd9a93f, pantry: 0xc9855a };

  // coffee-wood palette
  const P = {
    floorA: '#b98d63', floorB: '#ad8158', seam: 'rgba(60,35,20,.38)',
    wall: '#9fb39a', wallB: '#98ad93', wainscot: 0x8b5e3f, trim: 0x6a4530, base: 0x4a3326,
    oak: 0xd6b48c, walnut: 0x8b5e3f, leg: 0x6a4530,
  };

  // time-of-day keyframes (hour → light, sky, background)
  const KEYS = [
    { h: 0,    sun: '#8fa6ff', si: 0.18, sky: '#26305a', gnd: '#1a1822', hi: 0.32, lamp: 1,   bg: ['#1d2240', '#0c0e18'], win: ['#0e1638', '#27305e'], star: 1 },
    { h: 5.5,  sun: '#9fb0ff', si: 0.2,  sky: '#3a4270', gnd: '#241f2a', hi: 0.34, lamp: 1,   bg: ['#2c2f55', '#141525'], win: ['#1c2450', '#5a5a8a'], star: 0.6 },
    { h: 7,    sun: '#ffb988', si: 0.55, sky: '#b7b9d8', gnd: '#6d5a55', hi: 0.42, lamp: 0.4, bg: ['#e2b39c', '#5d6690'], win: ['#f6c7a4', '#9fb6e0'], star: 0 },
    { h: 10,   sun: '#fff0da', si: 0.85, sky: '#d9e4f5', gnd: '#a08872', hi: 0.5,  lamp: 0,   bg: ['#b9cde0', '#6f86a3'], win: ['#8cc8ff', '#d4ecff'], star: 0 },
    { h: 13,   sun: '#fff6e8', si: 0.95, sky: '#e2ebf7', gnd: '#a58d76', hi: 0.52, lamp: 0,   bg: ['#bfd2e3', '#7189a6'], win: ['#7cc0ff', '#cfe8ff'], star: 0 },
    { h: 16.5, sun: '#ffe2b8', si: 0.85, sky: '#dfd9e6', gnd: '#9a7f68', hi: 0.48, lamp: 0,   bg: ['#d8c7c0', '#7a7f9e'], win: ['#9cc6ef', '#f2dcc8'], star: 0 },
    { h: 18,   sun: '#ffb068', si: 0.75, sky: '#f0c29c', gnd: '#7a5a48', hi: 0.44, lamp: 0.5, bg: ['#f0a97c', '#5e4f78'], win: ['#ffb27a', '#ffdca8'], star: 0 },
    { h: 19.3, sun: '#ff8a5c', si: 0.3,  sky: '#7f6c9c', gnd: '#3e3040', hi: 0.38, lamp: 1,   bg: ['#6a4f7e', '#221d33'], win: ['#ff9a6a', '#6a5a9a'], star: 0.2 },
    { h: 21,   sun: '#9fb0ff', si: 0.2,  sky: '#39406e', gnd: '#241e2c', hi: 0.34, lamp: 1,   bg: ['#2a2c52', '#10111d'], win: ['#141c44', '#343c70'], star: 0.8 },
    { h: 24,   sun: '#8fa6ff', si: 0.18, sky: '#26305a', gnd: '#1a1822', hi: 0.32, lamp: 1,   bg: ['#1d2240', '#0c0e18'], win: ['#0e1638', '#27305e'], star: 1 },
  ];
  const cA = new T.Color(), cB = new T.Color();
  const mixHex = (a, b, t) => '#' + cA.set(a).lerp(cB.set(b), t).getHexString();
  function sample(h) {
    h = ((h % 24) + 24) % 24;
    let i = 0; while (i < KEYS.length - 2 && h >= KEYS[i + 1].h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = (h - a.h) / (b.h - a.h);
    const n = (k) => a[k] + (b[k] - a[k]) * t;
    return { h, sun: mixHex(a.sun, b.sun, t), si: n('si'), sky: mixHex(a.sky, b.sky, t), gnd: mixHex(a.gnd, b.gnd, t), hi: n('hi'), lamp: n('lamp'), star: n('star'),
      bg: [mixHex(a.bg[0], b.bg[0], t), mixHex(a.bg[1], b.bg[1], t)], win: [mixHex(a.win[0], b.win[0], t), mixHex(a.win[1], b.win[1], t)] };
  }

  const W = 16, D = 12, WALL_H = 1.4, DESK = { w: 1.0, d: 0.55, h: 0.42 };

  // ---------- geometry helpers ----------
  function rrShape(w, d, r) {
    const s = new T.Shape(), x = -w / 2, y = -d / 2; r = Math.max(0.005, Math.min(r, w / 2, d / 2));
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }
  const gcache = new Map();
  function rboxGeo(w, h, d, r) {
    const key = [w, h, d, r].map((v) => v.toFixed(3)).join('|');
    if (gcache.has(key)) return gcache.get(key);
    const bev = Math.min(r * 0.7, h * 0.35, w * 0.3, d * 0.3, 0.07);
    const g = new T.ExtrudeGeometry(rrShape(w - 2 * bev, d - 2 * bev, Math.max(0.01, r - bev)), { depth: Math.max(0.001, h - 2 * bev), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 5 });
    g.rotateX(-Math.PI / 2); g.translate(0, bev - h / 2, 0);
    gcache.set(key, g); return g;
  }
  const flatRR = (w, d, r) => { const g = new T.ShapeGeometry(rrShape(w, d, r), 6); g.rotateX(-Math.PI / 2); return g; };
  const tex2 = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); return new T.CanvasTexture(cv); };

  // ---------- layout generator: 部門的桌子島依「有桌子的專案數」自動排；主辦公室放不下就在前面長分館 ----------
  // 桌子島：一排最多 5 張、一島最多 2 排（10 張）；超過 10 張的部門拆成好幾島。
  // 主辦公室固定房間不動（Nick 辦公室、幕僚長座位、會議室、茶水間），剩下兩塊開放區放島：
  //   A 上排（Nick 辦公室和會議室中間）只放單排島；B 中間大塊
  // 分館：跟主辦公室一樣寬（16），往前（+z）一棟一棟排，中間留 3 格走道；門開在東牆靠北，木棧道接回主門口的步道。
  const ISL = { pitchX: 1.3, pitchZ: 2.4, cols: 5, rows: 2, gapX: 0.6, gapZ: 0.7 };
  const MAIN_REGIONS = [[4.35, 0.35, 11.2, 4.3], [3.0, 5.45, 14.6, 11.75]];
  const CHIEF_DESK = [1.9, 6.6];                        // 幕僚長固定座位（算幕僚長的第一張桌子）
  const ANNEX = { gap: 3.0, w: 16, maxInner: 11, minD: 6, pad: [0.5, 0.6, 1.3, 0.6], door: [1.0, 2.2] };
  const PLOT = 3.4;
  // 底座貼著現有的東西長（2026-09-13 Nick：「島上還這麼多空間…空旁邊挺浪費的」）：
  //   建築＋有蓋的第四階段設施＋地方道具的院子，外面只留 MARGIN 格；沒蓋的設施不佔地
  const MARGIN = 2.2;
  const SLOTS = ['s', 'w', 'n'];                        // 分館輪流蓋在：前面（+z）、左邊（-x，隔一條巷子）、後面（-z），底座才會大致方正
  const FACILITIES = ['warehouse', 'server', 'mailbox', 'notice', 'research', 'nursery'];   // 第四階段的建築（登記順序＝離門口多近）
  // 中庭（主辦公室門口東邊）：一格 3.4×3.4，倉庫在門口步道北邊第一格；後面依序往北、往東排
  const COURT_SLOTS = [[18.4, 6.4], [18.4, 2.2], [22.6, 6.4], [22.6, 2.2], [18.4, -2.0], [22.6, -2.0], [18.4, -6.2], [22.6, -6.2]];
  const PATH_Z = 10.6, SPINE_X = 17.2;                  // 門口步道（主辦公室門 → 大門）、分館步道的中線
  const islandSize = (n) => { const cols = Math.min(ISL.cols, n), rows = Math.ceil(n / ISL.cols); return { cols, rows, w: cols * ISL.pitchX + 0.3, d: rows * ISL.pitchZ - 0.2 }; };
  function packer(rect) {
    const [x0, z0, x1, z1] = rect, shelves = [];
    return {
      rect, shelves,
      place(w, d) {
        for (let i = 0; i < shelves.length; i++) {
          const s = shelves[i], last = i === shelves.length - 1;
          if (s.x + w <= x1 + 1e-6 && (d <= s.h + 1e-6 || (last && s.z + d <= z1 + 1e-6))) { const at = [s.x, s.z]; s.x += w + ISL.gapX; s.h = Math.max(s.h, d); return at; }
        }
        const z = shelves.length ? shelves[shelves.length - 1].z + shelves[shelves.length - 1].h + ISL.gapZ : z0;
        if (z + d > z1 + 1e-6 || x0 + w > x1 + 1e-6) return null;
        shelves.push({ z, h: d, x: x0 + w + ISL.gapX }); return [x0, z];
      },
      used() { return shelves.length ? shelves[shelves.length - 1].z + shelves[shelves.length - 1].h - z0 : 0; },
    };
  }
  function generateLayout(plan) {
    const W = 16, D = 12;
    const main = { kind: 'main', x0: 0, z0: 0, x1: W, z1: D, door: [10, 11.2], entry: [15.4, 10.9] };
    const buildings = [main];
    // 1) 每個部門要幾張桌子 → 切成島
    const islands = [], deskPlan = {};
    plan.depts.forEach((d) => {
      const n = plan.counts[d] || 1;
      deskPlan[d] = [];
      let left = n;
      if (d === 'chief') { deskPlan[d].push({ fixed: true, x: CHIEF_DESK[0], z: CHIEF_DESK[1] }); left -= 1; }
      let part = 0;
      while (left > 0) { const m = Math.min(left, ISL.cols * ISL.rows); islands.push({ dept: d, n: m, part: part++, ...islandSize(m) }); left -= m; }
    });
    // 2) 先塞主辦公室（first-fit：小島可以回填上排），剩下的蓋分館
    const mainPackers = MAIN_REGIONS.map(packer);
    let rest = [];
    islands.forEach((isl) => { for (const p of mainPackers) { const at = p.place(isl.w, isl.d); if (at) { isl.x = at[0]; isl.z = at[1]; isl.building = 0; return; } } rest.push(isl); });
    // 分館先在自己的座標裡排好島（z 從 0 開始），算出深度，再決定蓋在哪一邊、整棟平移過去
    const edge = { s: D, n: 0, w: null };
    while (rest.length) {
      const [pl, pt, pr] = ANNEX.pad;
      const pk = packer([pl, pt, ANNEX.w - pr, pt + ANNEX.maxInner]), next = [], mine = [];
      rest.forEach((isl) => { const at = pk.place(isl.w, isl.d); if (at) { isl.x = at[0]; isl.z = at[1]; mine.push(isl); } else next.push(isl); });
      if (!mine.length) break;                                                        // 放不進去（理論上不會）：不要無限迴圈
      const depth = Math.max(ANNEX.minD, pk.used() + pt + ANNEX.pad[3] + 0.4);
      const slot = SLOTS[(buildings.length - 1) % SLOTS.length];
      let x0 = 0, z0;
      if (slot === 's') { z0 = edge.s + ANNEX.gap; edge.s = z0 + depth; }
      else if (slot === 'n') { z0 = edge.n - ANNEX.gap - depth; edge.n = z0; }
      else { x0 = -ANNEX.gap - ANNEX.w; z0 = edge.w == null ? 0 : edge.w + ANNEX.gap; edge.w = z0 + depth; }
      mine.forEach((isl) => { isl.x += x0; isl.z += z0; isl.building = buildings.length; });
      buildings.push({ kind: 'annex', slot, n: buildings.length, x0, z0, x1: x0 + ANNEX.w, z1: z0 + depth, door: [z0 + ANNEX.door[0], z0 + ANNEX.door[1]], entry: [x0 + ANNEX.w - 0.65, z0 + (ANNEX.door[0] + ANNEX.door[1]) / 2] });
      rest = next;
    }
    // 3) 島 → 桌子座標（同部門的島照順序接下去編號）
    islands.forEach((isl) => {
      for (let k = 0; k < isl.n; k++) deskPlan[isl.dept].push({ x: isl.x + 0.8 + (k % ISL.cols) * ISL.pitchX, z: isl.z + 1.3 + Math.floor(k / ISL.cols) * ISL.pitchZ, island: isl });
    });
    // 4) 中庭：只有「有蓋」的第四階段設施才佔一格（預設只有倉庫）；下一格給今天地方的道具（院子）
    const lastZ1 = Math.max(...buildings.map((b) => b.z1));
    const plotAt = (cx, cz) => ({ x0: cx, z0: cz, x1: cx + PLOT, z1: cz + PLOT, cx: cx + PLOT / 2, cz: cz + PLOT / 2, w: PLOT, d: PLOT });
    const fac = FACILITIES.filter((f) => (plan.facilities || ['warehouse']).includes(f));
    const plots = {}; fac.forEach((f, i) => (plots[f] = plotAt(...COURT_SLOTS[i])));
    const yardPlot = plotAt(...COURT_SLOTS[fac.length]);
    const used = buildings.concat(Object.values(plots), [yardPlot]);
    const box = { x0: Math.min(...used.map((b) => b.x0)), z0: Math.min(...used.map((b) => b.z0)), x1: Math.max(...used.map((b) => b.x1)), z1: Math.max(...used.map((b) => b.z1), PATH_Z + 0.5) };
    // 5) 底座＝上面這些＋一圈 MARGIN；「前面」的道具放在最前面那棟（主辦公室那一排）的前面
    const land = { x0: box.x0 - MARGIN, z0: box.z0 - MARGIN, x1: box.x1 + MARGIN, z1: box.z1 + MARGIN };
    const frontZ = edge.s + 1.15;
    const focusBox = box;                                                               // 鏡頭框住建築＋中庭
    return { buildings, islands, deskPlan, plots, land, focusBox, lastZ1, frontZ, yard: [yardPlot.cx, yardPlot.cz], annexes: buildings.length - 1 };
  }

  // ---------- 合併：不會動的東西照材質併成一個 mesh（matrix 烤進頂點） ----------
  function makeBatch() {
    const buckets = new Map();
    const keep = ['position', 'normal', 'uv'];
    function norm(geo) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      Object.keys(g.attributes).forEach((a) => { if (!keep.includes(a)) g.deleteAttribute(a); });
      g.morphAttributes = {};
      return g;
    }
    return {
      add(geo, mat, matrix) { const g = norm(geo); g.applyMatrix4(matrix); if (!buckets.has(mat)) buckets.set(mat, []); buckets.get(mat).push(g); },
      addTree(root) { root.updateMatrixWorld(true); root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) this.add(o.geometry, o.material, o.matrixWorld); }); },
      flush(parent) {
        const out = [];
        buckets.forEach((list, mat) => {
          const geo = T.BufferGeometryUtils.mergeBufferGeometries(list); list.forEach((g) => g.dispose());
          if (!geo) return;
          const m = new T.Mesh(geo, mat); m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.batched = true; parent.add(m); out.push(m);
        });
        buckets.clear(); return out;
      },
    };
  }

  function build(scene, plan) {
    plan = plan || ORG.plan();
    const L = generateLayout(plan);
    const world = { desks: {}, deptDesks: {}, obstacles: [], walls: [], labels: [], ticks: [], layout: L, plan, land: L.land, plots: L.plots, buildings: L.buildings };
    const inBuilding = (x, z, m = 0) => L.buildings.some((b) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m);
    world.inBuilding = inBuilding;
    world.buildingAt = (x, z) => L.buildings.find((b) => x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3) || null;
    world.entryFor = (x, z) => { const b = world.buildingAt(x, z) || L.buildings[0]; return b.entry; };
    const obs = (x0, z0, x1, z1) => world.obstacles.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
    const add = (o, parent = scene) => { parent.add(o); return o; };
    const rbox = (w, h, d, r, c, x, y, z, outline = 0.025, parent = scene) => add(mk(rboxGeo(w, h, d, r), c instanceof T.Material ? c : toon(c), x, y, z, outline), parent);
    const shadow = (x, z, w, d, parent = scene) => { const s = new T.Mesh(new T.PlaneGeometry(w, d), shadowMat); s.rotation.x = -Math.PI / 2; s.position.set(x, 0.011, z); return add(s, parent); };

    // ---------- lights (driven by setTime) ----------
    const hemi = new T.HemisphereLight(0xffffff, 0x888888, 0.5); scene.add(hemi);
    const sun = new T.DirectionalLight(0xffffff, 0.9); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 });
    sun.target.position.set(10, 0, 6); scene.add(sun, sun.target);
    const lampLights = [[2, 2.2], [8, 2.4], [13.7, 2.6], [8, 6.2], [4.2, 9.2], [12.3, 8.8]].map(([x, z]) => { const l = new T.PointLight(0xffc680, 0, 6.5, 2); l.position.set(x, 1.6, z); scene.add(l); return l; });
    const bulbMats = [];

    // ---------- materials ----------
    const floorTex = tex2(512, 512, (g, s) => {
      const ph = s / 8;
      for (let j = 0; j < 8; j++) {
        g.fillStyle = j % 2 ? P.floorB : P.floorA; g.fillRect(0, j * ph, s, ph);
        g.strokeStyle = P.seam; g.lineWidth = 2; g.beginPath(); g.moveTo(0, j * ph); g.lineTo(s, j * ph);
        const off = (j * 173) % s; g.moveTo(off, j * ph); g.lineTo(off, (j + 1) * ph); g.moveTo((off + s / 2) % s, j * ph); g.lineTo((off + s / 2) % s, (j + 1) * ph); g.stroke();
        g.strokeStyle = 'rgba(90,55,30,.10)'; g.lineWidth = 1; for (let k = 0; k < 3; k++) { g.beginPath(); const y = j * ph + 12 + k * 18; g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y - 4, s * 0.6, y + 4, s, y); g.stroke(); }
      }
    });
    floorTex.wrapS = floorTex.wrapT = T.RepeatWrapping;
    const wallTexBase = tex2(128, 256, (g) => { g.fillStyle = P.wall; g.fillRect(0, 0, 128, 256); g.fillStyle = P.wallB; g.fillRect(0, 0, 10, 256); g.fillRect(64, 0, 10, 256); });
    wallTexBase.wrapS = wallTexBase.wrapT = T.RepeatWrapping;
    const wallMat = (len) => { const t = wallTexBase.clone(); t.needsUpdate = true; t.repeat.set(len, 1); return new T.MeshToonMaterial({ map: t, gradientMap: grad }); };
    const M = { trim: toon(P.trim), wains: toon(P.wainscot), base: toon(P.base) };
    const floorMat = (w, d) => { const t = floorTex.clone(); t.needsUpdate = true; t.repeat.set(w / 4, d / 4); return new T.MeshToonMaterial({ map: t, gradientMap: grad }); };

    // ---------- floors (main office + every annex) ----------
    const floors = L.buildings.map((b) => { const w = b.x1 - b.x0, d = b.z1 - b.z0; const f = add(mk(new T.BoxGeometry(w, 0.1, d), floorMat(w, d), (b.x0 + b.x1) / 2, -0.05, (b.z0 + b.z1) / 2)); f.receiveShadow = true; return f; });

    // ---------- rounded zone rugs ----------
    const floorBatch = makeBatch();                     // 地毯、步道木板：一塊一個 mesh 太多了，合併（步道蓋完再一起 flush）
    const rug = (x0, z0, x1, z1, c) => {
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      floorBatch.addTree(mk(flatRR(w, d, 0.45), toon(shade(c, 0.1)), cx, 0.006, cz));
      floorBatch.addTree(mk(flatRR(w - 0.24, d - 0.24, 0.34), toon(tint(c, 0.35)), cx, 0.009, cz));
    };
    rug(0.15, 0.15, 3.85, 3.85, ZONE.nick); rug(11.65, 0.15, 15.85, 4.9, ZONE.board);
    rug(0.15, 10, 2.6, 11.85, ZONE.pantry);
    if (plan.depts.includes('chief')) rug(CHIEF_DESK[0] - 1.0, CHIEF_DESK[1] - 1.1, CHIEF_DESK[0] + 1.0, CHIEF_DESK[1] + 1.05, deptColor('chief'));
    L.islands.forEach((isl) => rug(isl.x, isl.z, isl.x + isl.w, isl.z + isl.d, deptColor(isl.dept)));

    // ---------- walls: sage paint over walnut wainscot (every building, door on the east wall) ----------
    function buildingWalls(b) {
      const bw = b.x1 - b.x0, bd = b.z1 - b.z0;
      const WALLS = [
        { n: [-1, 0], len: bd, pos: (u, y, o) => [b.x0 + o, y, b.z0 + u], rot: Math.PI / 2 },
        { n: [0, -1], len: bw, pos: (u, y, o) => [b.x0 + u, y, b.z0 + o], rot: 0 },
        { n: [1, 0], len: bd, pos: (u, y, o) => [b.x1 - o, y, b.z0 + u], rot: -Math.PI / 2 },
        { n: [0, 1], len: bw, pos: (u, y, o) => [b.x0 + u, y, b.z1 - o], rot: Math.PI },
      ];
      const du0 = b.door[0] - b.z0, du1 = b.door[1] - b.z0;
      WALLS.forEach((wd, i) => {
        const g = new T.Group(); scene.add(g); world.walls.push({ m: g, n: wd.n });
        const along = (u0, u1, h, y, thick, mat, o = -thick / 2) => {
          const len = u1 - u0, mid = (u0 + u1) / 2, [x, yy, z] = wd.pos(mid, y, o);
          const geo = i % 2 === 0 ? new T.BoxGeometry(thick, h, len) : new T.BoxGeometry(len, h, thick);
          const m = new T.Mesh(geo, mat); m.position.set(x, yy, z); g.add(m); return m;
        };
        const segs = i === 2 ? [[0, du0], [du1, bd]] : [[0, wd.len]];
        segs.forEach(([a, c]) => {
          along(a, c, WALL_H, WALL_H / 2, 0.16, wallMat(c - a));
          along(a, c, 0.5, 0.25, 0.05, M.wains, 0.025);
          along(a, c, 0.05, 0.52, 0.09, M.trim, 0.045);
          for (let u = a + 0.35; u < c - 0.1; u += 0.7) { const [x, , z] = wd.pos(u, 0, 0.055); const groove = new T.Mesh(i % 2 === 0 ? new T.BoxGeometry(0.01, 0.36, 0.02) : new T.BoxGeometry(0.02, 0.36, 0.01), toon(shade(P.wainscot, 0.25))); groove.position.set(x, 0.26, z); g.add(groove); }
          along(a - (a === 0 ? 0.08 : 0), c + (c === wd.len ? 0.08 : 0), 0.07, WALL_H + 0.035, 0.24, M.trim);
        });
        wd.group = g;
      });
      // 牆從外面看也是實心的（門口留空）
      obs(b.x0 - 0.16, b.z0 - 0.16, b.x1 + 0.16, b.z0); obs(b.x0 - 0.16, b.z0, b.x0, b.z1 + 0.16); obs(b.x0, b.z1, b.x1 + 0.16, b.z1 + 0.16);
      obs(b.x1, b.z0, b.x1 + 0.16, b.door[0]); obs(b.x1, b.door[1], b.x1 + 0.16, b.z1 + 0.16);
      const deco = (wi, u, y, obj, o = 0.02) => { const wd = WALLS[wi], [x, yy, z] = wd.pos(u, y, o); obj.position.set(x, yy, z); obj.rotation.y = wd.rot; wd.group.add(obj); return obj; };
      // door frame + doormat
      [du0 - 0.05, du1 + 0.05].forEach((u) => deco(2, u, WALL_H / 2, mk(new T.BoxGeometry(0.1, WALL_H, 0.26), M.trim), -0.08));
      deco(2, (du0 + du1) / 2, WALL_H - 0.06, mk(new T.BoxGeometry(du1 - du0 + 0.2, 0.12, 0.26), M.trim), -0.08);
      add(mk(flatRR(0.9, 1.1, 0.2), toon(shade(COLORS.biz, 0.2)), b.x1 - 0.55, 0.012, (b.door[0] + b.door[1]) / 2));
      return deco;
    }
    const decos = L.buildings.map(buildingWalls);
    const deco = decos[0];

    // window sky follows the time of day
    const skyCv = document.createElement('canvas'); skyCv.width = 128; skyCv.height = 96;
    const skyTex = new T.CanvasTexture(skyCv);
    function paintSky(s) {
      const g = skyCv.getContext('2d'), w = 128, h = 96;
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, s.win[0]); gr.addColorStop(1, s.win[1]); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      if (s.star > 0.05) { g.fillStyle = `rgba(255,255,240,${s.star})`; [[14, 12], [40, 22], [70, 10], [96, 28], [110, 14], [24, 40], [84, 46]].forEach(([x, y]) => g.fillRect(x, y, 2, 2)); g.beginPath(); g.arc(100, 24, 9, 0, Math.PI * 2); g.fill(); g.fillStyle = s.win[0]; g.beginPath(); g.arc(104, 21, 8, 0, Math.PI * 2); g.fill(); }
      const cloud = 1 - s.star;
      if (cloud > 0.05) { g.fillStyle = `rgba(255,255,255,${0.9 * cloud})`; [[34, 42, 12], [48, 38, 16], [62, 43, 11], [92, 66, 9], [103, 64, 12]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }); }
      skyTex.needsUpdate = true;
    }
    const windowObj = (w = 1.1, h = 0.6) => {
      const o = new T.Group();
      o.add(mk(rboxGeo(w + 0.14, h + 0.14, 0.06, 0.08), M.trim, 0, 0, 0.03, 0.02));
      const pane = new T.Mesh(new T.PlaneGeometry(w, h), basic(0xffffff, { map: skyTex })); pane.position.z = 0.065; o.add(pane);
      o.add(mk(new T.BoxGeometry(0.04, h, 0.02), M.trim, 0, 0, 0.075)); o.add(mk(new T.BoxGeometry(w, 0.04, 0.02), M.trim, 0, 0, 0.075));
      o.add(mk(rboxGeo(w + 0.3, 0.05, 0.14, 0.03), M.trim, 0, -h / 2 - 0.07, 0.07, 0.02));
      return o;
    };
    const artTex = (a, b, c) => tex2(96, 128, (g, w, h) => {
      g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.beginPath(); g.arc(62, 44, 20, 0, Math.PI * 2); g.fill();
      g.fillStyle = c; g.beginPath(); g.moveTo(0, h); g.quadraticCurveTo(30, 60, 60, 96); g.quadraticCurveTo(80, 78, w, 88); g.lineTo(w, h); g.fill();
    });
    const frame = (tex, w = 0.45, h = 0.6) => {
      const o = new T.Group(); o.add(mk(rboxGeo(w + 0.1, h + 0.1, 0.05, 0.05), M.trim, 0, 0, 0.025, 0.03));
      const p = new T.Mesh(new T.PlaneGeometry(w, h), toon(0xffffff)); p.material = new T.MeshToonMaterial({ map: tex, gradientMap: grad }); p.position.z = 0.055; o.add(p); return o;
    };
    const bunting = (len) => {
      const o = new T.Group(), cols = [COLORS.biz, COLORS.family, 0xf5c83a, COLORS.cfo, COLORS.work, COLORS.personal];
      const tri = new T.Shape(); tri.moveTo(-0.11, 0); tri.lineTo(0.11, 0); tri.lineTo(0, -0.22); const tg = new T.ShapeGeometry(tri);
      const n = Math.floor(len / 0.5);
      for (let k = 0; k < n; k++) {
        const u = -len / 2 + 0.25 + k * 0.5, sag = -0.06 * (1 - Math.pow((2 * u) / len, 2));
        const f = new T.Mesh(tg, new T.MeshToonMaterial({ color: cols[k % cols.length], gradientMap: grad, side: T.DoubleSide })); f.position.set(u, sag, 0.03); o.add(f);
      }
      const pts = []; for (let k = 0; k <= 20; k++) { const u = -len / 2 + (k / 20) * len; pts.push(new T.Vector3(u, -0.06 * (1 - Math.pow((2 * u) / len, 2)), 0.03)); }
      o.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 40, 0.008, 4), basic(0x5a4a3a)));
      return o;
    };
    const clockObj = () => {
      const o = new T.Group();
      const face = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.05, 32), toon(0xfff8ec)); face.rotation.x = Math.PI / 2; face.position.z = 0.03; o.add(face);
      const rim = new T.Mesh(new T.TorusGeometry(0.24, 0.03, 8, 32), M.trim); rim.position.z = 0.05; o.add(rim);
      const hand = (l, w) => { const h = new T.Group(); const m = new T.Mesh(new T.BoxGeometry(w, l, 0.01), basic(0x3a3f48)); m.position.y = l / 2; h.add(m); h.position.z = 0.065; o.add(h); return h; };
      const hh = hand(0.12, 0.03), mm = hand(0.18, 0.02); hh.userData.dynamic = mm.userData.dynamic = true;
      world.ticks.push((t, hour) => { const m = (hour % 1) * 60; mm.rotation.z = -(m / 60) * Math.PI * 2; hh.rotation.z = -((hour % 12) / 12) * Math.PI * 2; });
      return o;
    };
    deco(1, 2.0, 0.85, windowObj()); deco(1, 6.5, 0.85, windowObj()); deco(1, 9.8, 0.85, windowObj(1.3));
    deco(1, 13.7, 0.9, clockObj()); deco(1, 12.2, 0.84, frame(artTex('#f3e2b8', '#d9793b', '#6f9e84'), 0.36, 0.42));   // 會議室北牆右邊（原本一幅畫）換成決策布告欄，見下面「辦公室小物件」
    deco(1, 8, WALL_H - 0.02, bunting(15), 0.1);
    deco(0, 2.0, 0.85, windowObj(1.0)); deco(0, 8.9, 0.84, frame(artTex('#d8e8f0', '#e0a93a', '#4b74c8'), 0.36, 0.42)); deco(0, 9.6, 0.8, frame(artTex('#f0dbe2', '#7a5cc2', '#d9793b'), 0.3, 0.36));
    deco(0, 9.6, WALL_H - 0.02, bunting(4.5), 0.1);
    deco(2, 2.5, 0.85, windowObj()); deco(2, 7.4, 0.85, windowObj());
    deco(3, 5.6, 0.85, windowObj()); deco(3, 12.3, 0.85, windowObj(1.3)); deco(3, 1.3, 0.86, frame(artTex('#f3e0cc', '#c2415a', '#e0a93a'), 0.36, 0.42));
    // 分館：同樣的牆、窗戶、一幅畫、一串小旗子
    L.buildings.slice(1).forEach((b, k) => {
      const dd = decos[k + 1], bd = b.z1 - b.z0;
      [2.4, 6.2, 9.8, 13.4].forEach((u, i) => dd(1, u, 0.85, windowObj(i % 2 ? 1.3 : 1.1)));
      [2.4, 8, 13.4].forEach((u) => dd(3, u, 0.85, windowObj()));
      for (let u = 1.8; u < bd - 1; u += 3.6) dd(0, u, 0.85, windowObj(1.0));
      if (bd > 5) dd(2, Math.min(bd - 1.2, 4.2), 0.84, frame(artTex(['#f3e2b8', '#d8e8f0', '#f0dbe2'][k % 3], '#d9793b', '#4b74c8'), 0.36, 0.42));
      dd(1, 8, WALL_H - 0.02, bunting(15), 0.1);
    });

    // ---------- glass partitions ----------
    const glassMat = new T.MeshBasicMaterial({ color: 0xbfe0f5, transparent: true, opacity: 0.22, depthWrite: false });
    const glass = (x0, z0, x1, z1) => {
      const w = Math.max(0.06, x1 - x0), d = Math.max(0.06, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const g = new T.Mesh(new T.BoxGeometry(w, 1.1, d), glassMat); g.position.set(cx, 0.6, cz); scene.add(g);
      add(mk(rboxGeo(w + 0.06, 0.06, d + 0.06, 0.03), M.trim, cx, 1.18, cz, 0.03));
      add(mk(rboxGeo(w + 0.06, 0.06, d + 0.06, 0.03), M.trim, cx, 0.05, cz, 0.03));
      obs(x0 - 0.03, z0 - 0.03, x1 + 0.03, z1 + 0.03);
    };
    glass(4, 0, 4, 4); glass(0, 4, 2.8, 4);
    glass(11.5, 0, 11.5, 3.9);

    // ---------- 室內（2026-09-13 精緻化）：KayKit 家具＋自己做的桌子，靜態的全部照材質合併 ----------
    // 桌子一多（?stress=12 有上百張）每個零件各自一個 mesh 會變成上千個 draw call，所以不會動的東西都丟進 batch，最後併成幾個 mesh。
    // 會變的（螢幕上的咖啡、灰塵、文件堆、紅燈、送來的報告）才是獨立物件，平常隱藏（隱藏的不畫）。
    const KK = window.KAYKIT, SIT_FWD = (window.PEOPLE && window.PEOPLE.SIT_FWD) || 0.07;
    const batch = makeBatch();
    const tmpObj = new T.Object3D();
    const matAt = (x, y, z, ry = 0, s = 1) => { tmpObj.position.set(x, y, z); tmpObj.rotation.set(0, ry, 0); tmpObj.scale.setScalar(s); tmpObj.updateMatrix(); return tmpObj.matrix.clone(); };
    const OLK = KK.outline(0.012);
    // KayKit 家具放進 batch：name、位置、面向（模型正面是 +z）、額外比例、色格改色
    function kay(name, x, y, z, ry = 0, opts = {}) {
      const geo = KK.geometry(name, { scale: opts.scale || 1, remap: opts.remap });
      if (!geo) return null;
      const m = matAt(x, y, z, ry);
      batch.add(geo, KK.material, m); if (opts.outline !== false) batch.add(KK.hullGeometry(geo), OLK, m);
      return geo;
    }
    // 任何 Object3D（mk() 做的小東西、含描邊子物件）照世界座標烤進 batch
    const bake = (obj) => batch.addTree(obj);
    const bRbox = (w, h, d, r, c, x, y, z, outline = 0.025) => bake(mk(rboxGeo(w, h, d, r), c instanceof T.Material ? c : toon(c), x, y, z, outline));
    const bBox = (w, h, d, c, x, y, z, outline = 0) => bake(mk(new T.BoxGeometry(w, h, d), c instanceof T.Material ? c : toon(c), x, y, z, outline));
    // 椅子：KayKit chair，椅墊（藍色那格）換成部門色；放在人坐下後臀部的下面（座位往面向挪 SIT_FWD）
    function chair(seatX, seatZ, face, color, kind = 'chair_A') {
      const fx = Math.sin(face), fz = Math.cos(face);
      kay(kind, seatX + fx * (SIT_FWD + 0.05), 0, seatZ + fz * (SIT_FWD + 0.05), face, { remap: { '2,1': tint(color, 0.08).getHex() } });   // KayKit 椅子的正面是 +z（椅背在 -z）
    }

    // ---------- 螢幕：所有桌子的螢幕共用一張大圖（每張桌子一格），所以全部螢幕合併成一個 mesh ----------
    const allDesks = 1 + plan.depts.reduce((n, d) => n + L.deskPlan[d].length, 0);
    const SC = { cols: 8, cw: 256, ch: 216 };                 // 一格：上面 256×150 螢幕（跟螢幕一樣 1.72:1）、下面 256×66 名牌
    SC.rows = Math.ceil(allDesks / SC.cols);
    if (SC.rows * SC.ch > 4096) { SC.cw = 128; SC.ch = 108; }
    const scrCv = document.createElement('canvas'); scrCv.width = SC.cols * SC.cw; scrCv.height = Math.max(1, SC.rows) * SC.ch;
    const scrTex = new T.CanvasTexture(scrCv); scrTex.encoding = T.sRGBEncoding; scrTex.anisotropy = 4;
    const screenMat = new T.MeshBasicMaterial({ map: scrTex, color: 0xffffff }), screenBase = new T.Color(0xffffff);
    world.screenMat = screenMat;
    let scrN = 0;
    const scrInfo = [];
    const SCR_H = 150 / 216;                         // 格子上面是螢幕畫面，下面是螢幕背面的名牌
    function drawCell(i) {
      const info = scrInfo[i]; if (!info) return;
      const g = scrCv.getContext('2d'), k = SC.cw / 256, x0 = (i % SC.cols) * SC.cw, y0 = Math.floor(i / SC.cols) * SC.ch, w = SC.cw, hs = SC.ch * SCR_H, hl = SC.ch - hs;
      const col = '#' + new T.Color(info.color).getHexString();
      const fit = (txt, px, maxW, weight = 700) => { let s = txt, f = px; g.font = `${weight} ${f}px ${I18N.FONT}`; while (f > 11 * k && g.measureText(s).width > maxW) { f -= 1; g.font = `${weight} ${f}px ${I18N.FONT}`; } while (s.length > 1 && g.measureText(s).width > maxW) s = s.slice(0, -2) + '…'; return s; };
      // 螢幕：深藍底、部門色標題列、專案名、幾行假程式碼
      g.fillStyle = '#1c2438'; g.fillRect(x0, y0, w, hs);
      g.fillStyle = col; g.fillRect(x0, y0, w, 12 * k);
      g.fillStyle = 'rgba(255,255,255,.55)'; [0, 1, 2].forEach((j) => { g.beginPath(); g.arc(x0 + (10 + j * 10) * k, y0 + 6 * k, 3 * k, 0, 7); g.fill(); });
      g.textBaseline = 'middle'; g.textAlign = 'left';
      g.fillStyle = '#ffffff'; g.fillText(fit(info.title, 34 * k, w - 20 * k), x0 + 10 * k, y0 + 38 * k);
      const code = ['#7cc4f0', '#86c47e', '#f5c83a', '#c5ccd8'];
      for (let j = 0; j < 7; j++) { const len = (50 + ((i * 37 + j * 53) % 140)) * k; g.fillStyle = code[(i + j) % 4]; g.globalAlpha = 0.75; g.fillRect(x0 + (10 + (j % 3) * 14) * k, y0 + (68 + j * 11) * k, len, 5 * k); }
      g.globalAlpha = 1;
      // 背面名牌：米白底、部門色邊、專案名（預設鏡頭看到的是螢幕背面）
      const ly = y0 + hs;
      g.fillStyle = '#f6f3ec'; g.fillRect(x0, ly, w, hl);
      g.fillStyle = col; g.fillRect(x0, ly, 12 * k, hl);
      g.fillStyle = '#1b2230'; g.fillText(fit(info.title, 36 * k, w - 28 * k), x0 + 20 * k, ly + hl / 2 + 1);
      scrTex.needsUpdate = true;
    }
    const uvRect = (geo, i, top) => {           // 把平面的 uv 指到大圖第 i 格的螢幕（top）或名牌
      const W2 = scrCv.width, H2 = scrCv.height, x0 = (i % SC.cols) * SC.cw, y0 = Math.floor(i / SC.cols) * SC.ch, pad = 1.5;
      const ya = top ? y0 + pad : y0 + SC.ch * SCR_H + pad, yb = top ? y0 + SC.ch * SCR_H - pad : y0 + SC.ch - pad;
      const u0 = (x0 + pad) / W2, u1 = (x0 + SC.cw - pad) / W2, vT = 1 - ya / H2, vB = 1 - yb / H2, uv = geo.attributes.uv;
      uv.setXY(0, u0, vT); uv.setXY(1, u1, vT); uv.setXY(2, u0, vB); uv.setXY(3, u1, vB); return geo;
    };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => scrInfo.forEach((_, i) => drawCell(i)));

    // ---------- desks ----------
    const legMat = toon(P.leg), monMat = toon(0x2e3138), deskTop = toon(P.oak), pedMat = toon(0xc9a47c), drawerMat = toon(0xe2c7a3), metal = toon(0x8a929e);
    const steamTex = tex2(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
    const steamMat = new T.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0.75 });
    const steams = [];                                  // 會冒煙的東西：{ root, puffs, x0 }
    function steamPuffs(parent, x, y, z, n = 3, size = 0.07) {
      const g = new T.Group(); g.position.set(x, y, z); parent.add(g);
      const puffs = []; for (let i = 0; i < n; i++) { const s = new T.Sprite(steamMat); s.scale.setScalar(size); g.add(s); puffs.push(s); }
      steams.push({ g, puffs, size, off: Math.random() * 3 }); return g;
    }
    const lockTxt = tr('world.private');
    const SHADOW_GEO = new T.PlaneGeometry(1.25, 0.8), NOTE_GEO = new T.PlaneGeometry(0.11, 0.11);
    const NOTE_MAT = new T.MeshToonMaterial({ color: 0xf0524a, gradientMap: grad, side: T.DoubleSide }), NOTE_INK = new T.MeshBasicMaterial({ color: 0x7a1f1a, side: T.DoubleSide });
    // 灰塵：一層半透明的霧＋一顆顆灰點（只有均勻的半透明色在淺色桌面上幾乎看不出來）
    const dustTex = (haze, dots) => tex2(128, 128, (g) => {
      g.fillStyle = `rgba(120,104,84,${haze})`; g.fillRect(0, 0, 128, 128);
      let sd = 7; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < dots; i++) { g.fillStyle = `rgba(95,82,66,${0.35 + r() * 0.45})`; g.beginPath(); g.arc(r() * 128, r() * 128, 0.8 + r() * 2.2, 0, 7); g.fill(); }
    });
    const DUST_LIGHT = new T.MeshBasicMaterial({ map: dustTex(0.22, 70), transparent: true, depthWrite: false }), DUST_HEAVY = new T.MeshBasicMaterial({ map: dustTex(0.45, 220), transparent: true, depthWrite: false });
    const WEB_MAT = new T.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.6 });
    function desk(id, x, z, dept, o = {}) {
      const g = new T.Group(); g.position.set(x, 0, z); scene.add(g);     // 會變的東西
      const base = dept === 'nick' ? ZONE.nick : deptColor(dept), H = DESK.h, Dw = DESK.w, Dd = DESK.d;
      const p = o.project || null, k = o.k || 0, h = (id.length * 7 + k * 13 + x * 3) | 0;
      // 桌面、正面部門色邊條、左邊側板、右邊三層抽屜櫃、後面擋板
      bRbox(Dw, 0.05, Dd, 0.05, deskTop, x, H - 0.025, z, 0.025);
      bBox(Dw - 0.12, 0.02, 0.025, base, x, H - 0.045, z + Dd / 2 - 0.005);
      bBox(0.045, H - 0.05, Dd - 0.06, legMat, x - Dw / 2 + 0.05, (H - 0.05) / 2, z, 0.03);
      bBox(0.3, H - 0.06, Dd - 0.08, pedMat, x + Dw / 2 - 0.19, (H - 0.06) / 2, z, 0.02);
      for (let j = 0; j < 3; j++) {
        const dy = 0.06 + j * 0.115;
        bBox(0.26, 0.1, 0.02, drawerMat, x + Dw / 2 - 0.19, dy + 0.02, z - (Dd - 0.08) / 2 - 0.008);
        bBox(0.07, 0.012, 0.012, metal, x + Dw / 2 - 0.19, dy + 0.045, z - (Dd - 0.08) / 2 - 0.022);
      }
      bBox(Dw - 0.42, 0.2, 0.02, legMat, x - 0.1, H - 0.16, z + Dd / 2 - 0.06);
      // 螢幕（或筆電）：畫面指到大圖的格子；背面名牌
      const cell = scrN++;
      scrInfo[cell] = { title: o.title || '', color: base };
      let screenTop = H + 0.4, noteAt = null;
      if (o.laptop) {
        bBox(0.36, 0.018, 0.24, 0x9aa0a8, x + 0.02, H + 0.009, z - 0.02, 0.04);
        bBox(0.3, 0.012, 0.13, 0x7d838c, x + 0.02, H + 0.02, z - 0.06);
        const lid = new T.Group(); lid.position.set(x + 0.02, H + 0.018, z + 0.1); lid.rotation.x = 0.28;
        lid.add(mk(rboxGeo(0.36, 0.24, 0.015, 0.02), toon(0x9aa0a8), 0, 0.12, 0, 0.04));
        const scr = new T.Mesh(uvRect(new T.PlaneGeometry(0.32, 0.2), cell, true), screenMat); scr.position.set(0, 0.125, -0.009); scr.rotation.y = Math.PI; lid.add(scr);
        const lab = new T.Mesh(uvRect(new T.PlaneGeometry(0.3, 0.075), cell, false), screenMat); lab.position.set(0, 0.12, 0.009); lid.add(lab);
        bake(lid); screenTop = H + 0.25; noteAt = [x + 0.19, H + 0.24, z + 0.1];
      } else if (!o.bare) {
        const mon = new T.Group(); mon.position.set(x, 0, z + 0.14);
        mon.add(mk(rboxGeo(0.48, 0.3, 0.035, 0.03), monMat, 0, H + 0.25, 0, 0.03));
        mon.add(mk(new T.BoxGeometry(0.035, 0.12, 0.03), monMat, 0, H + 0.07, 0.035));
        mon.add(mk(new T.BoxGeometry(0.18, 0.014, 0.12), monMat, 0, H + 0.007, 0.03, 0.03));
        const scr = new T.Mesh(uvRect(new T.PlaneGeometry(0.43, 0.25), cell, true), screenMat); scr.position.set(0, H + 0.25, -0.019); scr.rotation.y = Math.PI; mon.add(scr);
        const lab = new T.Mesh(uvRect(new T.PlaneGeometry(0.3, 0.075), cell, false), screenMat); lab.position.set(0, H + 0.3, 0.019); mon.add(lab);
        bake(mon); noteAt = [x + 0.2, H + 0.39, z + 0.12];
        // 鍵盤、滑鼠
        bBox(0.32, 0.016, 0.11, 0xe3e6ea, x - 0.03, H + 0.008, z - 0.1, 0.03);
        bBox(0.28, 0.006, 0.08, 0xaeb4bd, x - 0.03, H + 0.018, z - 0.1);
        const mouse = mk(sph(0.028, 8, 5), toon(0xe3e6ea), x + 0.2, H + 0.01, z - 0.13, 0.06); mouse.scale.set(0.8, 0.45, 1.1); bake(mouse);
      }
      // 真的卡住（有卡點而且 3 天以上沒進度）：螢幕角落貼一張紅色便利貼（兩面都看得到）
      if (p && window.ORG.isStuck(p) && noteAt) {
        const note = new T.Mesh(NOTE_GEO, NOTE_MAT);
        note.position.set(...noteAt); note.rotation.set(0, 0.25, -0.2); bake(note);
        [0.02, -0.01, -0.035].forEach((dy, j) => { const ln = new T.Mesh(new T.PlaneGeometry(0.07 - j * 0.012, 0.008), NOTE_INK); ln.position.set(noteAt[0], noteAt[1] + dy, noteAt[2]); ln.rotation.set(0, 0.25, -0.2); ln.translateZ(-0.004); bake(ln); ln.translateZ(0.008); bake(ln); });
      }
      // 每張桌子不太一樣的小東西
      const pick = o.piggy || o.plant || o.globe || o.books || o.tableLamp ? -1 : h % 4;
      if (pick === 0) {                                                // 筆筒
        bake(mk(new T.CylinderGeometry(0.035, 0.03, 0.08, 12), toon(0x3a3f48), x - 0.38, H + 0.04, z - 0.02, 0.06));
        [[0xe8687f, 0.01, -0.1], [0xf5c83a, -0.012, 0.12], [0x5b8def, 0.004, 0.02]].forEach(([c, dx, rz]) => { const pen = mk(new T.CylinderGeometry(0.006, 0.006, 0.11, 6), toon(c), x - 0.38 + dx, H + 0.1, z - 0.02); pen.rotation.z = rz; bake(pen); });
      } else if (pick === 1) {                                         // 一疊書
        bRbox(0.16, 0.03, 0.12, 0.01, 0x4b74c8, x - 0.36, H + 0.015, z + 0.02, 0.05); bRbox(0.15, 0.028, 0.11, 0.01, 0xd9793b, x - 0.355, H + 0.044, z + 0.02, 0.05);
      } else if (pick === 2) kay(h % 2 ? 'cactus_small_A' : 'cactus_small_B', x - 0.37, H, z + 0.02, h, { scale: 0.45 });
      else if (pick === 3) kay('pictureframe_standing_A', x - 0.36, H, z + 0.08, -0.4, { scale: 0.4 });
      if (o.books) { kay('book_set', x - 0.34, H + 0.25 * KK.KSCALE * 0.5, z + 0.1, 0, { scale: 0.5 }); }
      if (o.piggy) {
        const pig = new T.Group(); pig.position.set(x - 0.34, H, z + 0.02); const pk = toon(0xf7a8c4);
        const bd = mk(sph(0.07), pk, 0, 0.065, 0, 0.08); bd.scale.set(1.2, 1, 1); pig.add(bd);
        const sn = mk(new T.CylinderGeometry(0.026, 0.026, 0.02, 12), pk, 0.09, 0.07, 0, 0.1); sn.rotation.z = Math.PI / 2; pig.add(sn);
        [-1, 1].forEach((s) => pig.add(mk(new T.ConeGeometry(0.022, 0.035, 8), pk, 0.045, 0.14, s * 0.03, 0.1)));
        pig.rotation.y = -0.6; bake(pig);
      }
      if (o.plant) kay('cactus_small_B', x - 0.37, H, z + 0.04, 0.3, { scale: 0.55 });
      if (o.globe) { bake(mk(sph(0.08), toon(0x5aa7d8), x - 0.35, H + 0.12, z + 0.06, 0.06)); bake(mk(new T.CylinderGeometry(0.045, 0.055, 0.035, 12), toon(0xd9a93f), x - 0.35, H + 0.018, z + 0.06)); }
      if (o.tableLamp) kay('lamp_table', x - 0.38, H, z + 0.1, 0.3, { scale: 0.38 });
      // 椅子
      chair(x, z - 0.62, 0, base, dept === 'nick' ? 'chair_B' : 'chair_A');
      { const sh = new T.Mesh(SHADOW_GEO, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.set(x, 0.011, z); bake(sh); }
      // ---- 會變的東西（director 依資料開關）----
      // 今天有進度：冒煙的咖啡
      const coffee = new T.Group(); coffee.position.set(0.4, H, -0.04);
      const mg = KK.mugGeometry(0.3), mug = new T.Mesh(mg, KK.material); mug.add(new T.Mesh(KK.hullGeometry(mg), OLK)); mug.rotation.y = -0.9; coffee.add(mug);
      steamPuffs(coffee, 0, 0.1, 0, 3, 0.06); g.add(coffee);
      // 一週以上沒動：薄灰；兩週以上（釘回桌上的）：厚灰＋蜘蛛網
      const dustLight = new T.Group(); {
        const film = new T.Mesh(new T.PlaneGeometry(Dw - 0.08, Dd - 0.08), DUST_LIGHT); film.rotation.x = -Math.PI / 2; film.position.y = H + 0.002; dustLight.add(film);
        [[-0.25, 0.08], [0.1, -0.15]].forEach(([a, b]) => dustLight.add(mk(sph(0.025, 8, 6), toon(0xc9bda5), a, H + 0.008, b)));
      } g.add(dustLight);
      const dust = new T.Group(); {
        const film = new T.Mesh(new T.PlaneGeometry(Dw - 0.04, Dd - 0.04), DUST_HEAVY); film.rotation.x = -Math.PI / 2; film.position.y = H + 0.003; dust.add(film);
        [[-0.2, 0.05], [0.18, -0.1], [0.3, 0.14], [-0.35, -0.15]].forEach(([a, b]) => dust.add(mk(sph(0.035, 10, 8), toon(0xb9ab90), a, H + 0.01, b)));
        const web = new T.Mesh(new T.CircleGeometry(0.12, 6), WEB_MAT); web.position.set(Dw / 2 - 0.02, H - 0.08, Dd / 2 - 0.02); web.rotation.y = Math.PI / 4; dust.add(web);
      } g.add(dust);
      const stack = new T.Group(); for (let i = 0; i < 6; i++) stack.add(mk(new T.BoxGeometry(0.2, 0.03, 0.15), toon(0xfff8ec), 0.3, H + 0.015 + i * 0.032, 0.06 + (i % 2) * 0.012, 0.08)); g.add(stack);
      const mail = mk(new T.BoxGeometry(0.2, 0.012, 0.15), toon(0xfff8ec), -0.2, H + 0.006, 0.02, 0.1); mail.add(mk(new T.BoxGeometry(0.12, 0.004, 0.02), basic(0x5b8def), 0, 0.008, -0.03)); g.add(mail);
      const lamp = new T.Group(); lamp.add(mk(new T.CylinderGeometry(0.05, 0.06, 0.03, 12), toon(0x3a3f48), -0.4, H + 0.015, -0.18));
      const bulb = new T.Mesh(sph(0.055, 14, 10), basic(0xe0453a)); bulb.position.set(-0.4, H + 0.08, -0.18); lamp.add(bulb);
      const halo = new T.Mesh(sph(0.12, 14, 10), basic(0xe0453a, { transparent: true, opacity: 0.25, depthWrite: false })); halo.position.copy(bulb.position); lamp.add(halo); g.add(lamp);
      obs(x - Dw / 2, z - Dd / 2, x + Dw / 2, z + Dd / 2);
      const d = { id, dept, x, z, seat: [x, z - 0.62], front: [x, z + 0.72], project: p, cell, coffee, dust, dustLight, stack, mail, lamp, bulb, halo };
      coffee.visible = false; dust.visible = false; dustLight.visible = false; lamp.visible = false; mail.visible = false; stack.children.forEach((s) => (s.visible = false));
      world.desks[id] = d;
      return d;
    }
    const titleFor = (p, dept) => {
      if (!p) return dept === 'nick' ? 'Nick' : ORG.label(dept, window.OFFICE_STATE);
      return p.private || ORG.isPrivate(p.dept) ? lockTxt : p.name;     // 私密部門的專案名永遠不上螢幕
    };
    desk('nick', 1.8, 1.9, 'nick', { title: 'Nick', tableLamp: true });
    // 部門的桌子全部照 layout 產生：id = 部門-第幾張（1 起算；幕僚長的固定座位是 chief-1）
    plan.depts.forEach((dept) => {
      const reg = ORG.byId[dept] || {}, list = world.deptDesks[dept] = [];
      L.deskPlan[dept].forEach((spot, k) => {
        const p = (plan.desks[dept] || [])[k] || null;
        const o = Object.assign({}, reg.deskAll || {}, k === 0 ? reg.desk || {} : {}, { project: p, k, title: titleFor(p, dept) });
        const dk = desk(dept + '-' + (k + 1), spot.x, spot.z, dept, o); dk.index = k; dk.building = spot.fixed ? 0 : spot.island.building; list.push(dk);
      });
    });
    world.desks.chief = world.desks['chief-1'];            // 舊名字（事件路線用）
    scrInfo.forEach((_, i) => drawCell(i));

    // ---------- board room：兩張長桌併起來、8 張椅子面向桌子中間 ----------
    world.boardCenter = [13.75, 2.3];
    [-0.615, 0.615].forEach((dx) => kay('table_medium_long', 13.75 + dx, 0, 2.3));
    obs(12.5, 1.88, 15.0, 2.72);
    kay('book_set', 13.2, 0.41 + 0.25 * KK.KSCALE * 0.6, 2.25, 0.2, { scale: 0.6 });
    bRbox(0.14, 0.14, 0.14, 0.06, 0xfff8ec, 14.25, 0.48, 2.3, 0.05);
    [[0, 0], [0.06, 0.04], [-0.06, 0.03]].forEach(([dx, dz], k) => bake(mk(sph(0.055), toon([0xe8687f, 0xf5c83a, 0x9a7ee0][k]), 14.25 + dx, 0.6, 2.3 + dz, 0.08)));
    world.boardSeats = [[15.43, 2.3], [12.07, 2.3], [13.0, 1.45], [13.75, 1.45], [14.5, 1.45], [13.0, 3.15], [13.75, 3.15], [14.5, 3.15]];
    world.boardSeats.forEach((s) => chair(s[0], s[1], Math.atan2(world.boardCenter[0] - s[0], world.boardCenter[1] - s[1]), ZONE.board, 'chair_C'));
    // 部門多於 8 個：後來的人站在會議室邊上（sit=false）
    const BOARD_STAND = [[12.0, 4.35], [12.7, 4.35], [13.4, 4.35], [14.1, 4.35], [14.8, 4.35], [15.5, 4.35], [14.3, 0.75], [15.0, 0.75], [15.6, 0.75], [12.2, 5.3], [12.9, 5.3], [13.6, 5.3], [14.3, 5.3], [15.0, 5.3]];
    world.boardSeat = (i) => (i < world.boardSeats.length ? { at: world.boardSeats[i], sit: true } : { at: BOARD_STAND[(i - world.boardSeats.length) % BOARD_STAND.length], sit: false });

    // ---------- pantry：流理台（櫃門、水槽）、咖啡機（會冒煙）、杯子、甜甜圈、冰箱 ----------
    {
      const PX = 0.42;
      bRbox(0.6, 0.44, 1.6, 0.04, 0xe9e2d6, PX, 0.22, 11.0, 0.02);                          // 櫃體
      [10.42, 10.82, 11.22, 11.62].forEach((cz) => { bRbox(0.02, 0.34, 0.36, 0.01, 0xd6cbb8, PX + 0.305, 0.2, cz, 0); bBox(0.012, 0.012, 0.08, metal, PX + 0.32, 0.33, cz + 0.12); });
      bRbox(0.66, 0.04, 1.66, 0.02, P.walnut, PX, 0.46, 11.0, 0.03);                        // 檯面
      bRbox(0.34, 0.012, 0.3, 0.03, 0x9fb3c2, PX - 0.02, 0.482, 11.45, 0);                    // 水槽
      const tap = mk(new T.CylinderGeometry(0.012, 0.012, 0.14, 8), metal, PX - 0.18, 0.55, 11.45); bake(tap); const spout = mk(new T.BoxGeometry(0.1, 0.014, 0.014), metal, PX - 0.14, 0.615, 11.45); bake(spout);
      obs(0.12, 10.2, 0.75, 11.83);
      // 咖啡機
      bRbox(0.3, 0.34, 0.28, 0.05, 0x2e3138, PX - 0.03, 0.65, 10.55, 0.04);
      bRbox(0.2, 0.05, 0.2, 0.03, 0x4a4f58, PX - 0.03, 0.85, 10.55, 0.03);
      bBox(0.04, 0.03, 0.06, 0xd0d4da, PX + 0.08, 0.66, 10.55);
      bake(mk(new T.CylinderGeometry(0.035, 0.03, 0.06, 12), toon(0xfff8ec), PX + 0.1, 0.51, 10.55, 0.06));
      const bean = mk(sph(0.018, 8, 6), basic(0x6fdc8c), PX + 0.12, 0.76, 10.46); bake(bean);
      steamPuffs(scene, PX + 0.1, 0.58, 10.55, 4, 0.09);
      // 杯子一排、甜甜圈
      [10.82, 10.92, 11.02].forEach((cz, j) => { const cg = KK.mugGeometry(0.28); batch.add(cg, KK.material, matAt(PX - 0.05, 0.48 + 0.239 * KK.KSCALE * 0.28, cz, 1.2 + j)); });
      [[0.35, 11.2 - 0.02, 0xf7a8c4], [0.5, 11.3, 0xf5c83a]].forEach(([dx, dz, c]) => { const dn = mk(new T.TorusGeometry(0.05, 0.025, 8, 16), toon(c), dx, 0.5, dz, 0.1); dn.rotation.x = Math.PI / 2; bake(dn); });
      // 冰箱
      bRbox(0.62, 1.1, 0.55, 0.1, 0x9cc0d8, 2.0, 0.55, 11.62, 0.02);
      bBox(0.6, 0.012, 0.02, 0x7fa0b8, 2.0, 0.72, 11.35); bBox(0.03, 0.22, 0.03, 0xfff8ec, 1.76, 0.9, 11.33); bBox(0.03, 0.14, 0.03, 0xfff8ec, 1.76, 0.5, 11.33);
      bBox(0.08, 0.1, 0.005, 0xf5c83a, 2.12, 0.95, 11.343); bBox(0.07, 0.07, 0.005, 0xe8687f, 1.98, 0.86, 11.343);
      obs(1.69, 11.35, 2.31, 11.9);
    }
    world.pantry = [1.15, 10.9];

    // ---------- lounge：沙發、單人椅、矮桌、地毯、落地燈、牆上的畫（主辦公室左下角，茶水間旁邊） ----------
    world.lounge = [1.45, 8.85];
    kay('rug_oval_A', 1.45, 0.004, 8.85, Math.PI / 2, { scale: 0.95, outline: false, remap: { '0,1': 0xd9c7a8 } });
    kay('couch_pillows', 0.5, 0, 8.85, Math.PI / 2); obs(0.15, 8.22, 0.85, 9.48);
    kay('table_low', 1.45, 0, 8.85, Math.PI / 2); obs(1.12, 8.35, 1.78, 9.35);
    kay('book_set', 1.4, 0.205 + 0.25 * KK.KSCALE * 0.45, 8.7, 0.4, { scale: 0.45 });
    { const cg = KK.mugGeometry(0.3); batch.add(cg, KK.material, matAt(1.55, 0.205 + 0.239 * KK.KSCALE * 0.3, 9.05, 2)); }
    kay('armchair_pillows', 2.42, 0, 8.85, -Math.PI / 2); obs(2.07, 8.47, 2.77, 9.23);

    // ---------- 書櫃、櫃子、落地燈、植物 ----------
    const cabinet = (name, x, z, ry, w, d) => { kay(name, x, 0, z, ry); const hw = Math.abs(Math.sin(ry)) > 0.5 ? d / 2 : w / 2, hd = Math.abs(Math.sin(ry)) > 0.5 ? w / 2 : d / 2; obs(x - hw, z - hd, x + hw, z + hd); };
    const KS = KK.KSCALE;
    cabinet('cabinet_medium_decorated', 12.95, 0.33, 0, 2 * KS, 1 * KS);                  // 會議室北牆
    cabinet('cabinet_small_decorated', 0.33, 3.2, Math.PI / 2, 1 * KS, 1 * KS);           // Nick 辦公室西牆
    cabinet('cabinet_medium_decorated', 15.6, 6.9, -Math.PI / 2, 2 * KS, 1 * KS);         // 東牆
    cabinet('cabinet_small_decorated', 15.6, 8.8, -Math.PI / 2, 1 * KS, 1 * KS);
    const plant = (x, z, kind = 'bush') => {
      if (kind === 'cactus') { bake(mk(new T.CylinderGeometry(0.15, 0.12, 0.22, 16), toon(0xc98a5a), x, 0.11, z, 0.05)); kay((x * 10 | 0) % 2 ? 'cactus_medium_A' : 'cactus_medium_B', x, 0.2, z, x + z, { scale: 0.9 }); }
      else {
        bake(mk(new T.CylinderGeometry(0.17, 0.13, 0.3, 16), toon(0xc98a5a), x, 0.15, z, 0.05));
        const leaf = toon(0x6fae6a), leaf2 = toon(0x5a9a58);
        if (kind === 'bush') { bake(mk(sph(0.24), leaf, x, 0.5, z, 0.05)); bake(mk(sph(0.16), leaf2, x + 0.14, 0.62, z + 0.05, 0.06)); bake(mk(sph(0.14), leaf2, x - 0.12, 0.66, z - 0.06, 0.06)); }
        else { for (let k = 0; k < 5; k++) { const c = mk(new T.ConeGeometry(0.07, 0.5, 8), k % 2 ? leaf : leaf2, x, 0.5, z, 0.08); c.rotation.set(Math.cos(k * 1.3) * 0.45, 0, Math.sin(k * 1.3) * 0.45); bake(c); } }
      }
      obs(x - 0.2, z - 0.2, x + 0.2, z + 0.2);
    };
    // 植物、落地燈只放在固定房間與走道邊（桌子島的範圍 MAIN_REGIONS 以外）
    plant(0.45, 7.75, 'cactus'); plant(15.5, 7.95, 'tall');     // 東牆 z 5.6 那格給排程機櫃 plant(0.45, 0.45, 'bush'); plant(11.3, 5.0, 'bush'); plant(2.5, 5.0, 'cactus');
    const floorLamp = (x, z) => {
      kay('lamp_standing', x, 0, z, (x + z) * 1.7);
      const bm = new T.MeshBasicMaterial({ color: 0x5a4a3a }); bulbMats.push(bm);
      add(new T.Mesh(sph(0.06, 12, 10), bm)).position.set(x, 0.78, z);
      obs(x - 0.15, z - 0.15, x + 0.15, z + 0.15);
    };
    floorLamp(3.55, 0.45); floorLamp(15.65, 4.6); floorLamp(2.75, 9.7); floorLamp(15.55, 11.55); floorLamp(11.35, 0.45); floorLamp(0.4, 9.75);
    // 牆上的東西（跟著牆一起隱藏）：KayKit 畫框、牆上層架
    const wallKay = (wi, u, y, name, o = {}) => {
      const geo = KK.geometry(name, { scale: o.scale || 1, remap: o.remap }); if (!geo) return;
      const m = new T.Mesh(geo, KK.material); m.add(new T.Mesh(KK.hullGeometry(geo), OLK)); deco(wi, u, y, m, 0.02);
    };
    wallKay(0, 8.85, 0.72, 'pictureframe_large_A');
    wallKay(0, 9.5, 0.95, 'pictureframe_small_A'); wallKay(0, 8.2, 0.98, 'pictureframe_small_B');
    wallKay(2, 5.0, 0.62, 'shelf_B_small_decorated');
    wallKay(3, 9.0, 0.62, 'shelf_B_large_decorated');
    wallKay(1, 4.3, 0.8, 'pictureframe_medium');
    // 分館：四個角落放植物和落地燈、東牆一個書櫃，燈光最多加 4 盞（點光源太多會拖慢）
    let extraLights = 0;
    L.buildings.slice(1).forEach((b, k) => {
      plant(b.x0 + 0.45, b.z0 + 0.45, k % 2 ? 'tall' : 'bush'); plant(b.x0 + 0.45, b.z1 - 0.45, 'cactus');
      floorLamp(b.x1 - 0.45, b.z1 - 0.45); floorLamp(b.x1 - 0.45, b.z0 + 0.35);
      if (b.z1 - b.z0 > 4.5) cabinet('cabinet_small_decorated', b.x1 - 0.33, b.door[1] + 1.1, -Math.PI / 2, KS, KS);
      decos[k + 1](0, Math.min(b.z1 - b.z0 - 0.8, 3.0), 0.72, (() => { const geo = KK.geometry('pictureframe_medium'); const m = new T.Mesh(geo, KK.material); m.add(new T.Mesh(KK.hullGeometry(geo), OLK)); return m; })(), 0.02);
      [[b.x0 + 4, (b.z0 + b.z1) / 2], [b.x0 + 12, (b.z0 + b.z1) / 2]].forEach(([x, z]) => { if (extraLights >= 4) return; const l = new T.PointLight(0xffc680, 0, 7, 2); l.position.set(x, 1.6, z); scene.add(l); lampLights.push(l); extraLights++; });
    });

    // ---------- 辦公室小物件（2026-09-13）：人生辦公室剩下的訊號做成辦公室裡的小東西，不蓋新建築、底座不變大 ----------
    // 排程機櫃（東牆邊）、Nick 桌上等你的信封、北牆窗台的點子盆栽、白板上的研究日期＋NEW 磁鐵、會議室北牆的決策布告欄。
    // 資料只有數量與日期（ORG.signals）；不會動的部分烤進 batch 或牆，會閃的燈、磁鐵是獨立的小物件。
    // world.props：滑鼠移上去／點的目標（看不見的盒子，director.js 做提示）；world.spots：?focus= 與「今天」面板用的鏡頭位置
    const SIG = ORG.signals(window.OFFICE_STATE);
    world.signals = SIG; world.props = []; world.spots = {};
    const hitMat = new T.MeshBasicMaterial({ visible: false });
    const hitBox = (w, h, d, x = 0, y = 0, z = 0) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), hitMat); m.position.set(x, y, z); m.userData.dynamic = true; return m; };
    const FONT = I18N.FONT;
    const canvasRedraws = [];
    // 畫在 canvas 上的平面（字型晚一點才載好，所以記下來 fonts.ready 後重畫）
    const canvasPlane = (w, h, cw, ch, draw, opts = {}) => {
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const tex = new T.CanvasTexture(cv); tex.anisotropy = 4;
      const redraw = () => { const g = cv.getContext('2d'); g.clearRect(0, 0, cw, ch); draw(g, cw, ch); tex.needsUpdate = true; };
      redraw(); canvasRedraws.push(redraw);
      const mat = opts.toon ? new T.MeshToonMaterial({ map: tex, gradientMap: grad, transparent: !!opts.transparent }) : new T.MeshBasicMaterial({ map: tex, transparent: !!opts.transparent });
      return new T.Mesh(new T.PlaneGeometry(w, h), mat);
    };
    const glowTex = tex2(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
    const glowMat = (c) => new T.SpriteMaterial({ map: glowTex, color: c, transparent: true, depthWrite: false, blending: T.AdditiveBlending });

    // 1) 排程機櫃：東牆邊（原本高盆栽的位置）、正面朝南；一個排程一盞燈（綠＝正常、紅＝過期會閃、灰＝不知道），上面「排程」名牌
    {
      const RX = 15.45, RZ = 5.7, RW = 0.5, RH = 1.02, RD = 0.42, FZ = RZ + RD / 2;
      bRbox(RW, RH, RD, 0.03, monMat, RX, RH / 2, RZ, 0.02);                              // 顏色都借現有的材質（跟螢幕、咖啡機、把手同一個合併桶，不多 draw call）
      for (let i = 0; i < 5; i++) {                                                         // 五台伺服器：面板、把手、兩顆藍色小燈
        const y = 0.09 + i * 0.1;
        bBox(RW - 0.08, 0.08, 0.02, 0x4a4f58, RX, y + 0.04, FZ + 0.005);
        bBox(0.13, 0.012, 0.012, metal, RX - 0.1, y + 0.045, FZ + 0.02);
        [0, 1].forEach((j) => bBox(0.014, 0.014, 0.008, 0x7cc4f0, RX + 0.11 + j * 0.035, y + 0.045, FZ + 0.02));
      }
      const jobs = SIG.schedules.length ? SIG.schedules : [{ id: 'none', short: '—', state: 'unknown' }];
      const step = Math.min(0.15, 0.36 / jobs.length), lx = (i) => (i - (jobs.length - 1) / 2) * step;
      const plate = canvasPlane(0.42, 0.36, 256, 220, (g, w, h) => {
        g.fillStyle = '#1a1f2b'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#f5e6c8'; g.fillRect(58, 8, 140, 46); g.fillStyle = '#1a1f2b'; g.font = `700 36px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tr('world.rack'), 128, 33);
        g.fillStyle = '#ffffff'; g.font = `700 ${I18N.en ? (jobs.length > 3 ? 14 : 19) : jobs.length > 3 ? 20 : 28}px ${FONT}`;   // 英文字比較長（Research），字小一點
        jobs.forEach((j, i) => g.fillText(j.short, 128 + (lx(i) / 0.42) * 256, 190));
      });
      plate.position.set(RX, 0.79, FZ + 0.008); bake(plate);
      const lights = new T.Group(); scene.add(lights);
      const COL = { ok: 0x3fd46a, late: 0xf0453a, unknown: 0x8a929e };
      const blink = [];
      jobs.forEach((j, i) => {
        const c = COL[j.state], x = RX + lx(i), y = 0.8;
        const bulb = mk(rboxGeo(0.085, 0.075, 0.025, 0.02), new T.MeshBasicMaterial({ color: c }), x, y, FZ + 0.025); lights.add(bulb);
        if (j.state !== 'unknown') { const halo = new T.Sprite(glowMat(c)); halo.scale.setScalar(j.state === 'late' ? 0.19 : 0.14); halo.position.set(x, y, FZ + 0.06); lights.add(halo); if (j.state === 'late') blink.push({ bulb, halo }); }
      });
      if (blink.length) world.ticks.push((t) => { const on = Math.sin(t * 5) > -0.2; blink.forEach((b) => { b.bulb.material.color.setHex(on ? COL.late : 0x5a1f1c); b.halo.visible = on; }); });
      obs(RX - RW / 2, RZ - RD / 2, RX + RW / 2, RZ + RD / 2);
      const hit = hitBox(RW + 0.1, RH + 0.1, RD + 0.1, RX, RH / 2, RZ); scene.add(hit);
      world.props.push({ id: 'rack', hit, badgeAt: [RX, RH + 0.3, RZ] });
      world.spots.rack = [RX - 0.2, 0.55, RZ + 0.3];
    }

    // 2) 等你的信封：Nick 桌子右邊一個木頭文件盤，一件一封（最多疊 6 封，再多盤子前面掛「+N」）
    {
      const NX = 1.8, NZ = 1.9, H = DESK.h, TX = NX + 0.36, TZ = NZ + 0.03;
      bRbox(0.26, 0.016, 0.2, 0.02, P.walnut, TX, H + 0.008, TZ, 0.04);
      [-1, 1].forEach((s) => { bBox(0.26, 0.04, 0.014, legMat, TX, H + 0.028, TZ + s * 0.093); bBox(0.014, 0.04, 0.2, legMat, TX + s * 0.123, H + 0.028, TZ); });
      const n = Math.min(6, SIG.mail.count), env = toon(0xfff8ec), flapM = toon(0xe6d9c2), stamp = toon(0xe8687f);
      const tri = new T.Shape(); tri.moveTo(-0.092, 0); tri.lineTo(0.092, 0); tri.lineTo(0, 0.07); const flapGeo = new T.ShapeGeometry(tri); flapGeo.rotateX(-Math.PI / 2);
      for (let i = 0; i < n; i++) {
        // 一封一封錯開、轉一點角度疊著，看得出是好幾封；每封有信封蓋（三角形）和郵票
        const e = mk(new T.BoxGeometry(0.185, 0.012, 0.125), env, TX + ((i % 3) - 1) * 0.012, H + 0.024 + i * 0.013, TZ + ((i % 2) ? 0.012 : -0.01), 0.06);
        e.rotation.y = ((i % 2) ? 1 : -1) * (0.12 + i * 0.03);
        const flap = new T.Mesh(flapGeo, flapM); flap.position.set(0, 0.0065, 0.0625); e.add(flap);
        e.add(mk(new T.BoxGeometry(0.03, 0.003, 0.034), stamp, 0.065, 0.007, -0.035));
        bake(e);
      }
      if (SIG.mail.count > 6) {
        const tag = canvasPlane(0.1, 0.055, 128, 72, (g) => { g.fillStyle = '#e0453a'; g.fillRect(0, 0, 128, 72); g.fillStyle = '#fff'; g.font = `700 44px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+' + (SIG.mail.count - 6), 64, 38); });
        tag.position.set(TX + 0.06, H + 0.03, TZ + 0.102); bake(tag);
      }
      const hit = hitBox(0.3, 0.14, 0.24, TX, H + 0.05, TZ); scene.add(hit);
      world.props.push({ id: 'mail', hit, badgeAt: [TX, H + 0.5, TZ] });
      world.spots.mail = [TX - 0.1, H, TZ + 0.1];
    }

    // 3) 點子盆栽：主辦公室北牆最大那扇窗（u 9.8）的窗台，一個點子一盆（最多 8 盆，再多掛「+N」）；超過 30 天的盆栽垂頭、葉子發黃
    {
      const g = new T.Group(), N = Math.min(8, SIG.ideas.count);
      const wilt = SIG.ideas.count ? Math.min(N, Math.round((N * SIG.ideas.old) / SIG.ideas.count)) : 0;
      const potM = toon(0xc98a5a), soilM = toon(0x5a3a28), freshM = toon(0x6fae6a), oldM = toon(0xc2a95a);   // 四種顏色＝北牆合併後只多四個桶
      const Z = 0.105, stepX = 0.155;
      for (let i = 0; i < N; i++) {
        const x = (i - (N - 1) / 2) * stepX, old = i >= N - wilt;
        g.add(mk(new T.CylinderGeometry(0.034, 0.026, 0.055, 10), potM, x, 0.028, Z, 0.07));
        g.add(mk(new T.CylinderGeometry(0.038, 0.038, 0.012, 10), potM, x, 0.058, Z));
        g.add(mk(new T.CylinderGeometry(0.031, 0.031, 0.004, 10), soilM, x, 0.064, Z));
        const sprout = new T.Group(); sprout.position.set(x, 0.064, Z); g.add(sprout);
        const stemM = old ? oldM : freshM, leafM = stemM;
        const hgt = old ? 0.05 : 0.06 + ((i * 7) % 3) * 0.012;
        const stem = mk(new T.CylinderGeometry(0.004, 0.005, hgt, 5), stemM, 0, hgt / 2, 0); sprout.add(stem);
        const top = new T.Group(); top.position.y = hgt; sprout.add(top);
        [-1, 1].forEach((s) => {
          const leaf = mk(sph(0.022, 8, 6), leafM, s * 0.022, 0, 0, 0.12); leaf.scale.set(1.5, 0.35, 0.85);
          leaf.rotation.z = old ? s * -0.9 : s * 0.35; if (old) leaf.position.y = -0.012; top.add(leaf);
        });
        if (old) { sprout.rotation.z = ((i % 2) ? 1 : -1) * 0.55; sprout.rotation.x = 0.25; }
      }
      if (SIG.ideas.count > 8) {
        const tag = canvasPlane(0.17, 0.095, 128, 72, (cg) => { cg.fillStyle = '#4f8f4a'; cg.fillRect(0, 0, 128, 72); cg.fillStyle = '#ffffff'; cg.font = `700 46px ${FONT}`; cg.textAlign = 'center'; cg.textBaseline = 'middle'; cg.fillText('+' + (SIG.ideas.count - 8), 64, 38); });
        tag.position.set(-0.93, 0.13, 0.012); g.add(tag);                                    // 窗台左邊的牆上（右邊常被「今天」面板擋住）
      }
      g.add(hitBox(1.4, 0.2, 0.16, 0, 0.08, 0.09));
      deco(1, 9.8, 0.505, g, 0.02);
      world.props.push({ id: 'ideas', hit: g.children[g.children.length - 1] });
      world.spots.ideas = [9.8, 0.55, 0.9];
    }

    // 4) 決策布告欄：會議室北牆右邊，軟木板上釘幾張卡片；最上面那張寫最新的 D-### 與日期、總數（沒有標題）
    {
      const nb = new T.Group(), D = SIG.decisions;
      nb.add(mk(rboxGeo(0.86, 0.6, 0.04, 0.04), M.trim, 0, 0, 0.02, 0.02));
      const cork = canvasPlane(0.78, 0.52, 390, 260, (g, w, h) => {
        g.fillStyle = '#c9a26b'; g.fillRect(0, 0, w, h);
        let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '120,84,48' : '230,200,150'},${0.25 + r() * 0.3})`; g.fillRect(r() * w, r() * h, 2, 2); }
        const card = (x, y, cw, ch, rot, bg, pin, lines) => {
          g.save(); g.translate(x, y); g.rotate(rot);
          g.fillStyle = 'rgba(60,40,20,.25)'; g.fillRect(-cw / 2 + 3, -ch / 2 + 4, cw, ch);
          g.fillStyle = bg; g.fillRect(-cw / 2, -ch / 2, cw, ch);
          if (lines) { g.fillStyle = 'rgba(40,50,70,.35)'; for (let k = 0; k < lines; k++) g.fillRect(-cw / 2 + 10, -ch / 2 + 22 + k * 13, cw - 20 - ((k * 17) % 24), 4); }
          g.fillStyle = pin; g.beginPath(); g.arc(0, -ch / 2 + 8, 6, 0, 7); g.fill();
          g.restore();
        };
        card(70, 70, 96, 80, -0.12, '#fff3b0', '#4b74c8', 4);
        card(320, 78, 100, 84, 0.1, '#d8ecff', '#e0453a', 4);
        card(76, 196, 104, 76, 0.08, '#e3f5dc', '#f5c83a', 3);
        card(318, 196, 92, 74, -0.07, '#fde2e4', '#4fa57e', 3);
        g.save(); g.translate(196, 136); g.rotate(-0.03);
        g.fillStyle = 'rgba(60,40,20,.3)'; g.fillRect(-92 + 4, -84 + 5, 184, 168);
        g.fillStyle = '#fffdf7'; g.fillRect(-92, -84, 184, 168);
        g.fillStyle = '#e0453a'; g.beginPath(); g.arc(0, -72, 8, 0, 7); g.fill();
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#6a7282'; g.font = `500 20px ${FONT}`; g.fillText(tr('world.latestDecision'), 0, -44);
        g.fillStyle = '#1b2230'; g.font = `700 50px "IBM Plex Mono",${FONT}`; g.fillText(D ? D.latest : '—', 0, 2);
        g.fillStyle = '#b3372b'; g.font = `700 26px ${FONT}`; g.fillText(D && D.label ? D.label : '', 0, 44);
        g.fillStyle = '#6a7282'; g.font = `500 17px ${FONT}`; g.fillText(D && D.count ? tr('world.decisionCount', { n: D.count }) : '', 0, 70);
        g.restore();
      }, { toon: true });
      cork.position.z = 0.043; nb.add(cork);
      nb.add(hitBox(0.9, 0.64, 0.1, 0, 0, 0.05));
      deco(1, 14.85, 0.82, nb, 0.02);
      world.props.push({ id: 'notice', hit: nb.children[nb.children.length - 1] });
      world.spots.notice = [14.85, 0.8, 0.8];
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => canvasRedraws.forEach((f) => f()));

    // 靜態的東西合併（shadow 設定在最後 enableShadows 統一做）
    const batched = batch.flush(scene);
    world.batchInfo = { meshes: batched.length, verts: batched.reduce((n, m) => n + m.geometry.attributes.position.count, 0) };
    // 冒煙＋螢幕微微閃爍
    world.ticks.push((t) => {
      steams.forEach((s) => {
        if (!s.g.parent || !s.g.parent.visible) return;
        s.puffs.forEach((p, i) => { const k = (t * 0.55 + s.off + i / s.puffs.length) % 1; p.position.set(Math.sin(t * 2 + i * 2) * 0.015, k * 0.22, Math.cos(t * 1.7 + i) * 0.01); p.scale.setScalar(s.size * (0.5 + k * 1.3) * Math.sin(k * Math.PI)); });
      });
      const f = 0.965 + 0.035 * Math.sin(t * 17.3) * Math.sin(t * 2.3);
      screenMat.color.copy(screenBase).multiplyScalar(f);
    });
    world.screens = { canvas: scrCv, redraw: () => scrInfo.forEach((_, i) => drawCell(i)), cells: scrInfo };

    // ---------- whiteboard ----------
    // 畫布兩倍解析度（座標照舊用 256×160 寫）；右上角永遠寫著最新研究報告的日期，3 天內的報告板子右上角吸一顆會發亮的 NEW 磁鐵
    const wbCanvas = document.createElement('canvas'); wbCanvas.width = 512; wbCanvas.height = 320;
    const wbCtx = wbCanvas.getContext('2d'), wbTex = new T.CanvasTexture(wbCanvas); wbTex.anisotropy = 4;
    wbCtx.setTransform(2, 0, 0, 2, 0, 0);
    const wb = new T.Group();
    wb.add(mk(rboxGeo(1.6, 0.9, 0.05, 0.06), M.trim, 0, 0, 0.025, 0.02));
    const wbp = new T.Mesh(new T.PlaneGeometry(1.5, 0.8), new T.MeshToonMaterial({ map: wbTex, gradientMap: grad })); wbp.position.z = 0.055; wb.add(wbp);
    const RS = SIG.research;
    const researchNote = () => {
      wbCtx.textAlign = 'right'; wbCtx.textBaseline = 'middle';
      if (RS.date) { wbCtx.fillStyle = '#2f64c8'; wbCtx.font = `700 16px ${FONT}`; wbCtx.fillText(tr('world.newResearch', { label: RS.label }), RS.isNew ? 212 : 244, 21); }
      else { wbCtx.fillStyle = '#9aa0a8'; wbCtx.font = `500 13px ${FONT}`; wbCtx.fillText(tr('world.noResearch'), 244, 21); }
      wbTex.needsUpdate = true;
    };
    if (RS.isNew) {
      const mag = new T.Group(); mag.userData.dynamic = true; mag.position.set(0.63, 0.29, 0.07);
      const disc = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 0.03, 20), new T.MeshBasicMaterial({ color: 0xffc93a })); disc.rotation.x = Math.PI / 2; mag.add(disc);
      const txt = canvasPlane(0.11, 0.055, 128, 64, (g) => { g.fillStyle = '#b3372b'; g.font = '700 46px "IBM Plex Mono","Familjen Grotesk",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NEW', 64, 35); }, { transparent: true });
      txt.position.z = 0.017; mag.add(txt);
      const halo = new T.Sprite(glowMat(0xffd25a)); halo.scale.setScalar(0.3); halo.position.z = 0.01; mag.add(halo);
      wb.add(mag);
      world.ticks.push((t) => { const k = 0.5 + 0.5 * Math.sin(t * 3); mag.scale.setScalar(1 + k * 0.08); halo.material.opacity = 0.45 + k * 0.55; });
    }
    deco(0, 5.25, 0.85, wb);
    const wbHit = hitBox(1.62, 0.92, 0.12, 0, 0, 0.06); deco(0, 5.25, 0.85, wbHit);
    world.props.push({ id: 'whiteboard', hit: wbHit });
    world.spots.whiteboard = [0.9, 0.85, 5.25];
    let wbP = 0;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => world.whiteboard.draw(wbP));   // 字型載好後照目前寫到哪裡重畫
    world.whiteboard = {
      clear() { wbP = 0; wbCtx.fillStyle = '#fbfaf6'; wbCtx.fillRect(0, 0, 256, 160); researchNote(); wbTex.needsUpdate = true; },
      draw(p) {
        wbP = p;
        wbCtx.fillStyle = '#fbfaf6'; wbCtx.fillRect(0, 0, 256, 160); researchNote();
        const lines = 7, shown = p * lines;
        for (let i = 0; i < lines; i++) {
          const f = Math.max(0, Math.min(1, shown - i)); if (f <= 0) break;
          wbCtx.strokeStyle = i % 3 === 0 ? '#4b74c8' : '#3a3f48'; wbCtx.lineWidth = i === 0 ? 5 : 3; wbCtx.beginPath();
          const y = 22 + i * 19, len = (i === 0 ? 96 : 150 + ((i * 37) % 60)) * f;          // 標題線短一點：右上角要寫研究日期
          wbCtx.moveTo(18, y); for (let x = 0; x <= len; x += 6) wbCtx.lineTo(18 + x, y + Math.sin(x * 0.4 + i) * 2.5);
          wbCtx.stroke();
        }
        if (p > 0.85) { wbCtx.strokeStyle = '#c2415a'; wbCtx.lineWidth = 4; wbCtx.beginPath(); wbCtx.arc(210, 120, 22, 0, Math.PI * 2 * Math.min(1, (p - 0.85) / 0.15)); wbCtx.stroke(); }
        wbTex.needsUpdate = true;
      },
    };
    world.whiteboard.clear();
    world.research = [0.75, 5.25];

    world.queueSlots = [[3.4, 4.75], [4.2, 4.75], [5.0, 4.75], [5.8, 4.75], [6.6, 4.75]];
    world.nickDoor = [3.4, 3.9];

    // ---------- outside: a plinth under all the buildings, set in today's place (places.js) ----------
    // 底座貼著建築長：主辦公室＋分館＋中庭裡有蓋的設施（world.plots，預設只有倉庫）＋院子，外面一圈 MARGIN；門口步道、大門、信箱、路燈、長椅。
    // 草地顏色、樹、地標、天氣每天跟著「今天的地方」換（places.js 用 world.land 算位置）。
    const LAND = L.land, LW = LAND.x1 - LAND.x0, LD = LAND.z1 - LAND.z0;
    const IC = [(LAND.x0 + LAND.x1) / 2, (LAND.z0 + LAND.z1) / 2];      // plinth centre
    const LK = Math.max(LW / 28, LD / 22);                                // 底座比原本（28×22）大幾倍
    // 城市地面（第 2 階段）：底座不再浮在空中，是城市裡的一塊地——外面的街道、地景比底座低一點（GROUND_Y），中間一圈石頭路緣
    const GROUND_Y = -0.45;                               // 底座外面那一大片地的高度（海岸城市的海再低 place.sea.drop）
    { const R = Math.hypot(LW, LD) / 2 + 3; Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, far: Math.max(90, 60 * LK) }); sun.shadow.camera.updateProjectionMatrix(); sun.target.position.set(IC[0], 0, IC[1]); }
    const plinthMat = new T.MeshToonMaterial({ color: 0x7fb069, gradientMap: grad });
    const kerbMat = new T.MeshToonMaterial({ color: 0xb9b3a6, gradientMap: grad });
    add(mk(rboxGeo(LW, 1.2, LD, 1.0), plinthMat, IC[0], -0.62, IC[1], 0.008));
    add(mk(rboxGeo(LW + 0.5, 0.52, LD + 0.5, 1.2), kerbMat, IC[0], GROUND_Y + 0.26 - 0.12, IC[1], 0.01));      // 路緣：頂在 -0.05（比草地低一點點），外側是 0.4 高的石頭擋土邊
    // 底座外面一整片地（或海）：大到超過霧的最遠距離，所以永遠看不到邊；遠方由霧淡進天空
    const seaTex = tex2(128, 128, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(0,40,70,.10)'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; [[18, 22], [70, 40], [40, 78], [96, 96], [10, 112]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 12, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }); });
    seaTex.wrapS = seaTex.wrapT = T.RepeatWrapping; seaTex.repeat.set(2000 / 6, 2000 / 6);
    const landMat = new T.MeshToonMaterial({ color: 0x86ad6a, gradientMap: grad });
    const ground = new T.Mesh(new T.CircleGeometry(1000, 48), landMat); ground.rotation.x = -Math.PI / 2; ground.position.set(IC[0], GROUND_Y, IC[1]); ground.renderOrder = -2; ground.receiveShadow = false; scene.add(ground);
    world.ticks.push((t) => { if (landMat.map) { seaTex.offset.x = t * 0.012; seaTex.offset.y = Math.sin(t * 0.2) * 0.05; } });
    // 步道（每一段都有去處）：主辦公室門口 → 倉庫前 → 底座邊的大門（外面就是城市的街）；
    // 前面、後面的分館門口 → 中庭的南北步道 → 門口步道；左邊的分館門口 → 巷子 → 主辦公室和前面分館中間的橫街 → 南北步道
    world.spawn = [LAND.x1 - 0.8, PATH_Z]; world.entry = L.buildings[0].entry; world.gate = [LAND.x1, PATH_Z];
    const plank = (x0, z0, x1, z1) => {
      const w = x1 - x0, d = z1 - z0, horiz = w >= d;
      floorBatch.addTree(mk(rboxGeo(w, 0.04, d, 0.1), toon(0x9b6d49), (x0 + x1) / 2, 0.0, (z0 + z1) / 2, 0.01));
      if (horiz) for (let x = x0 + 0.3; x < x1 - 0.1; x += 0.45) floorBatch.addTree(mk(new T.BoxGeometry(0.02, 0.01, d - 0.04), toon(0x7a5238), x, 0.022, (z0 + z1) / 2));
      else for (let z = z0 + 0.3; z < z1 - 0.1; z += 0.45) floorBatch.addTree(mk(new T.BoxGeometry(w - 0.04, 0.01, 0.02), toon(0x7a5238), (x0 + x1) / 2, 0.022, z));
    };
    const paths = [];
    const walk = (x0, z0, x1, z1) => { plank(x0, z0, x1, z1); paths.push([x0, z0, x1, z1]); };
    walk(16, PATH_Z - 0.5, LAND.x1, PATH_Z + 0.5);
    const annexes = L.buildings.slice(1), sn = annexes.filter((b) => b.slot !== 'w'), west = annexes.filter((b) => b.slot === 'w');
    const CROSS_Z = 12 + ANNEX.gap / 2;
    if (sn.length || west.length) {
      const zs = sn.map((b) => b.entry[1]).concat(west.length ? [CROSS_Z] : []);
      const za = Math.min(PATH_Z, ...zs), zb = Math.max(PATH_Z, ...zs);
      if (zb > PATH_Z + 0.5) walk(SPINE_X - 0.5, PATH_Z + 0.5, SPINE_X + 0.5, zb + 0.5);
      if (za < PATH_Z - 0.5) walk(SPINE_X - 0.5, za - 0.5, SPINE_X + 0.5, PATH_Z - 0.5);
      sn.forEach((b) => walk(16, b.entry[1] - 0.5, SPINE_X - 0.5, b.entry[1] + 0.5));
    }
    if (west.length) {
      const AX = -ANNEX.gap / 2, zs = west.map((b) => b.entry[1]);
      walk(AX - 0.5, Math.min(...zs) - 0.5, AX + 0.5, Math.max(CROSS_Z, ...zs) + 0.5);
      west.forEach((b) => walk(b.x1, b.entry[1] - 0.5, AX - 0.5, b.entry[1] + 0.5));
      walk(AX + 0.5, CROSS_Z - 0.5, SPINE_X - 0.5, CROSS_Z + 0.5);
    }
    floorBatch.flush(scene);
    // 大門：兩根石柱＋橫樑＋燈，外面兩階台階下到城市的人行道
    {
      const GX = LAND.x1 - 0.35, stone = toon(0xcfc6b4), dark = toon(0x5a4a3a);
      [-0.85, 0.85].forEach((dz) => {
        rbox(0.36, 1.3, 0.36, 0.06, 0xcfc6b4, GX, 0.65, PATH_Z + dz, 0.03); obs(GX - 0.2, PATH_Z + dz - 0.2, GX + 0.2, PATH_Z + dz + 0.2);
        add(mk(new T.BoxGeometry(0.44, 0.08, 0.44), dark, GX, 1.34, PATH_Z + dz, 0.03));
        const bm = new T.MeshBasicMaterial({ color: 0x5a4a3a }); bulbMats.push(bm); add(new T.Mesh(sph(0.1, 12, 10), bm)).position.set(GX, 1.48, PATH_Z + dz);
      });
      add(mk(new T.BoxGeometry(0.16, 0.14, 2.1), dark, GX, 1.72, PATH_Z, 0.03));
      const signCv = document.createElement('canvas'); signCv.width = 256; signCv.height = 64;
      { const g = signCv.getContext('2d'); g.fillStyle = '#2e2733'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#f5e6c8'; g.font = '700 30px "Familjen Grotesk", "Noto Sans TC", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AGENT OFFICE', 128, 34); }
      const sign = new T.Mesh(new T.PlaneGeometry(1.3, 0.32), new T.MeshBasicMaterial({ map: new T.CanvasTexture(signCv) })); sign.position.set(GX + 0.09, 1.72, PATH_Z); sign.rotation.y = Math.PI / 2; scene.add(sign);
      [[0.3, -0.17], [0.85, -0.3]].forEach(([dx, top]) => add(mk(new T.BoxGeometry(0.55, top - (GROUND_Y + 0.1), 1.5), stone, LAND.x1 + dx, (top + GROUND_Y + 0.1) / 2, PATH_Z, 0.02)));
    }
    // 信箱在大門內側、路燈在主辦公室門口和大門邊、長椅在中庭南邊
    const MB = [LAND.x1 - 1.35, PATH_Z - 1.05];
    add(mk(new T.CylinderGeometry(0.04, 0.04, 0.8, 8), toon(0x6a4530), MB[0], 0.4, MB[1])); obs(MB[0] - 0.1, MB[1] - 0.15, MB[0] + 0.1, MB[1] + 0.15);
    rbox(0.42, 0.3, 0.26, 0.12, 0xd9534f, MB[0], 0.9, MB[1], 0.04);
    add(mk(new T.BoxGeometry(0.03, 0.18, 0.1), toon(0xf5c83a), MB[0] + 0.23, 1.05, MB[1]));
    const streetLamp = (x, z) => {
      add(mk(new T.CylinderGeometry(0.05, 0.07, 2.2, 10), toon(0x3a3f48), x, 1.1, z)); obs(x - 0.1, z - 0.1, x + 0.1, z + 0.1);
      add(mk(rboxGeo(0.34, 0.14, 0.34, 0.06), toon(0x3a3f48), x, 2.25, z, 0.04));
      const lb = new T.MeshBasicMaterial({ color: 0x5a4a3a }); bulbMats.push(lb); add(new T.Mesh(sph(0.1, 12, 10), lb)).position.set(x, 2.13, z);
    };
    const LAMPS = [[16.5, PATH_Z + 1.2], [LAND.x1 - 1.6, PATH_Z + 1.25]];
    LAMPS.forEach(([x, z]) => streetLamp(x, z));
    const BENCH = [(SPINE_X + LAND.x1) / 2 + 0.6, Math.min(LAND.z1 - 0.9, PATH_Z + 2.3)];
    rbox(1.2, 0.08, 0.4, 0.05, 0x8b5e3f, BENCH[0], 0.3, BENCH[1], 0.04); rbox(1.2, 0.3, 0.06, 0.03, 0x8b5e3f, BENCH[0], 0.47, BENCH[1] + 0.2, 0.04);
    [-0.5, 0.5].forEach((dx) => add(mk(new T.BoxGeometry(0.06, 0.26, 0.36), toon(0x3a3f48), BENCH[0] + dx, 0.13, BENCH[1]))); obs(BENCH[0] - 0.7, BENCH[1] - 0.25, BENCH[0] + 0.7, BENCH[1] + 0.3);

    // ---------- reserved plots (Phase 4) + the warehouse placeholder ----------
    // world.plots 只有「有蓋」的設施：{warehouse: {x0,z0,x1,z1,cx,cz,w,d}}；第四階段在 plan.facilities 加名字（server、mailbox…）才會分到中庭的一格
    const plotMat = new T.MeshToonMaterial({ color: 0xffffff, gradientMap: grad, transparent: true, opacity: 0.16, depthWrite: false });
    Object.values(L.plots).forEach((p) => { const m = new T.Mesh(flatRR(p.w - 0.2, p.d - 0.2, 0.35), plotMat); m.position.set(p.cx, 0.008, p.cz); scene.add(m); });
    const WH = L.plots.warehouse, whBoxes = new T.Group(); scene.add(whBoxes);
    {
      const wood = toon(0x9b6d49), dark = toon(0x6a4530);
      add(mk(rboxGeo(WH.w - 0.3, 0.1, WH.d - 0.3, 0.08), toon(0xb9a88e), WH.cx, 0.05, WH.cz, 0.02));
      // 牆只蓋北、西兩面（背對預設鏡頭），東、南兩面開著，看得到裡面的箱子
      add(mk(new T.BoxGeometry(WH.w - 0.3, 1.3, 0.1), wood, WH.cx, 0.65, WH.z0 + 0.2, 0.02));
      add(mk(new T.BoxGeometry(0.1, 1.3, WH.d - 0.3), wood, WH.x0 + 0.2, 0.65, WH.cz, 0.02));
      [[WH.x1 - 0.2, WH.z0 + 0.2], [WH.x1 - 0.2, WH.z0 + WH.d * 0.52], [WH.x0 + 0.2, WH.z0 + WH.d * 0.52]].forEach(([x, z]) => add(mk(new T.BoxGeometry(0.12, 1.75, 0.12), dark, x, 0.875, z, 0.03)));
      const roof = add(mk(rboxGeo(WH.w + 0.1, 0.1, WH.d * 0.55, 0.06), toon(0x7a8a96), WH.cx, 1.8, WH.z0 + WH.d * 0.27, 0.02)); roof.rotation.x = 0.18;   // 半邊斜屋頂，前半露天看得到箱子
      obs(WH.x0 + 0.1, WH.z0 + 0.1, WH.x1 - 0.1, WH.z1 - 0.1);                                                          // 整個棚子（含箱子堆）不讓人走進去
    }
    // 一個倉庫專案一個箱子（最多畫 60 個，標籤上寫總數）；膠帶是部門色
    world.setWarehouse = (projects) => {
      whBoxes.children.slice().forEach((c) => whBoxes.remove(c));
      const n = Math.min(projects.length, 60), S2 = 0.42, cols = 5, rows = 3;
      for (let i = 0; i < n; i++) {
        const layer = Math.floor(i / (cols * rows)), k = i % (cols * rows), c = k % cols, r = Math.floor(k / cols);
        const p = projects[i], frozen = ORG.isFrozen(p);
        const x = WH.x0 + 0.55 + c * (S2 + 0.08) + S2 / 2, z = WH.z0 + 1.55 + r * (S2 + 0.1) + S2 / 2, y = 0.1 + layer * S2 + S2 / 2;
        const b = mk(rboxGeo(S2, S2, S2, 0.04), toon(frozen ? 0xcfe3ee : 0xc9a06a), x, y, z, 0.03); b.rotation.y = ((i * 37) % 10 - 5) * 0.02; whBoxes.add(b);
        b.add(mk(new T.BoxGeometry(S2 + 0.01, 0.06, S2 * 0.3), toon(deptColor(p.dept)), 0, S2 / 2 - 0.02, 0));
      }
      world.enableShadows(whBoxes);
      const lab = world.labels.find((l) => l.id === 'warehouse'); if (lab) lab.name = tr('world.warehouseN', { n: projects.length });
    };

    // 樹、花、地方道具要避開的東西（建築、預留地、步道、長椅路燈信箱）
    const keepOut = [];
    L.buildings.forEach((b) => keepOut.push([b.x0 - 1.0, b.z0 - 1.0, b.x1 + 1.0, b.z1 + 1.0]));
    Object.values(L.plots).forEach((p) => keepOut.push([p.x0 - 0.5, p.z0 - 0.5, p.x1 + 0.5, p.z1 + 0.5]));
    paths.forEach(([x0, z0, x1, z1]) => keepOut.push([x0 - 0.9, z0 - 0.9, x1 + 0.9, z1 + 0.9]));
    [MB, BENCH, ...LAMPS].forEach(([x, z]) => keepOut.push([x - 1.0, z - 1.0, x + 1.0, z + 1.0]));
    keepOut.push([LAND.x1 - 1.5, PATH_Z - 1.6, LAND.x1 + 1, PATH_Z + 1.6]);                  // 大門
    const clear = (x, z, m = 0) => x > LAND.x0 + 0.9 && x < LAND.x1 - 0.9 && z > LAND.z0 + 0.9 && z < LAND.z1 - 0.9 && !keepOut.some(([a, b, c, d]) => x > a - m && x < c + m && z > b - m && z < d + m);
    const baseObstacles = world.obstacles.length;        // 地方的樹和道具另外加，換地方時整批換掉

    // clouds drifting around the plinth (how many and what colour depends on the weather)
    const cloudMat = new T.MeshToonMaterial({ color: 0xffffff, gradientMap: grad });
    const clouds = [];
    const cloud = (r, y, a, sc) => { const g = new T.Group(); [[0, 0, 0, 1], [0.9, 0.1, 0.2, 0.75], [-0.85, -0.05, 0.1, 0.7], [0.3, 0.45, -0.1, 0.6]].forEach(([x, yy, z, k]) => g.add(mk(sph(0.9 * k, 14, 10), cloudMat, x, yy, z, 0.03))); g.scale.setScalar(sc); scene.add(g); clouds.push({ g, r, y, a, s: 0.012 + Math.random() * 0.01 }); };
    [[24, 3.2, 0.3, 1.4], [26, 4.4, 1.4, 1.2], [23, 2.8, 2.3, 1.3], [27, 5.0, 3.4, 1.5], [24.5, 3.6, 4.4, 1.1], [25.5, 4.2, 5.4, 1.4], [32, 12, 0.9, 1.8], [34, 14, 3.1, 2.0], [31, 11, 5.0, 1.7],
      [21, 6.5, 3.9, 1.6], [22, 7.2, 4.9, 1.8], [28, 6.0, 4.1, 2.0], [20, 5.8, 3.5, 1.5], [26, 8.0, 3.7, 2.2]].forEach(([r, y, a, sc]) => cloud(r * LK, y, a, sc));
    // sun, moon and stars sit behind everything (they are sky, not objects in the scene)
    const sunDisk = new T.Mesh(sph(2.2, 20, 14), basic(0xffe08a, { depthTest: false, depthWrite: false, fog: false })); sunDisk.renderOrder = -10; scene.add(sunDisk);
    const moon = new T.Mesh(sph(1.5, 20, 14), basic(0xf2f0ff, { depthTest: false, depthWrite: false, fog: false })); moon.renderOrder = -10; scene.add(moon);
    const starGeo = new T.BufferGeometry(), sp = [];
    for (let i = 0; i < 400; i++) { const u = Math.random() * Math.PI * 2, v = Math.random() * 0.45 + 0.08; sp.push(IC[0] + Math.cos(u) * Math.cos(v * Math.PI) * 700, Math.sin(v * Math.PI) * 700, IC[1] + Math.sin(u) * Math.cos(v * Math.PI) * 700); }
    starGeo.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
    const stars = new T.Points(starGeo, new T.PointsMaterial({ color: 0xfff8e0, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })); stars.renderOrder = -11; scene.add(stars);
    const birds = [0, 1, 2].map((i) => {
      const g = new T.Group(); const wm = toon(0x3a3f48);
      const l = mk(new T.BoxGeometry(0.4, 0.03, 0.12), wm, -0.2, 0, 0), r = mk(new T.BoxGeometry(0.4, 0.03, 0.12), wm, 0.2, 0, 0);
      const lw = new T.Group(), rw = new T.Group(); lw.add(l); rw.add(r); g.add(lw, rw); scene.add(g);
      return { g, lw, rw, r: (16 + i * 2.4) * LK, y: 6.5 + i * 0.8, a: i * 2.1, sp: 0.16 + i * 0.03 };
    });

    // ---------- weather: how each kind changes the light, the clouds and the air ----------
    // sun: 陽光強度倍率；gray: 天空與背景褪色多少；stars: 星星還看得到多少；clouds: 雲朵數；dim: 白天也開一點燈
    const WX = {
      clear:  { sun: 1,    gray: 0,    stars: 1,   clouds: 4,  cloud: '#ffffff', dim: 0 },
      cloudy: { sun: 0.6,  gray: 0.35, stars: 0.2, clouds: 12, cloud: '#eceef3', dim: 0.1 },
      rain:   { sun: 0.38, gray: 0.55, stars: 0,   clouds: 14, cloud: '#a3a9b4', dim: 0.35, fx: 'rain' },
      snow:   { sun: 0.55, gray: 0.4,  stars: 0,   clouds: 12, cloud: '#e9edf3', dim: 0.2, fx: 'snow' },
      fog:    { sun: 0.5,  gray: 0.5,  stars: 0,   clouds: 3,  cloud: '#f2f3f5', dim: 0.2, fog: 1 },
      aurora: { sun: 1,    gray: 0,    stars: 1,   clouds: 2,  cloud: '#ffffff', dim: 0, aurora: true },
      sand:   { sun: 0.7,  gray: 0.3,  stars: 0.3, clouds: 1,  cloud: '#f0dcc0', dim: 0.1, fx: 'sand', fog: 0.7, tint: '#d9a466' },
      petals: { sun: 1,    gray: 0,    stars: 1,   clouds: 5,  cloud: '#ffffff', dim: 0, fx: 'petals' },
    };
    let place = null, wx = WX.clear, placeGroup = null, fx = null, placeTicks = [], glows = [];
    scene.fog = new T.Fog(0xbfd2e3, 60, 200);
    // 霧只罩住遠方：以鏡頭到辦公室的距離為準，辦公室本身永遠看得清楚
    let viewDist = 30; const camPos = new T.Vector3(30, 24, 30);
    world.setView = (dist, cp) => {
      viewDist = dist; if (cp) camPos.copy(cp);
      const k = wx.fog || 0;
      // 最遠不超過 520：地面圓盤半徑 1000、鏡頭 far 1500，所以地面的邊永遠在霧後面
      scene.fog.far = Math.min(520, dist + (k ? 48 + (1 - k) * 40 : 230));
      scene.fog.near = Math.min(scene.fog.far - 40, dist + (k ? 6 + (1 - k) * 18 : 45));
    };

    // falling things (rain, snow, sand, petals): one reusable particle system around the plinth; never inside the office
    const dotTex = tex2(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
    const FXB = { x0: LAND.x0 - 3, x1: LAND.x1 + 2, y0: -1.3, y1: 12, z0: LAND.z0 - 3, z1: LAND.z1 + 2 };      // 不超過鏡頭：太靠近鏡頭的雨會變成整個畫面的大斜線
    const inOffice = (x, z) => inBuilding(x, z, 0.3);
    const onPlinth = (x, z) => x > LAND.x0 && x < LAND.x1 && z > LAND.z0 && z < LAND.z1;
    function makeFx(kind) {
      const N = Math.round({ rain: 1400, snow: 1100, sand: 900, petals: 420 }[kind] * Math.min(2, Math.max(1, (LW * LD) / (28 * 22))));
      const line = kind === 'rain';
      const pos = new Float32Array(N * (line ? 6 : 3)), vel = new Float32Array(N * 3), ph = new Float32Array(N);
      const spawn = (i, anyY) => {
        let x, z; do { x = FXB.x0 + Math.random() * (FXB.x1 - FXB.x0); z = FXB.z0 + Math.random() * (FXB.z1 - FXB.z0); } while (inOffice(x, z) && Math.random() < 0.85);
        const y = anyY ? FXB.y0 + Math.random() * (FXB.y1 - FXB.y0) : FXB.y1 - Math.random() * 2;
        const o = i * (line ? 6 : 3); pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
        if (line) { pos[o + 3] = x; pos[o + 4] = y + 0.5; pos[o + 5] = z; }          // 雨滴的尾巴跟著回到新位置，不然會拉出一條橫跨畫面的線
        const v = kind === 'rain' ? [1.6, -15 - Math.random() * 4, 0.4] : kind === 'snow' ? [0.3, -1.1 - Math.random() * 0.7, 0.1] : kind === 'sand' ? [7 + Math.random() * 4, -0.6 + Math.random() * 1.0, 2.2] : [0.8, -0.9 - Math.random() * 0.5, 0.35];
        vel.set(v, i * 3); ph[i] = Math.random() * 10;
      };
      for (let i = 0; i < N; i++) spawn(i, true);
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      let obj;
      if (line) obj = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xd6e4f5, transparent: true, opacity: 0.42, depthWrite: false }));
      else obj = new T.Points(geo, new T.PointsMaterial({ map: dotTex, transparent: true, depthWrite: false, size: kind === 'snow' ? 0.28 : kind === 'sand' ? 0.13 : 0.3, color: kind === 'snow' ? 0xffffff : kind === 'sand' ? 0xe0b27a : 0xf7b7cc, opacity: kind === 'sand' ? 0.75 : 0.95 }));
      obj.frustumCulled = false; obj.renderOrder = 5; scene.add(obj);
      const tick = (t, dt) => {
        for (let i = 0; i < N; i++) {
          const o = i * (line ? 6 : 3), v = i * 3;
          let x = pos[o] + vel[v] * dt, y = pos[o + 1] + vel[v + 1] * dt, z = pos[o + 2] + vel[v + 2] * dt;
          if (kind !== 'rain') { x += Math.sin(t * 1.3 + ph[i]) * 0.5 * dt; z += Math.cos(t * 1.1 + ph[i]) * 0.4 * dt; }
          const floorY = onPlinth(x, z) ? 0 : GROUND_Y;
          if (y < floorY || x > FXB.x1 || z > FXB.z1 || (y < 1.6 && inOffice(x, z))) { spawn(i, kind === 'sand'); if (kind === 'sand') pos[o] = FXB.x0; continue; }
          pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
          if (line) { pos[o + 3] = x - vel[v] * 0.035; pos[o + 4] = y - vel[v + 1] * 0.035; pos[o + 5] = z - vel[v + 2] * 0.035; }
        }
        geo.attributes.position.needsUpdate = true;
      };
      return { obj, tick, dispose() { scene.remove(obj); geo.dispose(); obj.material.dispose(); } };
    }

    // ---------- today's place: plinth colours, trees, props on the plinth, landmarks off it ----------
    const cachedGeo = new Set();
    const olFor = (size) => Math.max(0.006, Math.min(0.05, 0.05 / Math.max(0.2, size)));
    // 地方的座標原本是照 28×22 的底座（x -4~24、z -5~17）寫的；底座變大時用分段線性「撐開」：
    // 原底座範圍內等比例放大到新的底座，範圍外的（遠方地標）整體往外推，不會跟分館、預留地撞在一起
    const DEF_LAND = { x0: -4, x1: 24, z0: -5, z1: 17 };
    const stretch1 = (v, a0, a1, b0, b1) => (v < a0 ? b0 - (a0 - v) : v > a1 ? b1 + (v - a1) : b0 + ((v - a0) / (a1 - a0)) * (b1 - b0));
    const stretch = (x, z) => [stretch1(x, DEF_LAND.x0, DEF_LAND.x1, LAND.x0, LAND.x1), stretch1(z, DEF_LAND.z0, DEF_LAND.z1, LAND.z0, LAND.z1)];
    function makeKit(g, rnd) {
      const k = {
        T, g, rnd, Y: GROUND_Y, face: Math.PI / 4, toon, basic, grad,
        // (r, b) = 預設鏡頭看過去的「右」與「後」：r>0 在畫面右邊，b>0 在辦公室後面（再撐開到現在的底座大小）
        at: (r, b) => stretch(8 + (r - b) * Math.SQRT1_2, 6 - (r + b) * Math.SQRT1_2),
        land: LAND,
        nearLand: (x, z, m = 0) => x > LAND.x0 - m && x < LAND.x1 + m && z > LAND.z0 - m && z < LAND.z1 + m,   // 在底座上（或離邊 m 以內）
        inBuilding: (x, z, m = 0) => inBuilding(x, z, m),
        clear: (x, z, m = 0) => clear(x, z, m),                                                                  // 底座上的空地（避開建築、預留地、步道）
        rndOnLand: (m = 0.4) => [LAND.x0 + m + k.rnd() * (LW - 2 * m), LAND.z0 + m + k.rnd() * (LD - 2 * m)],
        node(x, z, y = GROUND_Y, rot = Math.PI / 4, s = 1, p = g) { const n = new T.Group(); n.position.set(x, y, z); n.rotation.y = rot; n.scale.setScalar(s); p.add(n); return n; },
        mesh(p, geo, c, x, y, z, size, ol = true) { const m = mk(geo, c instanceof T.Material ? c : toon(c), x, y, z, ol ? olFor(size) : 0); p.add(m); return m; },
        box(p, w, h, d, c, x = 0, y = 0, z = 0) { return k.mesh(p, new T.BoxGeometry(w, h, d), c, x, y + h / 2, z, Math.max(w, h, d)); },
        rbox(p, w, h, d, r, c, x = 0, y = 0, z = 0) { const geo = rboxGeo(w, h, d, r); cachedGeo.add(geo); return k.mesh(p, geo, c, x, y + h / 2, z, Math.max(w, h, d)); },
        cyl(p, rt, rb, h, c, x = 0, y = 0, z = 0, seg = 14) { return k.mesh(p, new T.CylinderGeometry(rt, rb, h, seg), c, x, y + h / 2, z, Math.max(rt, rb) * 2 + h * 0.3); },
        cone(p, r, h, c, x = 0, y = 0, z = 0, seg = 14) { return k.mesh(p, new T.ConeGeometry(r, h, seg), c, x, y + h / 2, z, Math.max(r * 2, h) * 0.8); },
        ball(p, r, c, x = 0, y = 0, z = 0, seg = 14) { return k.mesh(p, sph(r, seg, Math.max(8, seg * 0.7 | 0)), c, x, y, z, r * 2); },
        // 晚上會亮的東西：白天是 day 色，城市入夜變成 night 色
        glow(day, night) { const m = new T.MeshBasicMaterial({ color: day }); glows.push({ m, day: new T.Color(day), night: new T.Color(night) }); return m; },
        // 白天是一般有明暗的材質，晚上自己發光（打燈的鐵塔、教堂）
        lit(color, night) { const m = new T.MeshToonMaterial({ color, gradientMap: grad, emissive: 0x000000 }); glows.push({ m, emissive: true, day: new T.Color(0x000000), night: new T.Color(night) }); return m; },
        bulb(p, r, x, y, z, night = 0xffd27a, day = 0x6b6258) { const m = new T.Mesh(sph(r, 10, 8), k.glow(day, night)); m.position.set(x, y, z); p.add(m); return m; },
        windows(p, w, h, x, y, z, rot = 0, cols = 4, rows = 8) {
          const tx = tex2(64, 128, (cg) => { cg.clearRect(0, 0, 64, 128); const cw = 64 / cols, rh = 128 / rows; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const lit = rnd() < 0.62; cg.fillStyle = lit ? '#fff' : 'rgba(255,255,255,.28)'; cg.fillRect(i * cw + cw * 0.22, j * rh + rh * 0.22, cw * 0.56, rh * 0.5); } });
          const m = new T.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, color: 0x4a5160 }); glows.push({ m, day: new T.Color(0x3d4450), night: new T.Color(0xffd98a) });
          const pl = new T.Mesh(new T.PlaneGeometry(w, h), m); pl.position.set(x, y, z); pl.rotation.y = rot; p.add(pl); return pl;
        },
        mountain(x, z, r, h, c, cap = 0xf4f6fa, seg = 9) {
          const n = k.node(x, z, GROUND_Y, rnd() * 3);
          k.cone(n, r, h, c, 0, 0, 0, seg);
          if (cap) { const ch = h * 0.32; const cm = k.cone(n, r * 0.34, ch, cap, 0, h - ch + 0.02, 0, seg); cm.scale.set(1.04, 1, 1.04); }
          return n;
        },
        obs,
        // 城市地面用：底座某一邊往外 out 格（side：n 後方＝畫面右上、w 左方＝畫面左上、s 前方＝畫面左下、e 右方＝畫面右下；along 0～1 沿著那一邊）
        edge(side, along, out) {
          if (side === 'n') return [LAND.x0 + along * LW, LAND.z0 - out];
          if (side === 's') return [LAND.x0 + along * LW, LAND.z1 + out];
          if (side === 'w') return [LAND.x0 - out, LAND.z0 + along * LD];
          return [LAND.x1 + out, LAND.z0 + along * LD];
        },
        // 主地標用：從「鏡頭框住的範圍」中心，往預設鏡頭看過去的右邊 r 格、後面 b 格（範圍變大就等比例放大）；太靠近底座就往後推
        //   view(10.7, 10.2)＝大螢幕和「今天」面板中間那道縫的底部；海上的地標用 view(12, 13.5)
        view(r, b) {
          const F = L.focusBox, s = Math.max(1, (F.x1 - F.x0 + F.z1 - F.z0) / 33.8);
          let x = (F.x0 + F.x1) / 2 + (r - b) * Math.SQRT1_2 * s, z = (F.z0 + F.z1) / 2 - (r + b) * Math.SQRT1_2 * s;
          const dl = () => Math.hypot(Math.max(LAND.x0 - x, 0, x - LAND.x1), Math.max(LAND.z0 - z, 0, z - LAND.z1));
          for (let i = 0; i < 60 && dl() < 6.5; i++) { x -= 0.35; z -= 0.35; }
          return [x, z];
        },
        gate: world.gate,                                                                                          // 大門 [x, z]（底座東邊，外面接城市的街）
        reserved: [],
        reserve(x, z, r) { k.reserved.push([x, z, r]); },                                                          // 地標佔的地：城市地面不在這裡蓋房子
        register(m, day, night) { glows.push({ m, day: new T.Color(day), night: new T.Color(night) }); return m; },  // 晚上變亮的材質
        tree(x, z, kind, s = 1) { plantTree(g, x, z, kind, s); },
        decal(x, z, w, d, c, r = 0.3, rot = 0) { const m = new T.Mesh(flatRR(w, d, r), toon(c)); m.position.set(x, 0.012, z); m.rotation.y = rot; m.receiveShadow = true; g.add(m); return m; },
        tick(fn) { placeTicks.push(fn); },
      };
      return k;
    }
    const TRUNK = 0x7a5238;
    function plantTree(g, x, z, kind, s) {
      const K = makeKit(g, Math.random);
      const n = K.node(x, z, 0, 0, s);
      obs(x - 0.28 * s, z - 0.28 * s, x + 0.28 * s, z + 0.28 * s);
      if (kind === 'palm') {
        let px = 0, py = 0; const lean = 0.18;
        for (let i = 0; i < 5; i++) { const seg = K.cyl(n, 0.09 - i * 0.008, 0.11 - i * 0.008, 0.5, i % 2 ? 0x9a7250 : 0x8a6444, px, py, 0, 8); seg.rotation.z = -lean * (i + 1) * 0.35; px += Math.sin(lean * (i + 1) * 0.35) * 0.5; py += 0.47; }
        const top = K.node(px, 0, py, 0, 1, n);
        for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; const leaf = K.box(top, 1.25, 0.04, 0.26, i % 2 ? 0x4f9a4a : 0x5fb055, 0, -0.02, 0); leaf.geometry.translate(0.62, 0, 0); leaf.position.set(0, 0, 0); leaf.rotation.set(0, a, -0.42); }
        [0, 2.1, 4.2].forEach((a) => K.ball(top, 0.09, 0x6a4a2a, Math.cos(a) * 0.14, -0.1, Math.sin(a) * 0.14, 8));
        return;
      }
      if (kind === 'cactus') {
        K.cyl(n, 0.17, 0.2, 1.5, 0x5f9a58, 0, 0, 0, 12); K.ball(n, 0.17, 0x5f9a58, 0, 1.5, 0, 12);
        [[-1, 0.55, 0.45], [1, 0.8, 0.35]].forEach(([sd, y, hh]) => { K.cyl(n, 0.09, 0.09, 0.32, 0x5f9a58, sd * 0.3, y, 0, 10).rotation.z = sd * Math.PI / 2; K.cyl(n, 0.09, 0.09, hh, 0x5f9a58, sd * 0.45, y, 0, 10); K.ball(n, 0.09, 0x5f9a58, sd * 0.45, y + hh, 0, 10); });
        return;
      }
      K.cyl(n, 0.1, 0.14, 0.9, TRUNK, 0, 0, 0, 8);
      if (kind === 'pine' || kind === 'snowpine') [0, 1, 2].forEach((i) => { K.cone(n, 0.75 - i * 0.18, 0.8, i % 2 ? 0x5a9a58 : 0x4f8a4f, 0, 0.6 + i * 0.45, 0, 9); if (kind === 'snowpine') K.cone(n, (0.75 - i * 0.18) * 0.55, 0.36, 0xf4f7fb, 0, 1.04 + i * 0.45, 0, 9); });
      else if (kind === 'olive') { K.ball(n, 0.55, 0x8ea37a, 0, 1.25, 0, 14); K.ball(n, 0.38, 0xa3b58e, 0.3, 1.5, 0.15, 12); }
      else {
        const [c1, c2] = kind === 'sakura' ? [0xf3a9c4, 0xf9cfdd] : kind === 'autumn' ? [0xd9793b, 0xe8a24a] : [0x6a9c58, 0x8cc06f];
        K.ball(n, 0.7, c1, 0, 1.45, 0, 16); K.ball(n, 0.5, c2, 0.35, 1.75, 0.2, 14);
      }
    }
    // 地方的道具：院子是中庭裡設施後面的下一格（3.4×3.4）、前面在主辦公室那一排最前面那棟的前面（邊距裡）；先登記成禁區，樹才不會種上去
    world.propSpots = { yard: L.yard, front: [10.6, L.frontZ] };
    { const [yx, yz] = L.yard, [fx, fz] = world.propSpots.front; keepOut.push([yx - 1.9, yz - 1.9, yx + 1.9, yz + 1.9], [fx - 1.9, fz - 1.1, fx + 1.9, fz + 1.1]); }
    // 種樹：只沿著後面（北）和左邊（西）的邊距種一排（不擋到鏡頭那一側的辦公室），每 4.4 格一棵，避開 keepOut；中庭的空角落再補
    // 樹離牆 ≥ 1 格才種得下；邊距小的時候就幾乎沒有樹——那些綠意交給底座外面的城市
    const TREE_SPOTS = [];
    {
      const inset = MARGIN * 0.5, x0 = LAND.x0 + inset, z0 = LAND.z0 + inset, ring = [];
      for (let x = x0; x <= LAND.x1 - inset; x += 4.4) ring.push([x, z0]);
      for (let z = z0 + 4.4; z <= LAND.z1 - inset; z += 4.4) ring.push([x0, z]);
      ring.forEach(([x, z], i) => { const s = 0.72 + ((i * 17) % 3) * 0.08; if (clear(x, z, 0.15)) TREE_SPOTS.push([x, z, s]); });
      // 分館多的時候，底座是長方形、角落會空出一大塊：種成一小片樹林（離牆、步道都要 ≥ 2 格才種）
      for (let x = LAND.x0 + 2.2; x < LAND.x1 - 2; x += 3.3) for (let z = LAND.z0 + 2.2; z < LAND.z1 - 2; z += 3.3) {
        const jx = ((Math.round(x * 7 + z * 3) % 5) - 2) * 0.2, jz = ((Math.round(x * 3 + z * 11) % 5) - 2) * 0.2;
        if (clear(x + jx, z + jz, 1.2) && !TREE_SPOTS.some((t) => Math.hypot(t[0] - x, t[1] - z) < 2.6)) TREE_SPOTS.push([x + jx, z + jz, 0.8 + ((Math.round(x + z) % 3) * 0.1)]);
      }
      [[LAND.x1 - 1.2, LAND.z1 - 1.2, 0.9], [LAND.x1 - 1.2, LAND.z0 + 1.2, 0.9], [LAND.x0 + 1.1, LAND.z1 - 1.1, 0.85]].forEach(([x, z, s]) => { if (clear(x, z, 0.1) && !TREE_SPOTS.some((t) => Math.hypot(t[0] - x, t[1] - z) < 2.5)) TREE_SPOTS.push([x, z, s]); });
    }
    const FLOWER_SPOTS = [[LAND.x1 - 2.4, LAND.z0 + 1.0], [LAND.x0 + 1.0, LAND.z0 + 1.0], [3.2, LAND.z1 - 1.25], [LAND.x1 - 2.4, LAND.z1 - 1.25]].filter(([x, z]) => x > LAND.x0 + 0.3 && x + 1.2 < LAND.x1 - 0.3 && z > LAND.z0 + 0.2 && z + 0.3 < LAND.z1 - 0.2 && clear(x, z, -0.8) && clear(x + 1.2, z + 0.3, -0.8));

    function disposeGroup(grp) {
      grp.traverse((o) => { if (o.geometry && !cachedGeo.has(o.geometry) && (o.material !== OL || o.parent && o.parent.name === 'surround')) o.geometry.dispose(); if (o.material && (o.material.isMeshBasicMaterial || o.material.userData.own) && o.material !== OL) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      scene.remove(grp);
    }
    world.setPlace = (pl, weatherId) => {
      if (placeGroup) disposeGroup(placeGroup);
      if (fx) { fx.dispose(); fx = null; }
      placeTicks = []; glows = [];
      world.obstacles.length = baseObstacles;
      place = pl; wx = WX[weatherId] || WX.clear;
      placeGroup = new T.Group(); scene.add(placeGroup);
      const G = pl.ground || {};
      plinthMat.color.set(G.top != null ? G.top : 0x7fb069);
      if (weatherId === 'snow') plinthMat.color.lerp(new T.Color(0xf2f5f8), 0.6);       // 下雪：地上積一層白
      if (weatherId === 'rain') plinthMat.color.multiplyScalar(0.88);                    // 下雨：地面濕濕暗暗的
      kerbMat.color.set(G.kerb != null ? G.kerb : 0xb9b3a6);
      landMat.color.set(G.land != null ? G.land : 0x86ad6a);
      if (!pl.sea) landMat.color.multiplyScalar(0.92);
      if (weatherId === 'snow' && !pl.sea) landMat.color.lerp(new T.Color(0xe8edf2), 0.6);
      if (weatherId === 'rain') landMat.color.multiplyScalar(0.85);
      // 海岸城市：這片圓盤是海（比陸地低 sea.drop、有慢慢流動的波紋）；其他城市是地面，陸地上的東西由 surround.js 蓋
      const wantMap = pl.sea ? seaTex : null;
      if (landMat.map !== wantMap) { landMat.map = wantMap; landMat.needsUpdate = true; }
      ground.position.y = GROUND_Y - (pl.sea ? pl.sea.drop || 0.6 : 0);
      let seed = 0; for (const ch of pl.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
      const rnd = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) >>> 0) % 10000) / 10000;
      const K = makeKit(placeGroup, rnd);
      const kinds = [].concat(pl.trees || 'round');
      if (kinds[0] !== 'none') TREE_SPOTS.forEach(([x, z, s], i) => { if (pl.skipTrees && pl.skipTrees.includes(i)) return; K.tree(x, z, kinds[i % kinds.length], s); });
      if (pl.flowers) FLOWER_SPOTS.forEach(([x, z]) => { for (let i = 0; i < 10; i++) K.ball(placeGroup, 0.07, pl.flowers[i % pl.flowers.length], x + (i % 5) * 0.28, 0.06, z + Math.floor(i / 5) * 0.25, 8); });
      if (pl.build) pl.build(K, world.propSpots);
      world.enableShadows(placeGroup);
      placeGroup.children.forEach((c) => { if (!onPlinth(c.position.x, c.position.z)) c.traverse((o) => (o.castShadow = false)); });   // 遠方地標不投影到底座上
      // 城市地面：合併好的幾個 mesh（在影子設定之後才加，自己決定收不收影子、永遠不投影）
      const t0 = performance.now();
      world.surround = window.SURROUND ? window.SURROUND.build(K, pl, weatherId) : null;
      if (world.surround) world.surround.ms = Math.round(performance.now() - t0);
      if (wx.fx) fx = makeFx(wx.fx);
      clouds.forEach((c, i) => (c.on = c.g.visible = i < wx.clouds));
      cloudMat.userData.base = wx.cloud;
      buildNav(world);
      lastSkyH = -1;
    };
    world.place = () => place;

    // ---------- the big floating screen above the office ----------
    const bigCv = document.createElement('canvas'); bigCv.width = 1024; bigCv.height = 420;
    const bigTex = new T.CanvasTexture(bigCv);
    const big = new T.Group(); big.position.set(IC[0], 5.4, IC[1]); scene.add(big);
    big.add(mk(rboxGeo(8.5, 3.7, 0.28, 0.3), toon(0x2b2d3a), 0, 0, 0, 0.012));
    const bigScreen = new T.Mesh(new T.PlaneGeometry(8.1, 3.32), new T.MeshBasicMaterial({ map: bigTex, depthTest: false, fog: false })); bigScreen.position.z = 0.15; bigScreen.renderOrder = 10; big.add(bigScreen); // text is never hidden behind trees
    const backArt = new T.Mesh(new T.PlaneGeometry(8.1, 3.32), toon(0x3a3d4d)); backArt.position.z = -0.15; backArt.rotation.y = Math.PI; big.add(backArt);
    const rotors = [];
    [[-3.6, -0.0], [3.6, 0.0]].forEach(([x]) => {
      big.add(mk(new T.CylinderGeometry(0.03, 0.03, 0.5, 8), toon(0x3a3f48), x, 2.1, 0));
      const hub = new T.Group(); hub.position.set(x, 2.38, 0); big.add(hub);
      hub.add(mk(new T.CylinderGeometry(0.08, 0.08, 0.06, 12), toon(0xe8687f), 0, 0, 0, 0.05));
      [0, Math.PI / 2].forEach((r) => { const b = mk(new T.BoxGeometry(1.3, 0.02, 0.12), toon(0xeaeef3), 0, 0.03, 0, 0.04); b.rotation.y = r; hub.add(b); });
      rotors.push(hub);
    });
    world.bigScreen = { group: big, canvas: bigCv, ctx: bigCv.getContext('2d'), tex: bigTex };
    world.ticks.push((t) => rotors.forEach((r, i) => (r.rotation.y = t * (18 + i * 2))));

    // sky animation (clouds, birds, falling weather, the place's own little animations) runs every frame
    world.ticks.push((t, hour, dt) => {
      dt = dt || 0.016;
      clouds.forEach((c) => {
        if (!c.on) { c.g.visible = false; return; }
        c.a += c.s * dt; c.g.position.set(IC[0] + Math.cos(c.a) * c.r, c.y + Math.sin(t * 0.3 + c.a) * 0.15, IC[1] + Math.sin(c.a) * c.r * 0.78);
        c.g.visible = c.g.position.distanceTo(camPos) > viewDist * 0.8;          // 飄到鏡頭前面的雲先藏起來，不擋住辦公室
      });
      birds.forEach((b) => { if (!b.g.visible) return; b.a += b.sp * dt; const x = IC[0] + Math.cos(b.a) * b.r, z = IC[1] + Math.sin(b.a) * b.r * 0.7; b.g.position.set(x, b.y + Math.sin(t * 1.3 + b.a) * 0.3, z); b.g.rotation.y = -b.a; const f = Math.sin(t * 9 + b.r) * 0.6; b.lw.rotation.z = f; b.rw.rotation.z = -f; });
      if (fx) fx.tick(t, dt);
      placeTicks.forEach((f) => f(t, dt, lastS));
    });
    world.sky = { sunDisk, moon, stars, birds, cloudMat };
    // 鏡頭與大螢幕要框住的範圍：所有建築＋預留地
    const FB = L.focusBox;
    world.center = [(FB.x0 + FB.x1) / 2, (FB.z0 + FB.z1) / 2];
    world.focus = { cx: world.center[0], cz: world.center[1], hw: (FB.x1 - FB.x0) / 2, hd: (FB.z1 - FB.z0) / 2 };

    // 區域標籤：固定房間＋每個部門第一個島（幕僚長是固定座位那塊）＋倉庫
    world.labels.push(
      { id: 'nick', name: 'Nick', at: [2.0, 1.6, 3.2] },
      { id: 'board', name: tr('zone.board'), at: [13.75, 1.4, 1.0] },
      { id: 'pantry', name: tr('zone.pantry'), at: [1.2, 1.2, 11.3] },
      { id: 'lounge', name: tr('zone.lounge'), at: [1.45, 1.3, 8.4] },
      { id: 'warehouse', name: tr('zone.warehouse'), at: [WH.cx, 2.2, WH.cz] },
    );
    plan.depts.forEach((d) => {
      const first = L.deskPlan[d][0]; if (!first) return;
      const at = first.fixed ? [first.x, 1.5, first.z - 1.0] : [first.island.x + first.island.w / 2, 1.5, first.island.z + 0.35];
      world.labels.push({ id: d, name: ORG.label(d, window.OFFICE_STATE), at });
    });
    L.buildings.slice(1).forEach((b, k) => world.labels.push({ id: 'annex-' + (k + 1), name: tr('zone.annex', { n: k + 1 }), at: [b.x1 - 1.4, 1.6, b.z0 + 0.4] }));

    // everything solid casts and receives the sun's shadow (outline hulls and decals excluded)
    world.enableShadows = (root) => root.traverse((o) => {
      if (!o.isMesh || o.userData.noShadow || o.material === OL || o.material.transparent || o.material.isMeshBasicMaterial || o.material.userData.outline) return;   // noShadow：腮紅這種小東西
      o.castShadow = true; o.receiveShadow = true;
    });
    // 牆：每一面牆（連同上面的窗戶、畫、層架、白板）照材質合併成幾個 mesh；鏡頭轉動時整面牆一起藏起來，所以一面牆一組
    world.walls.forEach((w) => {
      const wb = makeBatch(), keepDyn = [];
      w.m.children.slice().forEach((c) => {
        let dyn = false; c.traverse((o) => { if (o.userData.dynamic) dyn = true; });
        if (dyn) { c.children.slice().forEach((cc) => { if (!cc.userData.dynamic) { c.updateMatrixWorld(true); wb.addTree(cc); c.remove(cc); } }); keepDyn.push(c); return; }
        wb.addTree(c); w.m.remove(c);
      });
      wb.flush(w.m);
    });
    world.enableShadows(scene);
    floors.forEach((f) => (f.castShadow = false));
    ground.castShadow = false;
    big.traverse((o) => (o.castShadow = false));

    // ---------- time of day (the city's own hour) + today's weather and place tint ----------
    let lastSkyH = -1, lastS = null;
    const hsl = {};
    const fade = (hex, gray, toward, k) => {           // 陰天：顏色褪色、稍微變暗；地方色調：往 toward 靠一點
      const c = new T.Color(hex);
      if (gray) { c.getHSL(hsl); c.setHSL(hsl.h, hsl.s * (1 - gray * 0.75), hsl.l * (1 - gray * 0.22)); }
      if (toward && k) c.lerp(new T.Color(toward), k);
      return '#' + c.getHexString();
    };
    world.setTime = (hour) => {
      const s = sample(hour);
      const g = wx.gray, tint = wx.tint || (place && place.sky && place.sky.tint), tk = wx.tint ? 0.35 : (place && place.sky ? place.sky.k : 0);
      s.bg = [fade(s.bg[0], g, tint, tk), fade(s.bg[1], g, tint, tk * 0.6)];
      s.win = [fade(s.win[0], g, tint, tk), fade(s.win[1], g, tint, tk)];
      s.sky = fade(s.sky, g * 0.6); s.sun = fade(s.sun, g * 0.6);
      s.si *= wx.sun; s.hi *= 1 + (1 - wx.sun) * 0.25;
      s.lamp = Math.max(s.lamp, wx.dim); s.star *= wx.stars;
      s.weather = wx; s.place = place;
      hemi.color.set(s.sky); hemi.groundColor.set(s.gnd); hemi.intensity = s.hi;
      sun.color.set(s.sun); sun.intensity = s.si;
      const day = s.h >= 6 && s.h <= 19.5, a = ((s.h - 6) / 13.5) * Math.PI;
      if (day) sun.position.set(IC[0] + Math.cos(a) * 22 * LK, 3 + Math.sin(a) * 19 * LK, IC[1] + 10 * LK);
      else sun.position.set(IC[0] - 6 * LK, 18 * LK, IC[1] + 9 * LK);
      lampLights.forEach((l) => (l.intensity = s.lamp * 0.9));
      bulbMats.forEach((m) => m.color.set(mixHex('#5a4a3a', '#ffd48a', s.lamp)));
      glows.forEach((gl) => (gl.emissive ? gl.m.emissive : gl.m.color).copy(gl.day).lerp(gl.night, Math.min(1, Math.max(0, (s.lamp - 0.15) / 0.7))));
      screenBase.set(mixHex('#e4eaf2', '#ffffff', s.lamp));
      if (Math.abs(s.h - lastSkyH) > 0.1) { paintSky(s); lastSkyH = s.h; }
      const dir = sun.position.clone().sub(sun.target.position).normalize();
      sunDisk.visible = day && wx.sun > 0.8; sunDisk.position.copy(sun.target.position).addScaledVector(dir, 70);
      moon.visible = s.star > 0.15; moon.position.set(IC[0] - 30, 42, IC[1] - 34);
      stars.material.opacity = s.star;
      cloudMat.color.set(mixHex(wx.cloud, '#7d82ab', Math.min(1, s.lamp * 0.85)));
      birds.forEach((b) => (b.g.visible = s.lamp < 0.6 && !wx.fx));
      scene.fog.color.set(mixHex(s.bg[0], s.bg[1], 0.45));
      lastS = s;
      return s;
    };
    world.tick = (t, hour, dt) => world.ticks.forEach((f) => f(t, hour, dt));

    buildNav(world);
    return world;
  }

  // ---------- navigation grid + A* ----------
  function buildNav(world) {
    const LA = world.land, cs = 0.25, OX = LA.x0, OZ = LA.z0, nx = Math.ceil((LA.x1 - LA.x0) / cs), nz = Math.ceil((LA.z1 - LA.z0) / cs), R = 0.22;
    const blocked = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = OX + (i + 0.5) * cs, z = OZ + (j + 0.5) * cs;
      let b = x < LA.x0 + 0.7 || x > LA.x1 - 0.7 || z < LA.z0 + 0.7 || z > LA.z1 - 0.7;          // 走不出底座
      if (!b) for (const [x0, z0, x1, z1] of world.obstacles) if (x > x0 - R && x < x1 + R && z > z0 - R && z < z1 + R) { b = true; break; }
      blocked[j * nx + i] = b ? 1 : 0;
    }
    const cell = (x, z) => [Math.max(0, Math.min(nx - 1, Math.floor((x - OX) / cs))), Math.max(0, Math.min(nz - 1, Math.floor((z - OZ) / cs)))];
    const free = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && !blocked[j * nx + i];
    const center = (i, j) => [OX + (i + 0.5) * cs, OZ + (j + 0.5) * cs];
    function nearestFree(i, j) {
      if (free(i, j)) return [i, j];
      for (let r = 1; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (free(i + di, j + dj)) return [i + di, j + dj];
      }
      return [i, j];
    }
    function los(a, b) {
      const dx = b[0] - a[0], dz = b[1] - a[1], n = Math.ceil(Math.hypot(dx, dz) / 0.1);
      for (let s = 1; s < n; s++) { const [i, j] = cell(a[0] + (dx * s) / n, a[1] + (dz * s) / n); if (!free(i, j)) return false; }
      return true;
    }
    function findPath(ax, az, bx, bz) {
      const s = nearestFree(...cell(ax, az)), t = nearestFree(...cell(bx, bz));
      const N = nx * nz, g = new Float32Array(N).fill(1e9), came = new Int32Array(N).fill(-1), done = new Uint8Array(N);
      const si = s[1] * nx + s[0], ti = t[1] * nx + t[0];
      const heap = [[0, si]]; g[si] = 0;
      const h = (i) => { const di = Math.abs((i % nx) - t[0]), dj = Math.abs(((i / nx) | 0) - t[1]); return Math.max(di, dj) + 0.414 * Math.min(di, dj); };
      const push = (item) => { heap.push(item); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
      while (heap.length) {
        const [, cur] = pop(); if (done[cur]) continue; done[cur] = 1; if (cur === ti) break;
        const ci = cur % nx, cj = (cur / nx) | 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue; const ni = ci + di, nj = cj + dj;
          if (!free(ni, nj)) continue; if (di && dj && (!free(ci + di, cj) || !free(ci, cj + dj))) continue;
          const n = nj * nx + ni, ng = g[cur] + (di && dj ? 1.414 : 1);
          if (ng < g[n]) { g[n] = ng; came[n] = cur; push([ng + h(n), n]); }
        }
      }
      if (came[ti] === -1 && ti !== si) return [[bx, bz]];
      const cells = []; for (let c = ti; c !== -1; c = came[c]) cells.push(center(c % nx, (c / nx) | 0)); cells.reverse();
      const end = free(...cell(bx, bz)) ? [bx, bz] : cells[cells.length - 1];
      cells[cells.length - 1] = end;
      const out = []; let a = [ax, az], k = 0;
      while (k < cells.length) { let far = k; for (let m = cells.length - 1; m > k; m--) if (los(a, cells[m])) { far = m; break; } out.push(cells[far]); a = cells[far]; k = far + 1; }
      return out;
    }
    world.findPath = findPath;
    world.isFree = (x, z) => free(...cell(x, z));
  }

  window.WORLD = { build, COLORS };
})();
