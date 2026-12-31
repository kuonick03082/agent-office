// 城市地面（改版第 2 階段）：底座外面一路到地平線，都是「今天這個城市」的街道與地景。依賴 THREE、MOCHI。
// world.js 的 setPlace 每次換地方（🎲、過午夜）都呼叫 SURROUND.build(k, place, weather) 重蓋一次；舊的整批跟著 placeGroup 丟掉。
// 底座變大（分館、預留地）是重新整理頁面重建 world，所以一切位置都從 k.land 算，不寫死座標。
//
// 做法：靜態的東西不一個一個 new Mesh，而是寫進幾個「桶子」，最後每個桶子合併成一個 mesh（一個 draw call）：
//   near 近圈（離底座 NEAR 格內，收影子）　far 遠圈（不收影子）　ol 描邊（近圈才有）
//   win 窗戶（白天深色玻璃、晚上亮暖黃）　bulb 路燈燈泡　sign 招牌（晚上變亮）　pool 燈下光暈（晚上才出現）
//   water 水面（慢慢流動的波紋）　foam 岸邊浪花（一明一暗）
// 顏色存在頂點上（vertexColors），所以一整個城市的房子、路、樹只要一個材質。
// 下雪、下雨在蓋的時候就把顏色烤進去（地面、屋頂積白／變暗），不用每幀算。
// 規則：離底座越近的東西越矮（高度上限 = 0.55×距離＋1），鏡頭怎麼轉都看得到辦公室；人不會走出底座（導航格子只在底座上）。
(function () {
  const T = THREE;
  const { grad, OL } = window.MOCHI;
  const S2 = Math.SQRT1_2;
  const NEAR = 30;                       // 近圈半徑（離底座邊的距離）

  // ---------- 單位形狀：底部在 y=0、1×1×1，非索引（合併時直接抄頂點） ----------
  const TPL = {};
  function tplOf(key, make) {
    if (TPL[key]) return TPL[key];
    let g = make(); if (g.index) g = g.toNonIndexed();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    return (TPL[key] = { p: g.attributes.position.array, n: g.attributes.normal.array, u: g.attributes.uv.array });
  }
  function gableGeo() {                  // 人字屋頂：屋脊沿 x、高 1、底 1×1
    const a = [-0.5, 0, -0.5], b = [0.5, 0, -0.5], c = [0.5, 0, 0.5], d = [-0.5, 0, 0.5], e = [-0.5, 1, 0], f = [0.5, 1, 0], v = [];
    [[a, e, f], [a, f, b], [d, c, f], [d, f, e], [a, d, e], [b, f, c]].forEach((tri) => tri.forEach((p) => v.push(...p)));
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  }
  // 凸多邊形柱（2026-09-13 在地建築用）：剖面 prof＝[[z, y], …]（z −0.5～0.5、y 0～1、凸的），沿 x 拉長 1；每一面自動朝外（從剖面中心判斷），底面不做
  function prismGeo(prof, all = false) {
    const v = [], n = prof.length, cz = prof.reduce((s, p) => s + p[0], 0) / n, cy = prof.reduce((s, p) => s + p[1], 0) / n;
    const tri = (a, b, c) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const mx = (a[0] + b[0] + c[0]) / 3, my = (a[1] + b[1] + c[1]) / 3 - cy, mz = (a[2] + b[2] + c[2]) / 3 - cz;
      if (nx * mx + ny * my + nz * mz < 0) v.push(...a, ...c, ...b); else v.push(...a, ...b, ...c);
    };
    for (let i = 0; i < n; i++) {
      const p = prof[i], q = prof[(i + 1) % n]; if (!all && p[1] < 1e-6 && q[1] < 1e-6) continue;
      const a = [-0.5, p[1], p[0]], b = [0.5, p[1], p[0]], c = [0.5, q[1], q[0]], d = [-0.5, q[1], q[0]]; tri(a, b, c); tri(a, c, d);
    }
    for (let i = 1; i < n - 1; i++) [-0.5, 0.5].forEach((x) => tri([x, prof[0][1], prof[0][0]], [x, prof[i][1], prof[i][0]], [x, prof[i + 1][1], prof[i + 1][0]]));
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  }
  const arcProf = (k) => { const p = []; for (let i = 0; i <= k; i++) { const a = (i / k) * Math.PI; p.push([0.5 * Math.cos(a), Math.sin(a)]); } return p; };
  const SHAPE = {
    shed: () => tplOf('shed', () => prismGeo([[-0.5, 0], [0.5, 0], [-0.5, 1]])),                                   // 單斜屋頂：後面（−z）高、前面低
    barrel: () => tplOf('barrel', () => prismGeo(arcProf(6))),                                                     // 筒形屋頂／拱：軸沿 x
    gambrel: () => tplOf('gambrel', () => prismGeo([[-0.5, 0], [0.5, 0], [0.38, 0.62], [0, 1], [-0.38, 0.62]])),   // 復折屋頂（冰島木屋、穀倉）
    wedge: () => tplOf('wedge', () => prismGeo([[-0.5, 0], [0.5, 0], [0.5, 1]], true).rotateZ(Math.PI / 2).translate(0.5, 0.5, 0)),   // 直立的三角柱：平面是直角三角形（熨斗大樓）
    dome8: () => tplOf('dome8', () => new T.SphereGeometry(0.5, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2)),            // 低面數的圓頂
    cyl8: () => tplOf('cyl8', () => new T.CylinderGeometry(0.5, 0.5, 1, 8, 1).translate(0, 0.5, 0)),
    box: () => tplOf('box', () => { const g = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); g.setIndex(Array.from(g.index.array).filter((_, i) => i < 18 || i >= 24)); return g; }),   // 沒有底面（看不到）
    cyl: () => tplOf('cyl', () => new T.CylinderGeometry(0.5, 0.5, 1, 6, 1).translate(0, 0.5, 0)),
    cone: () => tplOf('cone', () => new T.ConeGeometry(0.5, 1, 7, 1, true).translate(0, 0.5, 0)),
    cone12: () => tplOf('cone12', () => new T.ConeGeometry(0.5, 1, 12, 1).translate(0, 0.5, 0)),
    pyr: () => tplOf('pyr', () => new T.ConeGeometry(S2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0)),
    frustum: (k) => tplOf('fr' + k, () => new T.CylinderGeometry(S2 * k, S2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0)),
    ball: () => tplOf('ball', () => new T.SphereGeometry(0.5, 8, 5).translate(0, 0.5, 0)),
    blob: () => tplOf('blob', () => new T.IcosahedronGeometry(0.5, 0).translate(0, 0.5, 0)),   // 樹冠：20 面的低多邊形
    dome: () => tplOf('dome', () => new T.SphereGeometry(0.5, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2)),
    gable: () => tplOf('gable', gableGeo),
    quad: () => tplOf('quad', () => new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
    wall: () => tplOf('wall', () => new T.PlaneGeometry(1, 1).translate(0, 0.5, 0)),
  };

  // ---------- 桶子：抄頂點、套位置旋轉縮放、記顏色 ----------
  function makeBatch() {
    const B = {}, m = new T.Matrix4(), nm = new T.Matrix3(), q = new T.Quaternion(), eu = new T.Euler(0, 0, 0, 'YXZ'), pv = new T.Vector3(), sv = new T.Vector3(), col = new T.Color();
    const get = (name) => B[name] || (B[name] = { p: [], n: [], c: [], u: [] });
    function put(name, t, x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0, uvs = null) {
      // 先 z、再 x、最後轉 y：rx／rz 是物件自己的傾斜，ry 是朝向（在地建築的座標框才轉得對）
      eu.set(rx, ry, rz, 'YXZ'); q.setFromEuler(eu); m.compose(pv.set(x, y, z), q, sv.set(sx, sy, sz)); nm.getNormalMatrix(m);
      const e = m.elements, ne = nm.elements, b = get(name), P = t.p, N = t.n, U = t.u, cnt = P.length / 3;
      col.set(color); const cr = col.r, cg = col.g, cb = col.b;
      for (let i = 0; i < cnt; i++) {
        const i3 = i * 3, px = P[i3], py = P[i3 + 1], pz = P[i3 + 2], a = N[i3], bb = N[i3 + 1], cc = N[i3 + 2];
        b.p.push(e[0] * px + e[4] * py + e[8] * pz + e[12], e[1] * px + e[5] * py + e[9] * pz + e[13], e[2] * px + e[6] * py + e[10] * pz + e[14]);
        const nx = ne[0] * a + ne[3] * bb + ne[6] * cc, ny = ne[1] * a + ne[4] * bb + ne[7] * cc, nz = ne[2] * a + ne[5] * bb + ne[8] * cc, l = Math.hypot(nx, ny, nz) || 1;
        b.n.push(nx / l, ny / l, nz / l); b.c.push(cr, cg, cb);
        if (uvs) b.u.push(U[i * 2] * uvs[0] + uvs[2], U[i * 2 + 1] * uvs[1] + uvs[3]); else b.u.push(U[i * 2], U[i * 2 + 1]);
      }
    }
    function mesh(name, mat, o = {}) {
      const b = B[name]; if (!b || !b.p.length) return null;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2));
      if (o.worldUV) { const uv = g.attributes.uv.array, p = g.attributes.position.array; for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = p[i * 3] / o.worldUV; uv[i * 2 + 1] = p[i * 3 + 2] / o.worldUV; } }
      g.computeBoundingSphere();
      const me = new T.Mesh(g, mat); me.receiveShadow = !!o.shadow; me.castShadow = false; me.matrixAutoUpdate = false;
      if (o.order != null) me.renderOrder = o.order;
      return me;
    }
    // 直接寫一個三角形（自然地形用）：v = 9 個數字，n = 法線，顏色整個面一樣（低多邊形的一面一色）
    function tri(name, v, nx, ny, nz, color) {
      const b = get(name); col.set(color);
      for (let i = 0; i < 3; i++) { b.p.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); b.n.push(nx, ny, nz); b.c.push(col.r, col.g, col.b); b.u.push(0, 0); }
    }
    const verts = () => Object.values(B).reduce((s, b) => s + b.p.length / 3, 0);
    return { put, mesh, verts, tri };
  }

  // ---------- 貼圖（每次換地方重做，跟著 placeGroup 一起丟） ----------
  const canvasTex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; return t; };
  function windowTex(rnd, litShare) {   // 4×4 格窗戶：亮的格子白、暗的灰；格子外面透明（alphaTest 挖掉）
    return canvasTex(128, 128, (g) => {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = rnd() < litShare ? '#ffffff' : '#5a5a5a'; g.fillRect(i * 32 + 8, j * 32 + 7, 16, 19); }
    });
  }
  function waveTex() {                   // 水面：淡淡幾道弧線，拿來慢慢捲動
    return canvasTex(128, 128, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(255,255,255,1)'; g.fillStyle = 'rgba(0,40,70,.10)'; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3;
      [[18, 22], [70, 40], [40, 78], [96, 96], [10, 112]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 12, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); });
    });
  }
  function poolTex() { return canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,210,140,.9)'); gr.addColorStop(1, 'rgba(255,210,140,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }); }

  // ---------- 平滑雜訊（自然地形的起伏）：同一個地方每次長一樣 ----------
  function makeNoise(id) {
    let seed = 7; for (const ch of String(id)) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
    const h = (i, j) => { let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 144665)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    const sm = (t) => t * t * (3 - 2 * t);
    const v = (x, z) => { const i = Math.floor(x), j = Math.floor(z), fx = sm(x - i), fz = sm(z - j), a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1); return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz; };
    return (x, z, oct = 3) => { let s = 0, amp = 1, tot = 0, f = 1; for (let o = 0; o < oct; o++) { s += v(x * f + o * 17.3, z * f - o * 9.1) * amp; tot += amp; amp *= 0.5; f *= 2; } return s / tot; };
  }

  // ---------- 天氣烤進顏色 ----------
  function tinter(weather) {
    const c = new T.Color(), SNOW = new T.Color(0xf2f5f8), WET = new T.Color(0x4f5866);
    return (hex, role) => {
      c.set(hex);
      if (weather === 'snow') { if (role === 'ground') c.lerp(SNOW, 0.72); else if (role === 'roof') c.lerp(SNOW, 0.8); else if (role === 'plant') c.lerp(SNOW, 0.4); }
      else if (weather === 'rain') { if (role === 'ground' || role === 'roof') c.lerp(WET, 0.22).multiplyScalar(0.84); else c.multiplyScalar(0.93); }
      else if (weather === 'sand') { c.lerp(new T.Color(0xd9a466), 0.12); }
      return c.getHex();
    };
  }

  // =====================================================================================
  function build(k, pl, weather) {
    const spec = pl.surround; if (!spec) return null;
    // 亂數（2026-09-13）：城市和自然地形各用自己的種子（跟地方 id 綁），改城市的房子不會讓外面地形的樹、山跟著洗牌
    const seeded = (key) => { let s = 0; for (const ch of key) s = (Math.imul(s, 31) + ch.charCodeAt(0)) >>> 0; return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) % 10000) / 10000; };
    let rnd = seeded(pl.id + ':city');
    const L = k.land, Y = k.Y, B = makeBatch(), tint = tinter(weather);
    const LW = L.x1 - L.x0, LD = L.z1 - L.z0, cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
    const dist = (x, z) => Math.hypot(Math.max(L.x0 - x, 0, x - L.x1), Math.max(L.z0 - z, 0, z - L.z1));
    const rectDist = (x0, z0, x1, z1) => Math.hypot(Math.max(L.x0 - x1, 0, x0 - L.x1), Math.max(L.z0 - z1, 0, z0 - L.z1));
    const reserved = k.reserved || [];
    const hitReserve = (x, z, r = 0) => reserved.some(([rx, rz, rr]) => Math.hypot(x - rx, z - rz) < rr + r);
    const rectReserve = (x0, z0, x1, z1) => reserved.some(([rx, rz, rr]) => Math.hypot(Math.max(x0 - rx, 0, rx - x1), Math.max(z0 - rz, 0, rz - z1)) < rr);
    const rr = (a, b) => a + rnd() * (b - a);
    const pick = (arr) => arr[(rnd() * arr.length) | 0];
    const bk = (d) => (d < NEAR ? 'near' : 'far');
    const OUT = 4.4;                       // 底座邊 → 環狀道路外側（人行道 1.4＋路 3）：這圈裡面不放東西
    // Nick 2026-09-13：「除了中間辦公室，外面兩排對應的背景就可以了，現在太大了」→ 只蓋離底座 CITY_MAX 以內的東西（約兩排街區），
    // 再外面只剩素色地面淡進霧裡。判斷用物件底面的範圍，所以跨過界線的路、水面還是會畫出來，不會在邊上切出缺口。
    const CITY_MAX = OUT + 13;
    // 2026-09-13 同日：「縮小成兩排之後，最外面再搭配原本的隨機地圖的地形」→ 城市外面接各地方的自然地形（R.wild，在地方的 terrain(R) 裡蓋）。
    // 城市這段的貼地薄片（路面、人行道、水面、鐵軌）一律裁到城市範圍的外框裡，不會伸進地形底下露出一截；地形模式（wild）不裁不濾。
    const BX0 = L.x0 - CITY_MAX, BX1 = L.x1 + CITY_MAX, BZ0 = L.z0 - CITY_MAX, BZ1 = L.z1 + CITY_MAX;
    let wild = false, whole = false;                     // whole：一棟樓整棟一起判斷（不然牆被濾掉、窗戶還留著，會浮在半空）
    const rawPut = B.put;
    B.put = (name, t, x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0, uvs = null) => {
      if (!wild) {
        const hx = Math.abs(sx) / 2, hz = Math.abs(sz) / 2, r = Math.max(hx, hz);
        if (!whole && Math.hypot(Math.max(L.x0 - (x + r), 0, (x - r) - L.x1), Math.max(L.z0 - (z + r), 0, (z - r) - L.z1)) > CITY_MAX) return;
        if (!ry && !rx && !rz && name !== 'foam' && Math.max(hx, hz) > 3 && (t === SHAPE.quad() || (t === SHAPE.box() && sy <= 0.8))) {   // 只裁大片的（路面、街廓、河、鐵軌），小東西不裁
          const a0 = Math.max(x - hx, BX0), a1 = Math.min(x + hx, BX1), b0 = Math.max(z - hz, BZ0), b1 = Math.min(z + hz, BZ1);
          if (a1 - a0 < 0.05 || b1 - b0 < 0.05) return;
          x = (a0 + a1) / 2; sx = a1 - a0; z = (b0 + b1) / 2; sz = b1 - b0;
        }
      }
      rawPut(name, t, x, y, z, sx, sy, sz, color, ry, rx, rz, uvs);
    };

    const R = {
      L, Y, LW, LD, cx, cz, rnd: () => rnd(), rr, pick, dist, NEAR, tint,
      sea: pl.sea || null,
      free: (x, z, r = 0) => dist(x, z) > OUT + r && !hitReserve(x, z, r) && (!R.keep || R.keep(x - r, z - r, x + r, z + r)),
      edge: k.edge, view: k.view, gateZ: k.gate ? k.gate[1] : (L.z0 + L.z1) / 2,
      polar: (deg, r) => [cx + Math.cos((deg * Math.PI) / 180) * r, cz + Math.sin((deg * Math.PI) / 180) * r],
      hcap: (x, z, k2 = 0.55) => k2 * dist(x, z) + 1.0,
      keep: null,                          // 有海岸線的城市：這塊地在不在陸地上
      extra: [],                           // 自己帶貼圖的少數 mesh（例如里約的波浪人行道），最後一起加進群組
    };
    R.reserve = (x, z, r) => reserved.push([x, z, r]);
    // 一條貼圖的地面帶子（沿 x 或 z 重複貼圖）：一個 mesh
    R.texStrip = (x0, z0, x1, z1, draw, tile = 2, dy = 0.03) => {
      if (!wild) {
        if (rectDist(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)) > CITY_MAX) return null;
        [x0, x1] = [Math.max(Math.min(x0, x1), BX0), Math.min(Math.max(x0, x1), BX1)]; [z0, z1] = [Math.max(Math.min(z0, z1), BZ0), Math.min(Math.max(z0, z1), BZ1)];
      }
      const tex = canvasTex(256, 128, draw), w = Math.abs(x1 - x0), d = Math.abs(z1 - z0), alongX = w >= d;
      const geo = new T.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2);
      tex.repeat.set(alongX ? w / tile : 1, alongX ? 1 : d / tile); if (!alongX) { tex.rotation = Math.PI / 2; }
      const m = new T.Mesh(geo, new T.MeshToonMaterial({ map: tex, gradientMap: grad })); m.material.userData.own = true;
      m.position.set((x0 + x1) / 2, Y + dy, (z0 + z1) / 2); m.receiveShadow = true; R.extra.push(m); return m;
    };
    const shapeOf = (s) => { if (typeof s !== 'string') return s; const [name, arg] = s.split(':'); return name === 'frustum' ? SHAPE.frustum(arg != null ? +arg : 0.6) : SHAPE[name](); };   // 'frustum:0.4' = 頂面是底面的 0.4

    // ---- 基本積木 ----
    R.put = (shape, x, y, z, sx, sy, sz, c, o = {}) => {
      const d = o.dist != null ? o.dist : dist(x, z), name = o.b || bk(d), t = shapeOf(shape);
      B.put(name, t, x, y, z, sx, sy, sz, tint(c, o.role), o.ry || 0, o.rx || 0, o.rz || 0);
      if (o.ol && d < 18 && name !== 'far') { const w = typeof o.ol === 'number' ? o.ol : 0.04; B.put('ol', t, x, y - w, z, sx + 2 * w, sy + 2 * w, sz + 2 * w, 0, o.ry || 0, o.rx || 0, o.rz || 0); }
    };
    R.box = (x, z, w, d, h, c, o = {}) => R.put('box', x, (o.y != null ? o.y : Y + (o.dy || 0)), z, w, h, d, c, o);
    R.flat = (x0, z0, x1, z1, c, dy = 0.02, o = {}) => R.put('quad', (x0 + x1) / 2, Y + dy, (z0 + z1) / 2, Math.abs(x1 - x0), 1, Math.abs(z1 - z0), c, Object.assign({ role: 'ground', dist: rectDist(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)) }, o));
    R.bulb = (x, y, z, r = 0.12) => B.put('bulb', SHAPE.ball(), x, y - r, z, r * 2, r * 2, r * 2, 0xffffff);
    R.sign = (x, y, z, w, h, d, c) => B.put('sign', SHAPE.box(), x, y, z, w, h, d, c);
    R.pool = (x, z, r = 1.6, dy = 0.14) => B.put('pool', SHAPE.quad(), x, Y + dy, z, r * 2, 1, r * 2, 0xffffff);
    R.windows = (x, y, z, w, h, ry, cw = 0.42, ch = 0.52) => {
      const cols = Math.max(1, Math.round(w / cw)), rows = Math.max(1, Math.round(h / ch));
      B.put('win', SHAPE.wall(), x, y, z, w, h, 1, 0xffffff, ry, 0, 0, [cols / 4, rows / 4, ((rnd() * 4) | 0) / 4, ((rnd() * 4) | 0) / 4]);
    };
    // 一棟樓：牆＋屋頂＋四面窗戶（晚上亮）；o.roof：flat／gable／hip／mansard／dome／none
    R.building = (x, z, w, d, h, o = {}) => {
      if (!wild && !whole) { if (rectDist(x - w / 2, z - d / 2, x + w / 2, z + d / 2) > CITY_MAX) return; whole = true; try { R.building(x, z, w, d, h, o); } finally { whole = false; } return; }
      const y0 = o.y != null ? o.y : Y + (o.dy != null ? o.dy : 0.12), dd = dist(x, z), near = dd < NEAR;
      R.put('box', x, y0, z, w, h, d, o.wall || 0xe3ddd2, { role: 'wall', ol: near && o.ol, dist: dd });
      const top = y0 + h, rc = o.roofC != null ? o.roofC : 0x6f7480;
      switch (o.roof || 'flat') {
        case 'flat': R.put('box', x, top, z, w + 0.08, 0.1, d + 0.08, rc, { role: 'roof', dist: dd }); break;
        case 'gable': { const rh = Math.min(w, d) * (o.pitch || 0.38), along = w >= d; R.put('gable', x, top, z, (along ? w : d) + 0.18, rh, (along ? d : w) + 0.22, rc, { role: 'roof', ry: along ? 0 : Math.PI / 2, dist: dd, ol: near && o.ol ? 0.03 : 0 }); break; }
        case 'hip': R.put('pyr', x, top, z, w + 0.16, Math.min(w, d) * (o.pitch || 0.4), d + 0.16, rc, { role: 'roof', dist: dd }); break;
        case 'mansard': R.put('frustum', x, top, z, w, 0.62, d, rc, { role: 'roof', dist: dd }); if (near) R.put('box', x, top + 0.62, z, w * 0.6, 0.05, d * 0.6, rc, { role: 'roof', dist: dd }); break;
        case 'dome': R.put('dome', x, top, z, Math.min(w, d) * 0.8, Math.min(w, d) * 0.8, Math.min(w, d) * 0.8, rc, { role: 'roof', dist: dd }); break;
        default: break;
      }
      if (o.win !== false && h >= 0.8) {
        const wy = y0 + h * 0.14, wh = h * 0.76, eps = 0.03;
        R.windows(x, wy, z + d / 2 + eps, w * 0.86, wh, 0, o.cw, o.ch); R.windows(x, wy, z - d / 2 - eps, w * 0.86, wh, Math.PI, o.cw, o.ch);
        R.windows(x + w / 2 + eps, wy, z, d * 0.86, wh, Math.PI / 2, o.cw, o.ch); R.windows(x - w / 2 - eps, wy, z, d * 0.86, wh, -Math.PI / 2, o.cw, o.ch);
      }
      if (o.sign && near && h > 1.2 && rnd() < (o.signShare || 0.6)) {   // 直立招牌（東京那種）
        const side = rnd() < 0.5 ? 1 : -1;
        R.sign(x + side * (w / 2 + 0.06), y0 + h * 0.35, z + d / 2 - 0.25, 0.1, Math.min(1.6, h * 0.55), 0.34, pick(o.sign));
      }
    };
    R.tree = (x, z, kind = 'round', s = 1, o = {}) => {
      const y = o.y != null ? o.y : Y + (o.dy != null ? o.dy : 0), dd = dist(x, z), b = { dist: dd, role: 'plant' };
      const trunk = (h, c = 0x7a5238) => R.put('box', x, y, z, 0.18 * s, h * s, 0.18 * s, c, { dist: dd });
      if (kind === 'palm') {
        R.put('cyl', x, y, z, 0.18 * s, 1.3 * s, 0.18 * s, 0x8a6444, { dist: dd, rz: 0.08 });
        R.put('cyl', x + 0.1 * s, y + 1.25 * s, z, 0.15 * s, 1.2 * s, 0.15 * s, 0x9a7250, { dist: dd, rz: -0.12 });
        const tx = x + 0.25 * s, ty = y + 2.4 * s;
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + rnd(); R.put('box', tx + Math.cos(a) * 0.5 * s, ty - 0.15 * s, z - Math.sin(a) * 0.5 * s, 1.2 * s, 0.05 * s, 0.26 * s, i % 2 ? 0x4f9a4a : 0x5fb055, Object.assign({ ry: a, rz: -0.35 }, b)); }
        return;
      }
      if (kind === 'pine' || kind === 'snowpine') {
        trunk(0.5, 0x6a4530);
        (dd < 40 ? [0, 1, 2] : [0, 2]).forEach((i) => { R.put('cone', x, y + (0.4 + i * 0.5) * s, z, (1.5 - i * 0.35) * s, 1.0 * s, (1.5 - i * 0.35) * s, i % 2 ? 0x4f8a4f : 0x3f7a4a, b); if (kind === 'snowpine') R.put('cone', x, y + (0.85 + i * 0.5) * s, z, (0.8 - i * 0.18) * s, 0.55 * s, (0.8 - i * 0.18) * s, 0xf4f7fb, { dist: dd }); });
        return;
      }
      if (kind === 'cypress') { trunk(0.3, 0x6a4530); R.put('blob', x, y + 0.2 * s, z, 0.7 * s, 2.6 * s, 0.7 * s, 0x3f6a3a, b); return; }
      trunk(0.8);
      const [c1, c2, r1] = { sakura: [0xf3a9c4, 0xf9cfdd, 1.5], autumn: [0xd9793b, 0xe8a24a, 1.4], plane: [0x7aa85a, 0x94bd6e, 1.8], olive: [0x8ea37a, 0xa3b58e, 1.2], round: [0x6a9c58, 0x8cc06f, 1.4],
        jacaranda: [0x9a7ee0, 0xb9a3ee, 1.6], frangipani: [0x6f9a58, 0xf6efe0, 1.1], bougain: [0xd9408a, 0xf06aa5, 0.9], maple: [0xc9493a, 0xe07a3a, 1.2] }[kind] || [0x6a9c58, 0x8cc06f, 1.4];
      R.put('blob', x, y + 0.55 * s, z, r1 * s, r1 * 0.9 * s, r1 * s, c1, b);
      if (dd < 40) R.put('blob', x + 0.3 * s, y + 0.95 * s, z + 0.2 * s, r1 * 0.62 * s, r1 * 0.55 * s, r1 * 0.62 * s, c2, b);
    };
    R.lamp = (x, z, o = {}) => {
      const h = o.h || 2.0, c = o.c || 0x3a3f48, y = Y + (o.dy != null ? o.dy : 0.12), dd = dist(x, z);
      R.put('cyl', x, y, z, 0.09, h, 0.09, c, { dist: dd });
      R.put('box', x, y + h, z, 0.3, 0.1, 0.3, c, { dist: dd });
      R.bulb(x, y + h - 0.02, z, 0.11);
      if (dd < 60) R.pool(x, z, o.pool || 1.5, (o.dy != null ? o.dy : 0.12) + 0.02);
    };
    R.mountain = (x, z, r, h, c, cap = 0xf4f6fa, capK = 0.32) => {
      const base = Y - (pl.sea ? pl.sea.drop : 0) - 1;
      R.put('cone12', x, base, z, r * 2, h + Y - base, r * 2, c, { b: 'far', ry: rnd() * 3 });
      if (cap) R.put('cone12', x, Y + h * (1 - capK) + 0.02, z, r * 2 * capK * 1.05, h * capK, r * 2 * capK * 1.05, cap, { b: 'far', ry: rnd() * 3 });
    };
    R.hill = (x, z, sx, sy, sz, c, o = {}) => R.put('ball', x, Y - sy, z, sx * 2, sy * 2, sz * 2, c, Object.assign({ role: 'plant' }, o));   // 半顆橢圓（下半埋在地裡），半徑 sx、高 sy、半徑 sz
    R.hillY = (hx, hz, sx, sy, sz, x, z) => { const u = ((x - hx) / sx) ** 2 + ((z - hz) / sz) ** 2; return u >= 1 ? Y : Y + sy * Math.sqrt(1 - u); };   // 山坡上某一點的高度
    R.patch = (x, z, w, d, c, dy = 0.02) => R.put('ball', x, Y + dy - 0.02, z, w, 0.06, d, c, { role: 'ground', ry: rnd() * 3 });
    R.waterAt = (x, z, w, d, y) => B.put('water', SHAPE.quad(), x, y, z, w, 1, d, 0xffffff);
    R.water = (x0, z0, x1, z1, dy = 0.03) => B.put('water', SHAPE.quad(), (x0 + x1) / 2, Y + dy, (z0 + z1) / 2, Math.abs(x1 - x0), 1, Math.abs(z1 - z0), 0xffffff);
    R.foam = (x0, z0, x1, z1, y) => B.put('foam', SHAPE.quad(), (x0 + x1) / 2, y, (z0 + z1) / 2, Math.abs(x1 - x0), 1, Math.abs(z1 - z0), 0xffffff);

    // ---- 底座旁邊的人行道一圈（底座邊 → 外面 w 格） ----
    R.walkRing = (c, w = 1.4, h = 0.12) => {
      const o = { role: 'ground', y: Y };
      R.box(cx, L.z0 - w / 2, LW + 2 * w, w, h, c, Object.assign({ dist: 0 }, o)); R.box(cx, L.z1 + w / 2, LW + 2 * w, w, h, c, Object.assign({ dist: 0 }, o));
      R.box(L.x0 - w / 2, cz, w, LD, h, c, Object.assign({ dist: 0 }, o)); R.box(L.x1 + w / 2, cz, w, LD, h, c, Object.assign({ dist: 0 }, o));
    };

    // ---- 棋盤街道：環狀道路貼著底座，外面一格一格街廓；fill(blk) 決定每格蓋什麼 ----
    R.grid = (o) => {
      const road = o.road || 2.8, walk = o.walk != null ? o.walk : 1.4, P = o.block + road, span = o.span || 90;
      const m = walk + road / 2, ax0 = L.x0 - m, ax1 = L.x1 + m, az0 = L.z0 - m, az1 = L.z1 + m;
      const lines = (a0, a1) => {
        const out = [], n = Math.max(1, Math.round((a1 - a0) / P));
        for (let v = a0 - P * Math.ceil(span / P); v < a0 - 1e-6; v += P) out.push(v);
        for (let i = 0; i <= n; i++) out.push(a0 + ((a1 - a0) * i) / n);
        for (let v = a1 + P; v <= a1 + span + 1e-6; v += P) out.push(v);
        return out;
      };
      const xs = lines(ax0, ax1), zs = lines(az0, az1), blocks = [];
      R.roads = [];
      if (walk > 0) R.walkRing(o.walkC, walk);
      for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
        const X0 = xs[i], X1 = xs[i + 1], Z0 = zs[j], Z1 = zs[j + 1];
        const isLot = X0 >= ax0 - 1e-6 && X1 <= ax1 + 1e-6 && Z0 >= az0 - 1e-6 && Z1 <= az1 + 1e-6;
        const d = rectDist(X0, Z0, X1, Z1);
        if (d > span) continue;
        if (!isLot && R.keep && !R.keep(X0, Z0, X1, Z1)) continue;
        if (!isLot && o.skip && o.skip(X0, Z0, X1, Z1)) continue;
        // 路面（整格鋪，街廓蓋在上面）
        R.flat(X0, Z0, X1, Z1, o.roadC, 0.02, { dist: d });
        if (d < (o.dashTo || 45) && o.lineC != null) {                // 車道中線（虛線）
          for (let x = X0 + 0.6; x < X1 - 0.6; x += 1.5) { R.flat(x, Z0 - 0.05, x + 0.7, Z0 + 0.05, o.lineC, 0.03, { dist: d }); R.flat(x, Z1 - 0.05, x + 0.7, Z1 + 0.05, o.lineC, 0.03, { dist: d }); }
          for (let z = Z0 + 0.6; z < Z1 - 0.6; z += 1.5) { R.flat(X0 - 0.05, z, X0 + 0.05, z + 0.7, o.lineC, 0.03, { dist: d }); R.flat(X1 - 0.05, z, X1 + 0.05, z + 0.7, o.lineC, 0.03, { dist: d }); }
        }
        R.roads.push({ x0: X0, z0: Z0, x1: X1, z1: Z1, d });
        if (isLot) continue;
        const bx0 = X0 + road / 2, bx1 = X1 - road / 2, bz0 = Z0 + road / 2, bz1 = Z1 - road / 2;
        R.box((bx0 + bx1) / 2, (bz0 + bz1) / 2, bx1 - bx0, bz1 - bz0, 0.12, o.walkC, { role: 'ground', y: Y, dist: d });
        const blk = { x0: bx0 + 0.5, z0: bz0 + 0.5, x1: bx1 - 0.5, z1: bz1 - 0.5, dist: d, i, j };
        blk.w = blk.x1 - blk.x0; blk.d = blk.z1 - blk.z0; blk.cx = (blk.x0 + blk.x1) / 2; blk.cz = (blk.z0 + blk.z1) / 2;
        blk.plaza = rectReserve(bx0, bz0, bx1, bz1);
        blocks.push(blk);
        if (o.lamps && d < 50) [[bx0 + 0.3, bz0 + 0.3], [bx1 - 0.3, bz1 - 0.3]].forEach(([lx, lz]) => R.lamp(lx, lz, { h: o.lampH || 2.0, c: o.lampC }));
      }
      // 斑馬線：底座四個角的路口
      if (o.cross) [[ax0, az0], [ax1, az0], [ax0, az1], [ax1, az1]].forEach(([px, pz]) => {
        for (let s = -road / 2 + 0.25; s < road / 2 - 0.1; s += 0.5) {
          [-1, 1].forEach((dir) => { const z0c = pz + dir * (road / 2 + 0.15); R.flat(px + s, z0c, px + s + 0.26, z0c + dir * 1.0, 0xf4f4f0, 0.035, { dist: 0 }); const x0c = px + dir * (road / 2 + 0.15); R.flat(x0c, pz + s, x0c + dir * 1.0, pz + s + 0.26, 0xf4f4f0, 0.035, { dist: 0 }); });
        }
      });
      blocks.forEach((b) => { if (!b.plaza) o.fill(b); else if (o.plaza) o.plaza(b); });
      R.lines = { xs, zs, ax0, ax1, az0, az1, road };
      return blocks;
    };
    // 沿著街廓四邊蓋一圈房子（中間留天井）
    R.perimeter = (b, o) => {
      const depth = Math.min(rr(o.depth[0], o.depth[1]), b.w / 2, b.d / 2);
      const put = (x, z, w, d) => { const h0 = typeof o.h === 'function' ? o.h(b, x, z) : rr(o.h[0], o.h[1]); const h = Math.max(0.6, Math.min(h0, R.hcap(x, z))); R.building(x, z, w, d, h, Object.assign({}, o, { wall: pick(o.wall), roofC: Array.isArray(o.roofC) ? pick(o.roofC) : o.roofC })); };
      const far = b.dist > (o.detailTo || 32), wk = far ? 2.6 : 1;                       // 遠的街廓：房子併成長條，頂點少很多
      const run = (a0, a1, cb) => { let a = a0; while (a < a1 - 0.4) { let w = rr(o.w[0], o.w[1]) * wk; if (a1 - a - w < o.w[0] * wk * 0.7) w = a1 - a; cb(a + w / 2, w); a += w + (o.gap || 0); } };
      run(b.x0, b.x1, (x, w) => { put(x, b.z0 + depth / 2, w, depth); put(x, b.z1 - depth / 2, w, depth); });
      if (b.d > depth * 2 + 0.6) run(b.z0 + depth, b.z1 - depth, (z, w) => { put(b.x0 + depth / 2, z, depth, w); put(b.x1 - depth / 2, z, depth, w); });
    };
    // 高樓：街廓切 2×2（或 1×1），每格一棟，o.h = [低, 高]（還是會被高度上限壓住）
    R.towers = (b, o) => {
      const n = b.w > 7 && b.d > 7 ? 2 : 1, cw = b.w / n, cd = b.d / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        if (o.skip && rnd() < o.skip) continue;
        const x = b.x0 + cw * (i + 0.5), z = b.z0 + cd * (j + 0.5), w = cw * rr(0.55, 0.85), d = cd * rr(0.55, 0.85);
        const h = Math.max(1, Math.min(rr(o.h[0], o.h[1]), R.hcap(x, z)));
        R.building(x, z, w, d, h, Object.assign({}, o, { wall: pick(o.wall), roofC: Array.isArray(o.roofC) ? pick(o.roofC) : o.roofC, roof: o.roof || 'flat' }));
        if (o.setback && h > 6 && rnd() < 0.6) R.building(x, z, w * 0.7, d * 0.7, h * rr(0.2, 0.45), Object.assign({}, o, { y: Y + 0.12 + h + 0.1, wall: pick(o.wall), roof: 'flat', roofC: 0x6f7480 }));
      }
    };
    // 電線桿＋電線：沿著街廓四邊（東京）
    R.poles = (b, o = {}) => {
      const h = o.h || 2.8, sp = o.spacing || 4.2, c = o.c || 0x77756f, wc = o.wire || 0x2e2e33, y = Y + 0.12;
      const edgeRun = (ax, az, bx, bz) => {
        const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / sp)), pts = [];
        for (let i = 0; i <= n; i++) pts.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
        pts.forEach(([x, z]) => { R.put('cyl', x, y, z, 0.11, h, 0.11, c, {}); R.put('box', x, y + h - 0.35, z, 0.7, 0.06, 0.06, c, { ry: bx !== ax ? Math.PI / 2 : 0 }); });
        for (let i = 0; i < n; i++) {
          const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], seg = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0);
          [-0.22, 0.22].forEach((off) => R.put('box', (x0 + x1) / 2 + (bx !== ax ? 0 : off), y + h - 0.42, (z0 + z1) / 2 + (bx !== ax ? off : 0), 0.025, 0.025, seg, wc, { ry }));
        }
      };
      const e = -0.25;
      edgeRun(b.x0 - 0.5 - e, b.z0 - 0.5 - e, b.x1 + 0.5 + e, b.z0 - 0.5 - e);
      edgeRun(b.x0 - 0.5 - e, b.z1 + 0.5 + e, b.x1 + 0.5 + e, b.z1 + 0.5 + e);
      edgeRun(b.x0 - 0.5 - e, b.z0 - 0.5 - e, b.x0 - 0.5 - e, b.z1 + 0.5 + e);
      edgeRun(b.x1 + 0.5 + e, b.z0 - 0.5 - e, b.x1 + 0.5 + e, b.z1 + 0.5 + e);
    };
    // 隨機撒點：離底座 dMin～dMax、不在預留地、在陸地上
    R.scatter = (n, dMin, dMax, fn, o = {}) => {
      let placed = 0;
      for (let tries = 0; tries < n * 6 && placed < n; tries++) {
        const e = o.bias ? dMin + (dMax - dMin) * rnd() * rnd() : dMax;        // bias：近的地方撒得比較密
        const x = L.x0 - e + rnd() * (LW + 2 * e), z = L.z0 - e + rnd() * (LD + 2 * e), d = dist(x, z);
        if (d < dMin || d > dMax || hitReserve(x, z, o.r || 0) || (R.keep && !R.keep(x, z, x, z)) || (o.ok && !o.ok(x, z, d))) continue;
        fn(x, z, d); placed++;
      }
    };
    // ---------- 在地建築（2026-09-13）：一塊地一種在地房型，隔壁不重複，角落和面向底座的那一邊放特別的 ----------
    // Nick：「背景跟中間的辦公室當中的這些小房子，也許可以做得更多樣，或是更有當地標誌性的建築物會更好」
    // 座標框 F：原點在地的中心、地面（人行道高 0.12），x＝沿著臨街面往右、z＝往街上（前面），y＝往上。臨街面在 z = F.fz。
    const FACE = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };
    R.frame = (x, z, face, o = {}) => {
      const ry = typeof face === 'number' ? face : FACE[face], cs = Math.cos(ry), sn = Math.sin(ry), y0 = o.y != null ? o.y : Y + (o.dy != null ? o.dy : 0.12);
      const F = { x, z, ry, y0, fz: o.fz || 0, near: dist(x, z) < 18 };
      F.at = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
      F.put = (shape, lx, ly, lz, sx, sy, sz, c, po = {}) => { const [wx, wz] = F.at(lx, lz); R.put(shape, wx, y0 + ly, wz, sx, sy, sz, c, Object.assign({}, po, { ry: ry + (po.ry || 0), ol: po.ol && F.near ? po.ol : 0 })); };
      F.box = (lx, lz, sx, sz, h, c, po = {}) => F.put('box', lx, po.y || 0, lz, sx, h, sz, c, po);
      F.face = (lx, ly, w, h, c, z2 = F.fz, r2 = 0) => { const [wx, wz] = sub(lx, z2 + 0.025, r2); R.put('wall', wx, y0 + ly, wz, w, h, 1, c, { ry: ry + r2 }); };        // 貼在臨街面上的一片（門、百葉、招牌底、磁磚）
      const sub = (lx, lz, r2) => (r2 ? F.at(lx * Math.cos(r2) + lz * Math.sin(r2), -lx * Math.sin(r2) + lz * Math.cos(r2)) : F.at(lx, lz));   // 轉 r2 的子座標框（背面 π、右側 π/2、左側 −π/2）
      F.win = (lx, ly, w, h, cw, ch, z2 = F.fz, r2 = 0) => { const [wx, wz] = sub(lx, z2 + 0.035, r2); R.windows(wx, y0 + ly, wz, w, h, ry + r2, cw, ch); };
      F.sign = (lx, ly, w, h, c, z2 = F.fz, dd = 0.06, r2 = 0) => { const [wx, wz] = sub(lx, z2 + dd / 2 + 0.02, r2); B.put('sign', SHAPE.box(), wx, y0 + ly, wz, w, h, dd, c, ry + r2); };
      F.bulb = (lx, ly, lz, r = 0.08) => { const [wx, wz] = F.at(lx, lz); R.bulb(wx, y0 + ly, wz, r); };
      // 一個量體：牆＋描邊＋四面窗戶（po.x／po.z 偏移、po.y 墊高、po.wy 窗戶從多高開始、po.wh 窗戶多高、po.win false 不要窗、po.back false 背面不要窗）
      F.body = (w, d, h, c, po = {}) => {
        const bx = po.x || 0, bz = po.z || 0, by = po.y || 0;
        F.put('box', bx, by, bz, w, h, d, c, { role: 'wall', ol: po.ol === false ? 0 : true });
        if (po.win === false || h < 0.6) return;
        const wy = by + (po.wy != null ? po.wy : h * 0.14), wh = po.wh || h * 0.74, cw = po.cw || 0.42, ch = po.ch || 0.52;
        F.win(bx, wy, w * 0.84, wh, cw, ch, bz + d / 2);
        if (po.back !== false) F.win(-bx, wy, w * 0.84, wh, cw, ch, -bz + d / 2, Math.PI);
        if (po.sides !== false) { F.win(-bz, wy, d * 0.84, wh, cw, ch, bx + w / 2, Math.PI / 2); F.win(bz, wy, d * 0.84, wh, cw, ch, -bx + w / 2, -Math.PI / 2); }
      };
      // 屋頂：kind＝flat／parapet（女兒牆）／gable（屋脊沿臨街面）／gableEnd（山牆朝街）／hip／mansard／shed（前低後高）／barrel（筒形，沿臨街面）／gambrel／dome
      F.roof = (kind, w, d, y, c, po = {}) => {
        const bx = po.x || 0, bz = po.z || 0, p = po.pitch, o2 = { role: 'roof' }, olr = Object.assign({ ol: 0.03 }, o2);
        switch (kind) {
          case 'flat': F.put('box', bx, y, bz, w + 0.08, 0.1, d + 0.08, c, o2); break;
          case 'parapet': F.put('box', bx, y, bz, w + 0.04, 0.24, d + 0.04, c, o2); F.put('quad', bx, y + 0.245, bz, w - 0.2, 1, d - 0.2, po.inner != null ? po.inner : 0x8a8f96, o2); break;
          case 'gable': F.put('gable', bx, y, bz, w + 0.2, d * (p || 0.4), d + 0.24, c, olr); break;
          case 'gableEnd': F.put('gable', bx, y, bz, d + 0.2, w * (p || 0.4), w + 0.24, c, Object.assign({ ry: Math.PI / 2 }, olr)); break;
          case 'gambrel': F.put('gambrel', bx, y, bz, w + 0.16, d * (p || 0.55), d + 0.2, c, olr); break;
          case 'hip': F.put('pyr', bx, y, bz, w + 0.16, Math.min(w, d) * (p || 0.4), d + 0.16, c, o2); break;
          case 'mansard': F.put('frustum:0.6', bx, y, bz, w, p || 0.62, d, c, o2); F.put('box', bx, y + (p || 0.62), bz, w * 0.6, 0.05, d * 0.6, c, o2); break;
          case 'shed': F.put('shed', bx, y, bz, w + 0.12, d * (p || 0.3), d + 0.14, c, o2); break;
          case 'barrel': F.put('barrel', bx, y, bz, w + 0.06, d * (p || 0.35), d + 0.06, c, o2); break;
          case 'dome': F.put('dome8', bx, y, bz, Math.min(w, d) * 0.8, Math.min(w, d) * (p || 0.8), Math.min(w, d) * 0.8, c, o2); break;
          default: break;
        }
      };
      // 遮陽棚：斜斜往街上伸（stripe：第二個顏色做條紋）
      F.awning = (lx, ly, w, c, stripe, dep = 0.5, z2 = F.fz) => {
        const n = stripe != null ? Math.max(2, Math.round(w / 0.22)) : 1, sw = w / n;
        for (let i = 0; i < n; i++) F.put('box', lx - w / 2 + sw * (i + 0.5), ly, z2 + dep / 2, sw + 0.002, 0.05, dep, i % 2 && stripe != null ? stripe : c, { rx: 0.42 });
      };
      // 陽台：樓板＋欄杆（rail 顏色）
      F.balcony = (lx, ly, w, c, rail = c, dep = 0.32, z2 = F.fz) => { F.put('box', lx, ly, z2 + dep / 2, w, 0.06, dep, c); F.put('box', lx, ly + 0.06, z2 + dep - 0.02, w, 0.22, 0.04, rail); };
      return F;
    };
    const lotRect = (F, w, d) => { const [ax, az] = F.at(-w / 2, -d / 2), [bx2, bz2] = F.at(w / 2, d / 2); return [Math.min(ax, bx2), Math.min(az, bz2), Math.max(ax, bx2), Math.max(az, bz2)]; };
    // 整組一起判斷要不要蓋（小地標、一棟由很多零件組成的房子）：範圍離底座超過城市外框就整組不蓋
    R.whole = (x0, z0, x1, z1, fn) => { if (!wild && rectDist(x0, z0, x1, z1) > CITY_MAX) return false; const w0 = whole; whole = true; try { fn(); } finally { whole = w0; } return true; };
    // 街廓這一邊朝哪裡是底座（n 後方的街廓，面向底座的是它的 s 邊）
    R.landSide = (b) => { const gx = Math.max(L.x0 - b.x1, b.x0 - L.x1, 0), gz = Math.max(L.z0 - b.z1, b.z0 - L.z1, 0); if (gz >= gx) return b.z1 < L.z0 ? 's' : 'n'; return b.x1 < L.x0 ? 'e' : 'w'; };
    // 在一塊地上蓋一種房型（F 已經朝好方向）；lot＝{ w, d, h, cap, corner, end（轉角在 F 的 +x 那頭＝1、−x＝−1）, land, dist, lod }
    R.lot = (t, x, z, face, w, d, info = {}) => {
      const F = R.frame(x, z, face, { fz: d / 2, dy: info.dy }), r = lotRect(F, w, d), dd = rectDist(...r), cap = Math.max(0.7, R.hcap(x, z));
      const lot = Object.assign({ w, d, cap, dist: dd, lod: dd < 11 ? 2 : 1, corner: false, land: false }, info);
      lot.h = Math.max(t.hMin || 0.7, Math.min(cap, t.h ? rr(t.h[0], t.h[1]) : 1.4));
      return R.whole(...r, () => t.fn(F, lot));
    };
    // 一整區：blocks 是 R.grid 回傳的街廓（fill 留空），o.types＝房型 [{ id, w:[窄,寬], h:[矮,高], wt, corner, land, minD, maxD, fn(F, lot) }]
    //   （faces：{ n: 3 } 某個朝向比較常出現；ok(b, face) 這裡能不能蓋）
    //   o.icons＝小地標 [{ w, fn(F, lot), whole（整個街廓）, corner（放在面向底座那一邊的轉角）, pick(b) 分數越小越優先, ok(b), maxD }]；o.depth＝[淺, 深]；o.court(b, 內圈)；o.street(b)；o.gap 房子之間的空隙
    R.district = (blocks, o) => {
      const live = blocks.filter((b) => !b.plaza && b.dist < CITY_MAX);
      (o.icons || []).forEach((ic, n) => {
        const cands = live.filter((b) => !b.icon && b.dist < (ic.maxD || 12) && (!ic.ok || ic.ok(b)));
        // 預設鏡頭（從東南往西北看）：東邊的街廓最清楚，其次南邊、北邊偏西那段；北邊中間被大螢幕擋住、西邊被左邊面板擋住
        const seen = (b) => { const s = R.landSide(b); return s === 'w' ? 0 : s === 'n' ? 1 : s === 's' ? (b.cx < L.x0 + LW * 0.35 ? 1.5 : 5) : 4; };
        cands.forEach((b) => { b.score = (ic.pick ? ic.pick(b) : b.dist * 0.3) + seen(b) + rnd() * 2; });
        cands.sort((a, b) => a.score - b.score); if (cands[0]) cands[0].icon = ic;
      });
      live.forEach((b) => {
        const mix = {}; o.types.forEach((t) => (mix[t.id] = rr(0.35, 1.65)));                          // 每個街廓的房型比例不一樣：隔壁街廓不會長得像複製貼上
        const ls = R.landSide(b), ic = b.icon;
        if (ic && ic.whole) { const F = R.frame(b.cx, b.cz, ls, { fz: b.d / 2 }); R.whole(b.x0, b.z0, b.x1, b.z1, () => ic.fn(F, { w: ls === 'n' || ls === 's' ? b.w : b.d, d: ls === 'n' || ls === 's' ? b.d : b.w, cap: Math.max(0.7, R.hcap(b.cx, b.cz)), dist: b.dist, lod: 2, block: b })); if (o.street) o.street(b); return; }
        const depth = Math.min(rr(o.depth[0], o.depth[1]), b.w / 2, b.d / 2);
        const pickT = (corner, land, prev, prev2, face) => {
          let tot = 0; const ws = o.types.map((t) => { let w = (t.wt != null ? t.wt : 1) * mix[t.id] * (t.faces && t.faces[face] != null ? t.faces[face] : 1) * (t.ok && !t.ok(b, face) ? 0 : 1); if (corner) w *= t.corner != null ? t.corner : 1; if (land) w *= t.land != null ? t.land : 1; if (t.id === prev) w *= 0.04; if (t.id === prev2) w *= 0.5; if ((t.maxD && b.dist > t.maxD) || (t.minD && b.dist < t.minD)) w = 0; tot += w; return w; });
          let u = rnd() * tot; for (let i = 0; i < ws.length; i++) { u -= ws[i]; if (u < 0) return o.types[i]; } return o.types[0];
        };
        const run = (a0, a1, face, at, nsRun) => {
          const land = face === ls, iw = ic && face === ls ? Math.min(ic.w, a1 - a0) : 0, atCorner = iw && ic.corner && nsRun;
          const segs = !iw ? [[a0, a1]] : atCorner ? [[a0 + iw, a1]] : [[a0, (a0 + a1) / 2 - iw / 2], [(a0 + a1) / 2 + iw / 2, a1]];
          if (iw) { const m = atCorner ? a0 + iw / 2 : (a0 + a1) / 2, [x, z] = at(m); R.lot({ fn: ic.fn, h: ic.h, hMin: ic.hMin }, x, z, face, iw, depth, { land: true, icon: true, corner: !!atCorner, end: atCorner ? 1 : 0, block: b }); }
          let prev = null, prev2 = null;
          segs.forEach(([s0, s1]) => {
            let a = s0;
            while (a < s1 - 0.4) {
              const first = a === a0, t = pickT(nsRun && first, land, prev, prev2, face), wmin = t.w[0];
              let w = rr(t.w[0], t.w[1]); if (s1 - a - w < wmin * 0.8) w = s1 - a;
              const last = a + w >= a1 - 1e-6, [x, z] = at(a + w / 2);
              R.lot(t, x, z, face, w, depth, { corner: nsRun && (first || last), end: nsRun ? (first ? 1 : last ? -1 : 0) : 0, land, block: b });
              prev2 = prev; prev = t.id; a += w + (o.gap || 0);
            }
          });
        };
        // 南北兩邊跑滿整個寬（角落歸它們），東西兩邊夾在中間；x 軸的地「往右」是 +x（朝 s）或 −x（朝 n）
        run(b.x0, b.x1, 's', (u) => [b.x0 + b.x1 - u, b.z1 - depth / 2], true);
        run(b.x0, b.x1, 'n', (u) => [u, b.z0 + depth / 2], true);
        if (b.d > depth * 2 + 0.6) { run(b.z0 + depth, b.z1 - depth, 'e', (u) => [b.x1 - depth / 2, u], false); run(b.z0 + depth, b.z1 - depth, 'w', (u) => [b.x0 + depth / 2, b.z0 + b.z1 - u], false); }
        if (o.court && b.d > depth * 2 + 0.8 && b.w > depth * 2 + 0.8) o.court(b, { x0: b.x0 + depth, z0: b.z0 + depth, x1: b.x1 - depth, z1: b.z1 - depth });
        if (o.street) o.street(b);
      });
    };
    // 人行道上的小東西：沿街廓四邊、臨街面外面那條 0.5 格的人行道（避開轉角路燈）；fn(F, i)，F 朝街上
    R.curb = (b, step, fn, o = {}) => {
      const off = o.off != null ? o.off : 0.25, sides = o.sides || ['s', 'n', 'e', 'w'];
      sides.forEach((face) => {
        const alongX = face === 's' || face === 'n', a0 = (alongX ? b.x0 : b.z0) + 1.0, a1 = (alongX ? b.x1 : b.z1) - 1.0;
        let i = 0;
        for (let a = a0 + rr(0, step * 0.5); a < a1; a += step * rr(0.7, 1.3), i++) {
          const x = alongX ? a : face === 'e' ? b.x1 + off : b.x0 - off, z = alongX ? (face === 's' ? b.z1 + off : b.z0 - off) : a;
          if (dist(x, z) > CITY_MAX || hitReserve(x, z, 0.5)) continue;
          fn(R.frame(x, z, face, { fz: 0 }), i, face);
        }
      });
    };
    // 路邊停車：沿棋盤街道每一段（不含路口），p＝每段停一台的機率；fn(F)，F 的 x 沿著路、z 朝人行道
    R.parked = (p, fn, o = {}) => {
      const road = R.lines ? R.lines.road : 2.6, seen = new Set();
      (R.roads || []).forEach((c) => {
        [[c.x0, c.z0, c.x1, c.z0], [c.x0, c.z0, c.x0, c.z1], [c.x0, c.z1, c.x1, c.z1], [c.x1, c.z0, c.x1, c.z1]].forEach(([ax, az, bx2, bz2]) => {
          const key = [ax, az, bx2, bz2].map((v) => v.toFixed(1)).join(','); if (seen.has(key)) return; seen.add(key);
          if (rnd() > p) return;
          const alongX = az === bz2, len = alongX ? bx2 - ax : bz2 - az; if (len < road + 2.2) return;
          const u = rr(road / 2 + 1, len - road / 2 - 1), side = rnd() < 0.5 ? -1 : 1, lane = side * (road / 2 - 0.42);
          const x = alongX ? ax + u : ax + lane, z = alongX ? az + lane : az + u;
          const d = dist(x, z); if (d < (o.minD || 3.2) || d > CITY_MAX - 0.5 || hitReserve(x, z, 1) || (R.keep && !R.keep(x - 1, z - 1, x + 1, z + 1))) return;
          if (x > L.x1 && Math.abs(z - R.gateZ) < 4.5) return;                                               // 大門前面不停車
          fn(R.frame(x, z, alongX ? (side > 0 ? 's' : 'n') : (side > 0 ? 'e' : 'w'), { dy: 0.02 }));
        });
      });
    };

    // 海岸線（北邊 = 底座後方、畫面右上）：陸地是一大塊有厚度的地，海在低一點的地方一路到地平線
    R.coast = (o) => {
      const cz0 = L.z0 - o.out, drop = (pl.sea && pl.sea.drop) || 0.6;
      R.coastZ = cz0;
      const w0 = wild; wild = true;                                                   // 陸地整塊不裁
      R.put('box', 0, Y - drop - 0.3, cz0 + 1000, 4000, drop + 0.3 - 0.08, 2000, o.cliff || o.land, { b: 'far' });
      R.put('box', 0, Y - 0.08, cz0 + 1000, 4000, 0.08, 2000, o.land, { b: 'far', role: 'ground' });
      wild = w0;
      R.keep = (x0, z0) => z0 > cz0 + (o.margin || 0.5);
      const fy = Y - drop + 0.04;
      R.foam(-600, cz0 - 0.9, 600, cz0 - 0.3, fy);
      return cz0;
    };

    // ---------- 自然地形：城市外框（離底座 CITY_MAX）外面一圈一圈的高度場，一路到霧裡 ----------
    // 形狀是底座往外推 d 格的圓角長方形，一圈一圈越外面越疏（近的細、遠的粗），一面一色的低多邊形，全部寫進 far 桶子。
    // 地方的 terrain(R) 呼叫 R.wild({ h, seaH, color })：
    //   h(x, z, d)     陸地上離地面多高（d＝離底座邊的距離；R.D0＝城市外框）；自動壓在高度上限以下、地標附近壓平、海岸線 7 格內壓平
    //   seaH(x, z, d)  海岸城市的海那一側：比海面高多少（負的＝在水裡，那塊不畫，海面自己看得到）
    //   color(x, z, h, d, ny, sea, nx, nz) → 顏色 或 [顏色, 天氣角色]（ny＝這一面朝上的程度，1＝平地、越小越陡；nx、nz＝面朝哪個方向）
//   jitter：每一面亮度隨機差多少（預設 0.1，低多邊形的碎面感）
    // 蓋完之後 R.hAt(x, z) 回傳那一點地形的高度，R.wildScatter 在地形上撒樹、石頭
    const noise = makeNoise(pl.id);
    R.noise = noise;
    R.sstep = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    R.D0 = CITY_MAX;
    R.lift = (d) => 0.05 + 0.0016 * d;                     // 地形最低也比地面圓盤高一點點，而且越遠抬越多（遠處深度精度差，才不會跟圓盤打架）
    R.seaY = Y - (pl.sea ? pl.sea.drop : 0);
    R.hAt = (x, z) => Y;
    const ringPoint = (d, u) => {                            // 圓角長方形上、沿周長 u（0～1）的點
      const per = 2 * LW + 2 * LD + 2 * Math.PI * d; let s = u * per;
      const legs = [[LW, (t) => [L.x0 + t, L.z0 - d]], [Math.PI * d / 2, (t) => { const a = -Math.PI / 2 + t / d; return [L.x1 + Math.cos(a) * d, L.z0 + Math.sin(a) * d]; }],
        [LD, (t) => [L.x1 + d, L.z0 + t]], [Math.PI * d / 2, (t) => { const a = t / d; return [L.x1 + Math.cos(a) * d, L.z1 + Math.sin(a) * d]; }],
        [LW, (t) => [L.x1 - t, L.z1 + d]], [Math.PI * d / 2, (t) => { const a = Math.PI / 2 + t / d; return [L.x0 + Math.cos(a) * d, L.z1 + Math.sin(a) * d]; }],
        [LD, (t) => [L.x0 - d, L.z1 - t]], [Math.PI * d / 2, (t) => { const a = Math.PI + t / d; return [L.x0 + Math.cos(a) * d, L.z0 + Math.sin(a) * d]; }]];
      for (const [len, f] of legs) { if (s <= len) return f(s); s -= len; }
      return [L.x0, L.z0 - d];
    };
    R.wild = (o = {}) => {
      const cz = R.coastZ != null ? R.coastZ : null, seaY = R.seaY;
      const flatten = (x, z) => { let f = 1; for (const [rx, rz, r0] of reserved) f *= R.sstep(r0 * 0.9, r0 * 0.9 + 9, Math.hypot(x - rx, z - rz)); return f; };
      const evalY = (x, z, sea) => {
        const d = dist(x, z), cap = 0.55 * d + 1;
        if (sea) { let h = o.seaH ? o.seaH(x, z, d) : -3; if (h > 0) h *= flatten(x, z); return seaY + Math.min(h, Y + cap - seaY); }
        let h = o.h ? o.h(x, z, d) : 0;
        if (cz != null) h *= R.sstep(0, 7, z - cz);
        return Y + R.lift(d) + Math.max(0, Math.min(h * flatten(x, z), cap));
      };
      R.hAt = (x, z) => evalY(x, z, cz != null && z < cz);
      // 每一圈的點：四條直邊＋四個圓角；海岸城市的兩個北邊圓角在海岸線那一點切開（每一圈都有一個點剛好在海岸線上，陸地和海分開算高度）
      const NX = o.nx || 12, NZ = o.nz || 8, NA = o.na || 22;
      const ring = (d) => {
        const P = [], seg = (n, f) => { for (let i = 0; i < n; i++) P.push(f(i / n)); };
        const arc = (ox, oz, a0, a1, cut) => {
          const pt = (a) => [ox + Math.cos(a) * d, oz + Math.sin(a) * d];
          if (cut == null) seg(NA, (t) => pt(a0 + (a1 - a0) * t));
          else { const n1 = Math.round(NA * 0.45); seg(n1, (t) => pt(a0 + (cut - a0) * t)); seg(NA - n1, (t) => pt(cut + (a1 - cut) * t)); }
        };
        const out = cz != null ? L.z0 - cz : 0, cut = cz != null && out > 0 && out < d ? Math.asin(out / d) : null;
        seg(NX, (t) => [L.x0 + LW * t, L.z0 - d]);
        arc(L.x1, L.z0, -Math.PI / 2, 0, cut != null ? -cut : null);
        seg(NZ, (t) => [L.x1 + d, L.z0 + LD * t]);
        arc(L.x1, L.z1, 0, Math.PI / 2);
        seg(NX, (t) => [L.x1 - LW * t, L.z1 + d]);
        arc(L.x0, L.z1, Math.PI / 2, Math.PI);
        seg(NZ, (t) => [L.x0 - d, L.z1 - LD * t]);
        arc(L.x0, L.z0, Math.PI, Math.PI * 1.5, cut != null ? Math.PI + cut : null);
        return P;
      };
      const ds = []; for (let d = CITY_MAX, s = o.step || 1.3; d < (o.to || 430); d += s, s *= 1.07) ds.push(d);
      const rings = ds.map(ring), NP = rings[0].length, yc = new Float32Array(ds.length * NP * 2).fill(NaN);
      const yOf = (r, p, sea) => { const i = (r * NP + p) * 2 + (sea ? 1 : 0); if (Number.isNaN(yc[i])) yc[i] = evalY(rings[r][p][0], rings[r][p][1], sea); return yc[i]; };
      const v = new Array(9), J = o.jitter != null ? o.jitter : 0.1, jit = (x, z) => 1 - J / 2 + J * (((Math.imul((x * 13.7) | 0, 73856093) ^ Math.imul((z * 11.3) | 0, 19349663)) >>> 0) % 1000) / 1000;
      const face = (A, Bv, C, sea) => {
        if (sea && A[1] < seaY - 0.01 && Bv[1] < seaY - 0.01 && C[1] < seaY - 0.01) return;
        let ux = Bv[0] - A[0], uy = Bv[1] - A[1], uz = Bv[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        if (ny < 0) { const t = Bv; Bv = C; C = t; nx = -nx; ny = -ny; nz = -nz; }
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const cx2 = (A[0] + Bv[0] + C[0]) / 3, cy2 = (A[1] + Bv[1] + C[1]) / 3, cz2 = (A[2] + Bv[2] + C[2]) / 3;
        const dd = dist(cx2, cz2), hh = cy2 - (sea ? seaY : Y + R.lift(dd));
        let c = o.color ? o.color(cx2, cz2, hh, dd, ny, sea, nx, nz) : 0x86ad6a, role = 'ground';
        if (Array.isArray(c)) [c, role] = c;
        col.set(tint(c, role)).multiplyScalar(jit(cx2, cz2));
        v[0] = A[0]; v[1] = A[1]; v[2] = A[2]; v[3] = Bv[0]; v[4] = Bv[1]; v[5] = Bv[2]; v[6] = C[0]; v[7] = C[1]; v[8] = C[2];
        B.tri('far', v, nx, ny, nz, col.getHex());
      };
      const col = new T.Color();
      for (let r = 0; r < ds.length - 1; r++) for (let p = 0; p < NP; p++) {
        const q = (p + 1) % NP, a = rings[r][p], b = rings[r][q], c = rings[r + 1][q], e = rings[r + 1][p];
        const sea = cz != null && (a[1] + b[1] + c[1] + e[1]) / 4 < cz;
        const A = [a[0], yOf(r, p, sea), a[1]], Bv = [b[0], yOf(r, q, sea), b[1]], C = [c[0], yOf(r + 1, q, sea), c[1]], E = [e[0], yOf(r + 1, p, sea), e[1]];
        face(A, Bv, C, sea); face(A, C, E, sea);
      }
    };
    // 在地形上撒東西：離城市外框 eMin～eMax 格（近的比較密）；fn(x, z, y, d, h)，y＝地形高度、h＝比地面高多少
    //   o.sea：撒在海那一側露出水面的地方（島）；預設只撒在陸地上。o.r：離地標多遠；o.ok(x, z, y, d, h)：自己再篩
    R.wildScatter = (n, eMin, eMax, fn, o = {}) => {
      const cz = R.coastZ != null ? R.coastZ : null;
      let placed = 0;
      for (let tries = 0; tries < n * 8 && placed < n; tries++) {
        const u = rnd(), d = CITY_MAX + eMin + (eMax - eMin) * (o.bias ? u * u : u), [x, z] = ringPoint(d, rnd());
        const sea = cz != null && z < cz;
        if (o.sea ? !sea : (sea || (cz != null && z < cz + 1.5))) continue;
        if (hitReserve(x, z, o.r || 1)) continue;
        const y = R.hAt(x, z), h = y - (sea ? R.seaY : Y + R.lift(d));
        if (sea && y < R.seaY + 0.3) continue;
        if (o.ok && !o.ok(x, z, y, d, h)) continue;
        fn(x, z, y, d, h); placed++;
      }
    };
    R.ringPoint = ringPoint;

    // ---------- 蓋：地方自己的 surround(R)（城市兩排），再蓋 terrain(R)（外面的自然地形） ----------
    spec.call(pl, R);
    rnd = seeded(pl.id + ':terrain');
    if (pl.terrain) { wild = true; pl.terrain.call(pl, R); wild = false; }

    // ---------- 合併成 mesh ----------
    const g = new T.Group(); g.name = 'surround';
    const own = (m) => { m.userData.own = true; return m; };
    const solid = own(new T.MeshToonMaterial({ vertexColors: true, gradientMap: grad }));
    const add = (m) => m && g.add(m);
    add(B.mesh('near', solid, { shadow: true }));
    add(B.mesh('far', solid));
    add(B.mesh('ol', OL));
    const winM = own(new T.MeshBasicMaterial({ map: windowTex(rnd, pl.lit || 0.6), alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    k.register(winM, 0x3d4450, 0xffd98a);
    add(B.mesh('win', winM));
    const bulbM = own(new T.MeshBasicMaterial({ color: 0x6b6258 })); k.register(bulbM, 0x6b6258, 0xffe2a0);
    add(B.mesh('bulb', bulbM));
    const signM = own(new T.MeshBasicMaterial({ vertexColors: true, color: 0xa8a8a8 })); k.register(signM, 0xa8a8a8, 0xffffff);
    add(B.mesh('sign', signM));
    const poolM = own(new T.MeshBasicMaterial({ map: poolTex(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 }));
    const pool = B.mesh('pool', poolM, { order: 2 }); add(pool);
    const wt = waveTex(), waterM = own(new T.MeshToonMaterial({ color: tint((pl.sea && pl.sea.color) || pl.waterC || 0x3f8fc9, 'water'), map: wt, gradientMap: grad }));
    const water = B.mesh('water', waterM, { worldUV: 6 }); add(water);
    const foamM = own(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
    const foam = B.mesh('foam', foamM, { order: 1 }); add(foam);
    k.tick((t, dt, s) => {
      if (pool) poolM.opacity = s ? Math.max(0, Math.min(1, (s.lamp - 0.35) / 0.5)) * 0.55 : 0;
      if (water) { wt.offset.x = t * 0.012; wt.offset.y = Math.sin(t * 0.2) * 0.05; }
      if (foam) foamM.opacity = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(t * 0.9));
    });
    R.extra.forEach((m) => g.add(m));
    k.g.add(g);
    return { group: g, verts: B.verts(), meshes: g.children.length };
  }

  window.SURROUND = { build, SHAPE, NEAR };
})();
