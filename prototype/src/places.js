// 每天一個地方：世界各地的場景、當地時間、天氣。全部用程式畫（不抓圖、不連網）。依賴 THREE；地標在 world.setPlace 裡用 kit 蓋出來，城市地面由 surround.js 蓋。
// 每個地方兩段：
//   build(k, S)：主地標（一個一個 mesh，晚上會亮的用 k.lit／k.glow）＋底座上的道具
//     主地標放 k.view(10.7, 10.2)：預設鏡頭看過去，大螢幕和「今天」面板中間那道縫的底部（海上的放 k.view(12, 13.5)）；寬度 3 格內、高 10 格左右最好認
//     放好要 k.reserve(x, z, 半徑)，城市地面才不會在上面蓋房子
//     道具放在底座上 S.yard（中庭裡倉庫後面那一格，3.4×3.4）和 S.front（主辦公室那排最前面那棟的前面，約 3×1.8），要登記障礙物 k.obs
//     判斷「在不在底座上」一律用 k.nearLand(x, z, 邊距)、k.inBuilding(x, z, 邊距)、k.clear(x, z)，不要寫死座標
//   surround(R)：底座外面兩排街區的城市（街道、房子、樹、水），全部合併成幾個 mesh；工具在 surround.js。離底座超過 R.D0 的東西會被濾掉、貼地薄片被裁掉
//   terrain(R)：城市外面一路到霧裡的自然地形（R.wild 高度場＋R.wildScatter 撒樹＋遠山），不濾不裁；高度一律壓在 R.hcap 以下，辦公室永遠看得到
//     k.edge(side, along, out)／R.edge：底座某一邊往外幾格（n 後方＝畫面右上、w 左方＝畫面左上、s 前方、e 右方＝大門那一邊）
//     sea: { drop }：海岸城市，底座外面的大圓盤是海（比陸地低 drop），陸地由 R.coast() 蓋
(function () {
  const T = THREE;

  const WEATHER = {
    clear:  { label: '晴', icon: '☀️', nightLabel: '晴朗的夜', nightIcon: '🌙' },
    cloudy: { label: '多雲', icon: '⛅', nightIcon: '☁️' },
    rain:   { label: '下雨', icon: '🌧️' },
    snow:   { label: '下雪', icon: '🌨️' },
    fog:    { label: '起霧', icon: '🌫️' },
    aurora: { label: '晴，入夜有極光', icon: '☀️', nightLabel: '極光', nightIcon: '🌌' },
    sand:   { label: '沙塵', icon: '🌪️' },
    petals: { label: '櫻吹雪', icon: '🌸' },
  };

  // ---------- small shared builders ----------
  const RR = (k, lo, hi) => lo + k.rnd() * (hi - lo);
  function tower(k, n, w, d, h, c, x = 0, z = 0, y = 0, win = true) {       // 一棟有窗戶的樓，窗戶晚上會亮
    k.box(n, w, h, d, c, x, y, z);
    if (win && h > 1) {
      const rows = Math.max(2, Math.round(h / 0.45)), cols = Math.max(2, Math.round(w / 0.4));
      k.windows(n, w * 0.84, h * 0.86, x, y + h / 2, z + d / 2 + 0.02, 0, cols, rows);
      k.windows(n, d * 0.84, h * 0.86, x + w / 2 + 0.02, y + h / 2, z, Math.PI / 2, Math.max(2, Math.round(d / 0.4)), rows);
    }
  }
  function snowPatches(k, n = 14) {
    for (let i = 0; i < n; i++) {
      const [x, z] = k.rndOnLand(0.4); if (!k.clear(x, z)) continue;
      k.decal(x, z, RR(k, 0.6, 1.8), RR(k, 0.4, 1.1), 0xf6f9fc, 0.35, k.rnd() * 3);
    }
  }
  function lantern(k, x, z) {                                              // 石燈籠
    const n = k.node(x, z, 0, Math.PI / 4);
    k.cyl(n, 0.22, 0.26, 0.12, 0x9a9890, 0, 0, 0, 6); k.cyl(n, 0.07, 0.08, 0.5, 0x9a9890, 0, 0.12, 0, 8);
    k.box(n, 0.3, 0.24, 0.3, 0x8d8b83, 0, 0.62, 0); k.bulb(n, 0.08, 0, 0.74, 0.12, 0xffc46a, 0x5a564e);
    k.cone(n, 0.3, 0.2, 0x7d7b73, 0, 0.86, 0, 4); k.ball(n, 0.05, 0x7d7b73, 0, 1.08, 0, 8);
    k.obs(x - 0.25, z - 0.25, x + 0.25, z + 0.25);
  }
  function torii(k, n, x, z, s = 1, c = 0xe0472e) {
    const t = k.node(x, z, 0, 0, s, n);
    [-0.55, 0.55].forEach((px) => { k.cyl(t, 0.08, 0.09, 1.6, c, px, 0, 0, 10); k.cyl(t, 0.1, 0.1, 0.1, 0x2b2b2b, px, 0, 0, 10); });
    k.box(t, 1.25, 0.09, 0.12, c, 0, 1.25, 0);
    k.box(t, 1.6, 0.12, 0.2, c, 0, 1.48, 0); k.box(t, 1.72, 0.07, 0.24, 0x2b2b2b, 0, 1.6, 0);
    return t;
  }
  // ---- 城市地面共用的小東西（R 是 surround.js 的工具） ----
  const pagodaRoofs = (R, x, z, tiers, w0, wall, roof, dy = 0.12) => {       // 疊層屋頂的塔（峇里島的 meru、京都的寺）
    let y = R.Y + dy;
    for (let i = 0; i < tiers; i++) { const w = w0 * (1 - i * 0.14); R.put('box', x, y, z, w * 0.55, 0.35, w * 0.55, wall, { ol: true }); y += 0.35; R.put('frustum', x, y, z, w, 0.3, w, roof, { role: 'roof', ol: 0.03 }); y += 0.3; }
    R.put('cone', x, y, z, 0.25, 0.6, 0.25, roof, { role: 'roof' });
  };
  const umbrella = (R, x, z, c) => { R.put('cyl', x, R.Y, z, 0.05, 1.3, 0.05, 0xf4f1ea); R.put('cone', x, R.Y + 1.1, z, 1.3, 0.35, 1.3, c); };
  const cell = (x, z, sx, sz) => (Math.imul(Math.floor(x / sx), 73856093) ^ Math.imul(Math.floor(z / sz), 19349663)) >>> 0;   // 自然地形：一格一格的田（sx×sz）要用哪個顏色
  // ---- 城市兩排的在地建築共用零件（2026-09-13）：F 是 surround.js 的座標框（x 沿臨街面、z 往街上） ----
  // 車：kind＝car（小轎車）／jeep（冰島大腳越野車）／cab（紐約計程車）／kei（日本輕型貨卡）／van（福斯麵包車）／taxi（東京黑頭計程車）／cart（電動小車）
  const car = (F, c, kind = 'car') => {
    const L = kind === 'jeep' ? 1.2 : kind === 'van' ? 1.1 : kind === 'kei' || kind === 'cart' ? 0.85 : 1.05, W = kind === 'jeep' ? 0.58 : 0.48, z = -0.05;
    F.box(0, z, L * 0.72, W * 0.9, 0.1, 0x2a2a2e, { y: kind === 'jeep' ? 0.02 : 0 });                                         // 輪子那一條
    const by = kind === 'jeep' ? 0.16 : 0.08;
    if (kind === 'kei') { F.box(0.2, z, L * 0.45, W, 0.2, c, { y: by }); F.box(-0.22, z, 0.36, W, 0.42, c, { y: by, ol: 0.02 }); F.box(-0.2, z, 0.3, W * 1.01, 0.16, 0x3a4350, { y: by + 0.24 }); return; }
    if (kind === 'van') { F.box(0, z, L, W, 0.26, c, { y: by, ol: 0.02 }); F.box(0, z, L, W, 0.26, 0xf4f1ea, { y: by + 0.26 }); F.box(0.05, z, L * 0.8, W * 1.01, 0.12, 0x3a4350, { y: by + 0.34 }); return; }
    F.box(0, z, L, W, 0.26, c, { y: by, ol: 0.02 });
    F.box(kind === 'cart' ? 0.12 : -0.05, z, L * (kind === 'cart' ? 0.62 : 0.55), W * 0.92, kind === 'jeep' ? 0.26 : 0.2, 0x3a4350, { y: by + 0.26 });
    if (kind === 'cab') F.sign(-0.05, by + 0.48, 0.2, 0.08, 0xfff1b0, z, 0.1);
    if (kind === 'taxi') F.sign(-0.05, by + 0.47, 0.16, 0.07, 0xf5c83a, z, 0.1);
  };
  const bench = (F, c = 0x6a4a34, legs = 0x2e3238) => { F.box(0, 0, 0.7, 0.24, 0.05, c, { y: 0.2 }); F.box(0, -0.1, 0.7, 0.05, 0.22, c, { y: 0.25 }); F.box(0, 0, 0.62, 0.2, 0.2, legs); };
  const planter = (F, box, bloom) => { F.box(0, 0, 0.5, 0.3, 0.22, box); F.put('blob', 0, 0.16, 0, 0.5, 0.32, 0.32, bloom, { role: 'plant' }); };
  const stall = (F, cloth, goods, w = 0.9) => { F.box(0, -0.05, w, 0.4, 0.4, 0x7a5a42); F.put('shed', 0, 0.95, 0, w + 0.2, 0.2, 0.7, cloth, { role: 'roof' }); [-1, 1].forEach((s) => F.box(s * (w / 2 + 0.05), 0.25, 0.04, 0.04, 0.95, 0x5a4a3a)); for (let i = 0; i < 3; i++) F.put('ball', -w / 2 + 0.15 + i * (w - 0.3) / 2, 0.4, -0.05, 0.2, 0.16, 0.2, goods[i % goods.length]); };
  const boat = (R, x, z, ry, c) => { R.put('box', x, R.Y - (R.sea ? R.sea.drop : 0) - 0.1, z, 2.2, 0.45, 0.8, c, { ry }); R.put('box', x, R.Y - (R.sea ? R.sea.drop : 0) + 0.35, z, 0.8, 0.45, 0.55, 0xf4f1ea, { ry }); };

  // ---------- the places ----------
  const PLACES = [
    {
      id: 'tokyo', name: '東京', country: '日本', tz: 'Asia/Tokyo', accent: '#e8546b',
      ground: { top: 0x8cbf6a, kerb: 0xb4b1aa, land: 0x86888c }, sky: { tint: '#f3c6d0', k: 0.08 },
      trees: ['round', 'pine'], flowers: [0xe8687f, 0xffffff, 0xf5c83a], lit: 0.55,
      weather: { clear: 4, cloudy: 3, rain: 2, fog: 0.5, snow: 0.4 },
      build(k, S) {
        // 東京鐵塔：紅白相間、兩層展望台，晚上亮橘燈
        const [tx, tz] = k.view(10.7, 10.2), n = k.node(tx, tz, k.Y + 0.12, Math.PI / 4, 1.1); k.reserve(tx, tz, 3.2);
        const RED = k.lit(0xe0452f, 0x8a2a10), WHITE = k.lit(0xf3efe8, 0xd9782a);
        let y = 0;
        [[1.0, 2.1, 2.6, RED], [0.72, 1.0, 1.4, WHITE], [0.5, 0.72, 1.3, RED], [0.34, 0.5, 1.2, WHITE], [0.2, 0.34, 1.2, RED], [0.1, 0.2, 1.2, WHITE], [0.03, 0.1, 1.3, RED]].forEach(([rt, rb, h, c], i) => {
          k.cyl(n, rt, rb, h, c, 0, y, 0, 4); y += h;
          if (i === 0) { k.cyl(n, 1.2, 1.2, 0.45, 0xdad6cf, 0, y - 0.15, 0, 8); k.windows(n, 1.5, 0.22, 0, y + 0.08, 1.12, 0, 6, 1); }
          if (i === 3) { k.cyl(n, 0.62, 0.62, 0.3, 0xdad6cf, 0, y - 0.1, 0, 8); }
        });
        k.bulb(n, 0.12, 0, y + 0.05, 0, 0xff5a4a, 0x9a2a22);
        // 院子：一排自動販賣機（晚上發亮）＋紅燈籠
        const [yx, yz] = S.yard, v = k.node(yx, yz, 0, -Math.PI / 2);
        [[-0.5, 0xf2f2f2], [0.1, 0xd9453a], [0.7, 0x3c7fd1]].forEach(([dx, c]) => { k.rbox(v, 0.56, 1.25, 0.45, 0.05, c, dx, 0, 0); const f = new T.Mesh(new T.PlaneGeometry(0.44, 0.6), k.glow(0xbfd6e8, 0xf4fbff)); f.position.set(dx, 0.85, 0.235); v.add(f); });
        k.obs(yx - 0.3, yz - 0.9, yx + 0.3, yz + 1.1);
        const lp = k.node(yx + 1.2, yz + 1.2, 0, 0); k.cyl(lp, 0.03, 0.03, 1.5, 0x3a3f48, 0, 0, 0, 6); const lb = k.bulb(lp, 0.2, 0, 1.3, 0, 0xff6a4a, 0xc9402f); lb.scale.set(1, 1.25, 1); k.obs(yx + 1.1, yz + 1.1, yx + 1.3, yz + 1.3);
      },
      // 城市地面：柏油路＋斑馬線、電線桿、自動販賣機，外面富士山
      // 2026-09-13 兩排街區換成東京的街景：便利商店（彩色橫條）、掛直立招牌的鉛筆大樓、每層陽台的公寓、柏青哥（整面燈牌）、瓦頂木造老屋、
      //   掛紅燈籠和暖簾的居酒屋、屋頂看板的辦公樓；小地標：鳥居神社（整個街廓）、大螢幕的轉角大樓、大門外路口的全向斑馬線；路邊停輕型貨卡、黑頭計程車
      surround(R) {
        const WALL = [0xe8e3d8, 0xcfd4dc, 0xb9c0ca, 0xe6d3c0, 0xa9b1bb, 0xf2efe8, 0xd9cbb5], NEON = [0xe8453a, 0xf5c83a, 0x3c7fd1, 0x2fae6a, 0xf06aa5, 0xffffff, 0x9a7ee0];
        const vend = (F, n) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.46; F.box(x, -0.05, 0.42, 0.34, 0.95, [0xf2f2f2, 0xd9453a, 0x3c7fd1, 0x2fae6a][i % 4], { ol: 0.02 }); F.sign(x, 0.5, 0.32, 0.36, 0xdfeaf2, 0.12, 0.02); } };
        const blocks = R.grid({ block: 8.5, road: 2.6, span: 92, roadC: 0x5e6167, walkC: 0xbdbab3, lineC: 0xe8e8e8, cross: true, lamps: true, fill() {},
          plaza(b) { R.box(b.cx, b.cz, b.w, b.d, 0.03, 0xa9b58f, { dy: 0.12, role: 'ground' }); for (let i = 0; i < 4; i++) R.tree(b.x0 + R.rr(0, b.w), b.z0 + R.rr(0, b.d), 'round', R.rr(0.8, 1.1), { dy: 0.15 }); },
        });
        R.district(blocks, {
          depth: [1.9, 2.5],
          types: [
            { id: 'konbini', w: [2.2, 2.9], h: [0.9, 1.0], wt: 1.2, corner: 3, land: 1.4, fn(F, t) {                  // 便利商店：白牆、大玻璃、兩條彩色橫條、招牌
              const w = t.w - 0.1, d = t.d * 0.9, [c1, c2] = R.pick([[0x2fae6a, 0x3c7fd1], [0xe8873a, 0x2fae6a], [0x3c7fd1, 0x9fd0ec]]);
              F.body(w, d, t.h, 0xf4f4f0, { cw: 0.7, ch: 0.55, wy: 0.08, wh: 0.5, back: false }); F.roof('parapet', w, d, t.h, 0xf4f4f0, { inner: 0x9aa0a8 });
              F.face(0, t.h - 0.36, w, 0.1, c1, d / 2); F.face(0, t.h - 0.24, w, 0.1, c2, d / 2); F.sign(0, t.h + 0.1, w * 0.45, 0.26, 0xffffff, d / 2 - 0.1);
            } },
            { id: 'pencil', w: [1.2, 1.6], h: [3.0, 6.0], wt: 2.5, fn(F, t) {                                         // 鉛筆大樓：窄高、直立燈牌、側面冷氣機、屋頂水塔
              const w = t.w - 0.08, d = t.d * 0.95, sd = R.rnd() < 0.5 ? 1 : -1;
              F.body(w, d, t.h, R.pick(WALL), { cw: 0.4, ch: 0.5 }); F.roof('flat', w, d, t.h, 0x8a8f96);
              F.sign(sd * (w / 2 - 0.12), t.h * 0.3, 0.08, Math.min(2.0, t.h * 0.55), R.pick(NEON), d / 2, 0.36);
              if (t.lod > 1) { F.box(-sd * (w / 2 + 0.08), 0, 0.16, 0.34, 0.24, 0xd9d9d4, { y: 1.3 }); F.put('cyl8', -w * 0.2, t.h + 0.08, -0.2, 0.36, 0.4, 0.36, 0xc9ced4); F.sign(0, 0.35, w * 0.6, 0.2, R.pick(NEON), d / 2, 0.04); }
            } },
            { id: 'mansion', w: [2.6, 3.4], h: [2.8, 4.6], wt: 1.6, minD: 6, fn(F, t) {                                // マンション：每層整排陽台
              const w = t.w - 0.12, d = t.d * 0.92, c = R.pick([0xf2efe8, 0xe6d3c0, 0xd9d4c8]);
              F.body(w, d, t.h, c, { cw: 0.5, ch: 0.52 }); F.roof('flat', w, d, t.h, 0x8a8f96); F.box(w * 0.3, -0.2, 0.6, 0.6, 0.35, c, { y: t.h + 0.1 });
              for (let y = 0.6; y < t.h - 0.2; y += 0.55) F.balcony(0, y, w * 0.94, c, 0xb9c0ca, 0.28, d / 2);
            } },
            { id: 'pachinko', w: [2.8, 3.6], h: [1.5, 1.9], wt: 0.7, corner: 1.8, land: 1.6, maxD: 12, fn(F, t) {       // 柏青哥：整面燈牌＋一排燈泡
              const w = t.w - 0.1, d = t.d * 0.92, c = R.pick([0xd9453a, 0xe0a31a, 0xf06aa5]);
              F.body(w, d, t.h, c, { win: false }); F.roof('parapet', w, d, t.h, c, { inner: 0x8a8f96 });
              F.sign(0, t.h * 0.42, w * 0.9, t.h * 0.42, R.pick([0xf5c83a, 0xffffff, 0x9fe0e8]), d / 2); F.face(0, 0, w * 0.5, t.h * 0.34, 0x3a3f48, d / 2);
              for (let i = 0; i < 6; i++) F.bulb(-w * 0.42 + i * w * 0.168, t.h - 0.08, d / 2 + 0.08, 0.07);
            } },
            { id: 'wooden', w: [1.6, 2.2], h: [0.9, 1.2], wt: 1.3, fn(F, t) {                                           // 瓦頂木造老屋＋門口盆栽
              const w = t.w - 0.25, d = t.d * 0.72, c = R.pick([0x6b4a35, 0xd9cbb5, 0x7a5a42]);
              F.body(w, d, t.h, c, { z: -0.15, cw: 0.5, ch: 0.45 }); F.roof('hip', w, d, t.h, R.pick([0x4a4f58, 0x3f444c, 0x5a6070]), { z: -0.15, pitch: 0.5 });
              F.face(0, 0, 0.4, 0.55, 0xcfc6b0, d / 2 - 0.15);
              if (t.lod > 1) for (let i = 0; i < 3; i++) F.put('ball', w / 2 - 0.15 - i * 0.22, 0, d / 2 + 0.05, 0.2, 0.26, 0.2, 0x4f8a4f, { role: 'plant' });
            } },
            { id: 'izakaya', w: [1.4, 2.0], h: [1.2, 1.6], wt: 1.2, land: 1.3, fn(F, t) {                            // 居酒屋：木頭一樓、暖簾、紅燈籠、小屋簷
              const w = t.w - 0.1, d = t.d * 0.9;
              F.body(w, d, t.h, 0xe8e3d8, { cw: 0.45, ch: 0.45, wy: 0.7, wh: t.h - 0.8 }); F.roof('flat', w, d, t.h, 0x6f7480);
              F.face(0, 0, w, 0.62, 0x6b4a35, d / 2); F.face(0, 0.28, w * 0.45, 0.26, 0x2e3a5a, d / 2 + 0.01); F.put('shed', 0, 0.62, d / 2 + 0.16, w, 0.12, 0.32, 0x3d4148, { role: 'roof' });
              [-1, 1].forEach((s) => { F.put('ball', s * w * 0.36, 0.3, d / 2 + 0.1, 0.16, 0.24, 0.16, 0xd9453a); F.bulb(s * w * 0.36, 0.44, d / 2 + 0.2, 0.05); });
            } },
            { id: 'office', w: [2.4, 3.2], h: [2.6, 4.8], wt: 1, minD: 8, fn(F, t) {                                   // 辦公樓：橫條窗、屋頂看板
              const w = t.w - 0.12, d = t.d * 0.92;
              F.body(w, d, t.h, R.pick([0x9aa4b1, 0xb9c0ca, 0xcfd4dc]), { cw: 0.6, ch: 0.34 }); F.roof('flat', w, d, t.h, 0x6f7480);
              [-1, 1].forEach((s) => F.box(s * w * 0.3, 0, 0.06, 0.06, 0.5, 0x5a5f68, { y: t.h + 0.1 })); F.sign(0, t.h + 0.35, w * 0.72, 0.55, R.pick(NEON), 0, 0.06);
            } },
          ],
          icons: [
            { whole: true, maxD: 12, pick: (b) => b.dist * 0.5, fn(F, t) {                                              // 神社：碎石地、紅鳥居、參道、社殿、石燈籠、一圈樹
              const w = t.w, d = t.d, fz = d / 2;
              F.box(0, 0, w + 0.9, d + 0.9, 0.03, 0xd8d2c2, { role: 'ground' }); F.box(0, fz * 0.2, 0.7, d * 0.6, 0.04, 0xbdb6a4, { role: 'ground' });
              const tg = (z, s) => { [-0.55, 0.55].forEach((x) => F.put('cyl8', x * s, 0, z, 0.14 * s, 1.55 * s, 0.14 * s, 0xe0472e)); F.box(0, z, 1.5 * s, 0.14, 0.1, 0xe0472e, { y: 1.22 * s }); F.box(0, z, 1.75 * s, 0.22, 0.12, 0xe0472e, { y: 1.45 * s }); F.box(0, z, 1.9 * s, 0.26, 0.07, 0x2b2b2b, { y: 1.57 * s }); };
              tg(fz - 0.5, 1.1); tg(fz - 1.6, 0.9);
              F.body(2.4, 1.8, 1.0, 0xf4f1ea, { z: -d * 0.18, win: false }); [-1.1, 1.1].forEach((x) => F.box(x, -d * 0.18 + 0.85, 0.12, 0.12, 1.0, 0xc9402f));
              F.roof('gable', 2.4, 1.8, 1.0, 0x5f8f7a, { z: -d * 0.18, pitch: 0.55 }); F.box(0, -d * 0.18 + 1.05, 0.6, 0.3, 0.3, 0x6b4a35);
              [-0.8, 0.8].forEach((x) => { F.box(x, fz - 2.6, 0.26, 0.26, 0.5, 0x9a9890); F.box(x, fz - 2.6, 0.34, 0.34, 0.2, 0x8d8b83, { y: 0.5 }); F.bulb(x, 0.62, fz - 2.6 + 0.18, 0.06); F.put('pyr', x, 0.7, fz - 2.6, 0.4, 0.2, 0.4, 0x7d7b73); });
              for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, [x, z] = F.at(Math.cos(a) * (w / 2 - 0.3), Math.sin(a) * (d / 2 - 0.3)); if (Math.sin(a) > 0.55 && Math.abs(Math.cos(a)) < 0.5) continue; R.tree(x, z, i % 3 ? 'round' : 'pine', R.rr(0.7, 0.95), { dy: 0.15 }); }
            } },
            { w: 3.0, h: [3.0, 4.2], hMin: 2.6, corner: true, fn(F, t) {                                                    // 路口的大螢幕大樓（像澀谷 Q-FRONT）
              const w = t.w - 0.1, d = t.d * 0.95;
              F.body(w, d, t.h, 0x7f8a98, { cw: 0.34, ch: 0.4 }); F.roof('flat', w, d, t.h, 0x5a5f68);
              F.sign(0, t.h * 0.3, w * 0.86, t.h * 0.55, 0x8fd8f0, d / 2, 0.1); F.sign(0, t.h * 0.9, w * 0.7, 0.16, 0xf06aa5, d / 2, 0.08);
              F.sign(t.end * (w / 2 + 0.02), t.h * 0.3, 0.1, t.h * 0.55, 0xf5c83a, 0, d * 0.7);
            } },
          ],
          street(b) {
            if (b.dist < 12) R.poles(b);
            if (b.dist < 10) R.curb(b, 3.0, (F, i) => { const r = R.rnd(); if (r < 0.3) vend(F, 2 + (i % 2)); else if (r < 0.55) { F.box(0, 0, 0.7, 0.08, 0.3, 0x3a3f48); F.put('box', 0, 0.3, 0, 0.72, 0.03, 0.05, 0x3a3f48); } else if (r < 0.7) planter(F, 0x9a9890, 0x4f8a4f); });
          },
        });
        R.parked(0.45, (F) => { const r = R.rnd(); if (r < 0.35) car(F, 0xf4f4f0, 'kei'); else if (r < 0.6) car(F, 0x2e3440, 'taxi'); else car(F, R.pick([0xf4f4f0, 0xc9ced4, 0x3a3f48, 0xd9453a]), 'car'); });
        // 全向斑馬線：大門那一側的前面路口（東南角）多兩道斜的
        if (R.lines) { const { ax1, az1, road } = R.lines; for (let s = -road * 0.6; s < road * 0.6; s += 0.5) [1, -1].forEach((k) => R.put('quad', ax1 + s * 0.7071, R.Y + 0.036, az1 + k * s * 0.7071, 0.26, 1, 0.9, 0xf4f4f0, { ry: k * Math.PI / 4, dist: 0 })); }
      },
      // 自然地形：城市外面先是一格一格的稻田＋雜木林，再往外是長滿樹的低矮丘陵（里山），西北方遠遠一座富士山
      terrain(R) {
        const N = R.noise, D0 = R.D0;
        R.wild({
          h: (x, z, d) => { const e = d - D0; return R.sstep(5, 32, e) * (1.5 + 16 * N(x / 36, z / 36)) + R.sstep(40, 130, e) * 9 * N(x / 90 + 3, z / 90); },
          color: (x, z, h, d, ny) => {
            if (h < 0.6) return [[0xa8c86e, 0x8fbf62, 0xc4cf7a, 0x9cc46a][cell(x, z, 6, 4) % 4], 'plant'];
            return [ny < 0.8 ? 0x587d48 : h > 9 ? 0x5f8a50 : 0x6f9a58, 'plant'];
          },
        });
        R.wildScatter(280, 1, 70, (x, z, y, d, h) => R.tree(x, z, h > 1.2 ? (R.rnd() < 0.5 ? 'pine' : 'round') : 'round', R.rr(1.1, 1.9), { y: y - 0.15 }), { bias: true });
        const [fx, fz] = R.polar(-140, 115); R.mountain(fx, fz, 60, 44, 0x7d93b8, 0xf4f6fa, 0.3);
      },
    },
    {
      id: 'kyoto', name: '京都', country: '日本', tz: 'Asia/Tokyo', accent: '#d9486a',
      ground: { top: 0x93b86a, kerb: 0x9a9890, land: 0xa39a86 }, sky: { tint: '#f6c9d8', k: 0.12 },
      trees: ['sakura', 'sakura', 'pine'], flowers: [0xf9cfdd, 0xffffff], lit: 0.45,
      weather: { clear: 4, cloudy: 2, rain: 2, petals: 3 },
      build(k, S) {
        // 八坂之塔：五重塔
        const [px, pz] = k.view(10.7, 10.2), n = k.node(px, pz, k.Y + 0.12, Math.PI / 4, 1.05); k.reserve(px, pz, 2.8);
        k.box(n, 2.8, 0.5, 2.8, 0xb9b3a6, 0, 0, 0);
        let y = 0.5;
        for (let i = 0; i < 5; i++) {
          const w = 2.0 - i * 0.22;
          k.box(n, w, 0.8, w, i % 2 ? 0xf1ebe0 : 0x8a4a32, 0, y, 0); y += 0.8;
          k.cyl(n, w * 0.42, w * 1.02, 0.34, 0x3d3f46, 0, y, 0, 4).rotation.y = Math.PI / 4; y += 0.34;
          k.bulb(n, 0.05, w * 0.6, y - 0.2, w * 0.6, 0xffc46a, 0x3d3f46);
        }
        k.cyl(n, 0.05, 0.07, 2.2, 0xb08a3a, 0, y, 0, 8);
        [0.5, 0.9, 1.3, 1.7].forEach((dy) => { const r = new T.Mesh(new T.TorusGeometry(0.16, 0.03, 6, 14), k.toon(0xb08a3a)); r.rotation.x = Math.PI / 2; r.position.set(0, y + dy, 0); n.add(r); });
        // 院子：伏見稻荷那樣一排鳥居；前面兩座石燈籠
        const [yx, yz] = S.yard, row = k.node(yx, yz, 0, Math.PI / 2);
        [-1.1, -0.2, 0.7].forEach((dz, i) => torii(k, row, 0, dz, 1 - i * 0.05));
        k.obs(yx - 1.3, yz - 0.75, yx + 1.0, yz - 0.45); k.obs(yx - 1.3, yz + 0.45, yx + 1.0, yz + 0.75);
        lantern(k, S.front[0] - 0.9, S.front[1]); lantern(k, S.front[0] + 0.9, S.front[1]);
      },
      // 城市地面：窄窄的石板巷、一排排町家（深色木牆、灰瓦人字屋頂、門口燈籠）、寺院、櫻花；盆地四周一圈圓圓的山
      // 2026-09-13 兩排街區換成京都：格子門面的町家（一樓小屋簷、二樓蟲籠窗）、弁柄紅的茶屋（犬矢來、暖簾、燈籠）、白牆黑腰的土藏、
      //   高煙囪的錢湯、瓦頂小店（藍布遮陽）、矮牆裡有松樹的宅子；小地標：二層的山門、竹林小徑（整個街廓）、寺院本堂（整個街廓）；
      //   路邊石燈籠、紅傘紅長凳（野點傘）、人力車
      surround(R) {
        const WOOD = [0x5a4030, 0x6b4a35, 0x4e3a2c, 0x7a5a42], TILE = [0x4a4f58, 0x3f444c, 0x55595f];
        const blocks = R.grid({ block: 7.2, road: 1.9, span: 75, roadC: 0xb3aa98, walkC: 0xc9c1ae, lineC: null, cross: false, lamps: false, fill() {},
          plaza(b) { R.box(b.cx, b.cz, b.w, b.d, 0.04, 0xe3dccb, { dy: 0.12, role: 'ground' }); },
        });
        const stoneLantern = (F, z = 0) => { F.box(0, z, 0.2, 0.2, 0.42, 0x9a9890); F.box(0, z, 0.3, 0.3, 0.2, 0x8d8b83, { y: 0.42 }); F.bulb(0, 0.54, z + 0.16, 0.05); F.put('pyr', 0, 0.62, z, 0.36, 0.18, 0.36, 0x7d7b73); };
        R.district(blocks, {
          depth: [1.6, 2.1],
          types: [
            { id: 'machiya', w: [1.2, 1.7], h: [0.95, 1.25], wt: 3.2, fn(F, t) {                                    // 町家：格子門面、一樓小屋簷、二樓白色蟲籠窗
              const w = t.w - 0.04, d = t.d * 0.95, tile = R.pick(TILE);
              F.body(w, d, t.h, R.pick(WOOD), { win: false }); F.roof('gable', w, d, t.h, tile, { pitch: 0.42 });
              F.face(0, 0.04, w * 0.9, 0.5, 0x9a7a58, d / 2); F.win(0, 0.08, w * 0.84, 0.42, 0.1, 0.42, d / 2 + 0.005);
              F.put('shed', 0, 0.56, d / 2 + 0.14, w + 0.04, 0.12, 0.3, tile, { role: 'roof' }); F.face(0, t.h * 0.66, w * 0.5, 0.16, 0xe8e0cc, d / 2);
            } },
            { id: 'ochaya', w: [1.6, 2.2], h: [1.15, 1.35], wt: 1.1, land: 2, corner: 1.5, fn(F, t) {                  // 茶屋：弁柄紅、竹子犬矢來、暖簾、燈籠、二樓竹簾
              const w = t.w - 0.06, d = t.d * 0.95, tile = R.pick(TILE);
              F.body(w, d, t.h, 0x9a3a2a, { win: false }); F.roof('gable', w, d, t.h, tile, { pitch: 0.4 });
              F.put('shed', 0, 0, d / 2 + 0.1, w * 0.9, 0.3, 0.22, 0x9a8a5a); F.face(0, 0.12, 0.42, 0.34, 0x2e3a6a, d / 2 + 0.2);
              F.put('shed', 0, 0.58, d / 2 + 0.14, w + 0.04, 0.12, 0.3, tile, { role: 'roof' }); F.face(0, 0.72, w * 0.8, 0.3, 0xc9b07a, d / 2); F.win(0, 0.74, w * 0.7, 0.24, 0.2, 0.24, d / 2 + 0.01);
              [-1, 1].forEach((s) => { F.put('ball', s * 0.4, 0.34, d / 2 + 0.1, 0.14, 0.2, 0.14, 0xf4f1ea); F.bulb(s * 0.4, 0.46, d / 2 + 0.18, 0.05); });
            } },
            { id: 'kura', w: [1.4, 1.9], h: [1.05, 1.35], wt: 1, fn(F, t) {                                          // 土藏：白牆黑腰、厚瓦山牆朝街、小黑窗
              const w = t.w - 0.3, d = t.d * 0.8;
              F.body(w, d, t.h, 0xf1ebe0, { z: -0.1, win: false }); F.roof('gableEnd', w, d, t.h, 0x3d4148, { z: -0.1, pitch: 0.5 });
              F.face(0, 0, w, 0.36, 0x3d3f46, d / 2 - 0.1); F.face(0, t.h * 0.62, 0.26, 0.26, 0x2b2b2b, d / 2 - 0.1);
            } },
            { id: 'sento', w: [2.2, 2.8], h: [0.9, 1.05], wt: 0.45, maxD: 12, fn(F, t) {                             // 錢湯：大瓦頂、高高的磚煙囪、藍暖簾
              const w = t.w - 0.1, d = t.d * 0.9;
              F.body(w, d, t.h, 0x6b4a35, { win: false }); F.roof('gable', w, d, t.h, 0x3d4148, { pitch: 0.55 });
              F.face(0, 0.1, 0.6, 0.42, 0x2e5a8a, d / 2); F.sign(0, 0.62, 0.5, 0.16, 0xf4f1ea, d / 2);
              F.put('cyl8', w * 0.3, 0, -d * 0.25, 0.3, Math.min(t.cap + 1.2, 3.4), 0.3, 0x9a5a44);
            } },
            { id: 'shop', w: [1.6, 2.3], h: [1.3, 1.7], wt: 1.2, fn(F, t) {                                          // 瓦頂小店：土牆、藍布遮陽、木招牌
              const w = t.w - 0.06, d = t.d * 0.95;
              F.body(w, d, t.h, R.pick([0xd9cbb5, 0xcbb898, 0xe3dccb]), { cw: 0.5, ch: 0.45, wy: 0.75, wh: t.h - 0.85 }); F.roof('hip', w, d, t.h, R.pick(TILE), { pitch: 0.45 });
              F.face(0, 0, w * 0.8, 0.55, 0x5a4030, d / 2); F.awning(0, 0.62, w * 0.8, R.pick([0x2e3a6a, 0x3f5f4a, 0x7a2a2a]), null, 0.36, d / 2); F.sign(0, 0.9, w * 0.5, 0.18, 0xd9b77a, d / 2);
            } },
            { id: 'walled', w: [2.2, 3.0], h: [0.9, 1.1], wt: 1, fn(F, t) {                                           // 矮牆（瓦壓頂）裡的宅子，牆後一棵松
              const w = t.w - 0.05, d = t.d;
              F.box(0, d / 2 - 0.1, w, 0.16, 0.5, 0xe3dccb, { ol: true }); F.box(0, d / 2 - 0.1, w + 0.04, 0.26, 0.07, 0x3d4148, { y: 0.5 });
              F.body(w * 0.62, d * 0.55, t.h, R.pick(WOOD), { x: -w * 0.12, z: -d * 0.2, cw: 0.55, ch: 0.45 }); F.roof('hip', w * 0.62, d * 0.55, t.h, R.pick(TILE), { x: -w * 0.12, z: -d * 0.2, pitch: 0.5 });
              const [px, pz] = F.at(w * 0.34, d * 0.1); R.tree(px, pz, R.rnd() < 0.5 ? 'pine' : 'maple', 0.6, { dy: 0.12 });
            } },
          ],
          icons: [
            { w: 3.4, h: [2.4, 3.0], hMin: 2.0, fn(F, t) {                                                           // 山門：兩層、中間門洞、上下兩層大屋頂
              const d = t.d * 0.8, h1 = t.h * 0.42;
              [-1, 1].forEach((s) => F.box(s * 1.05, 0, 0.9, d, h1, 0x8a5a3a, { ol: true })); F.face(0, 0, 1.2, h1, 0x2b2420, 0.2);
              F.box(0, 0, 3.0, d, 0.12, 0x6b4a35, { y: h1 }); F.put('frustum:0.35', 0, h1 + 0.12, 0, 3.6, 0.5, d + 0.7, 0x3d4148, { role: 'roof' });
              F.body(2.2, d * 0.6, t.h * 0.3, 0x8a5a3a, { y: h1 + 0.55, cw: 0.3, ch: 0.3, wy: 0.1 }); F.put('frustum:0.2', 0, h1 + 0.55 + t.h * 0.3, 0, 3.2, 0.7, d + 0.4, 0x3d4148, { role: 'roof' });
            } },
            { whole: true, maxD: 16, fn(F, t) {                                                                      // 竹林小徑
              F.box(0, 0, t.w + 0.9, t.d + 0.9, 0.03, 0x8faa6a, { role: 'plant' }); F.box(0, 0, 0.8, t.d + 0.9, 0.04, 0xc9c1ae, { role: 'ground' });
              for (let i = 0; i < 46; i++) {
                let x = R.rr(-t.w / 2, t.w / 2); if (Math.abs(x) < 0.7) x += Math.sign(x || 1) * 0.8;
                const z = R.rr(-t.d / 2, t.d / 2), h = R.rr(2.0, Math.min(3.6, t.cap + 1.5));
                F.put('cyl', x, 0, z, 0.1, h, 0.1, R.pick([0x6f9a4a, 0x82ad55, 0x5f8a44])); F.put('blob', x, h - 0.5, z, 0.7, 0.9, 0.7, R.pick([0x7fb05a, 0x9cc46a]), { role: 'plant' });
              }
              [-1, 1].forEach((s) => F.box(s * 0.5, 0, 0.05, t.d, 0.35, 0x9a8a5a));
            } },
            { whole: true, maxD: 20, pick: (b) => -b.dist, fn(F, t) {                                               // 寺院本堂：砂地、紅柱大屋頂、角落櫻花
              F.box(0, 0, t.w + 0.9, t.d + 0.9, 0.04, 0xe3dccb, { role: 'ground' });
              F.body(t.w * 0.5, t.d * 0.42, 1.3, 0x9a3a2a, { win: false, y: 0.04 }); F.roof('hip', t.w * 0.5 + 0.5, t.d * 0.42 + 0.5, 1.34, 0x3d4148, { pitch: 0.6 });
              F.put('cyl8', t.w * 0.3, 0, t.d * 0.3, 0.5, 0.9, 0.5, 0xb08a3a); stoneLantern(F, t.d * 0.35);
              [[-1, 1], [1, -1]].forEach(([a, c]) => { const [x, z] = F.at(a * (t.w / 2 - 0.5), c * (t.d / 2 - 0.5)); R.tree(x, z, 'sakura', 0.8, { dy: 0.16 }); });
            } },
          ],
          court(b, c) { R.tree((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, R.pick(['sakura', 'pine', 'maple']), 0.7, { dy: 0.12 }); },
          street(b) {
            if (b.dist < 11) R.curb(b, 3.2, (F, i) => { const r = R.rnd(); if (r < 0.3) stoneLantern(F); else if (r < 0.45) { F.put('cyl', 0.2, 0, 0, 0.04, 1.1, 0.04, 0x6a4530); F.put('cone', 0.2, 0.85, 0, 1.0, 0.3, 1.0, 0xc9302c); F.box(-0.2, 0, 0.7, 0.3, 0.26, 0xc9302c); } else if (r < 0.55) F.put('ball', 0, 0, 0, 0.3, 0.3, 0.3, 0x5f8a44, { role: 'plant' }); });
          },
        });
        R.parked(0.3, (F) => { F.box(-0.1, 0, 0.5, 0.42, 0.28, 0x2b2b2b, { y: 0.2 }); F.put('barrel', -0.25, 0.48, 0, 0.44, 0.35, 0.3, 0x2b2b2b, { ry: Math.PI / 2 }); [-1, 1].forEach((s) => F.put('cyl8', 0, 0.28, s * 0.25, 0.55, 0.04, 0.55, 0x6b4a35, { rx: Math.PI / 2 })); F.box(0.45, 0, 0.7, 0.06, 0.05, 0x6b4a35, { y: 0.28 }); }, { minD: 3.5 });   // 人力車
      },
      // 自然地形：城市外面一小段田和庭園樹，接著盆地四周圓圓的山（松樹為主、一片片櫻花和紅葉），最外面一圈更大的山
      terrain(R) {
        const N = R.noise, D0 = R.D0;
        R.wild({
          h: (x, z, d) => { const e = d - D0; return R.sstep(5, 38, e) * (4 + 22 * N(x / 34, z / 34, 2)) + R.sstep(60, 140, e) * 16; },
          color: (x, z, h, d, ny) => {
            if (h < 0.5) return [cell(x, z, 5, 5) % 3 ? 0x9dbd6e : 0xb2c77c, 'plant'];
            const n = N(x / 11, z / 11, 1);
            return [ny < 0.75 ? 0x4f7a48 : n < 0.16 ? 0xe39ab4 : n > 0.82 ? 0xc9793e : h > 12 ? 0x55824c : 0x64925a, 'plant'];
          },
        });
        R.wildScatter(340, 0.5, 60, (x, z, y, d, h) => R.tree(x, z, h < 0.5 ? (R.rnd() < 0.6 ? 'sakura' : 'pine') : (R.rnd() < 0.7 ? 'pine' : R.rnd() < 0.5 ? 'sakura' : 'autumn'), R.rr(1.1, 1.9), { y: y - 0.2 }), { bias: true });
        for (let i = 0; i < 14; i++) { const [x, z] = R.polar(-180 + i * 26 + R.rr(-8, 8), R.rr(120, 170)); R.hill(x, z, R.rr(28, 44), R.rr(14, 26), R.rr(24, 40), i % 2 ? 0x5f8a52 : 0x6f9a5c, { b: 'far' }); }
      },
    },
    {
      id: 'paris', name: '巴黎', country: '法國', tz: 'Europe/Paris', accent: '#4a6fd8',
      ground: { top: 0x94b86e, kerb: 0xcfc6b4, land: 0xa9a296 }, sky: { tint: '#d8d4ec', k: 0.08 },
      trees: ['round'], flowers: [0xe8687f, 0xffffff, 0x9a7ee0], lit: 0.6,
      weather: { clear: 3, cloudy: 3, rain: 2, fog: 1 },
      build(k, S) {
        // 艾菲爾鐵塔：四隻腳、兩層平台、細長塔尖；晚上金色燈光會閃
        const [ex, ez] = k.view(10.7, 10.2), n = k.node(ex, ez, k.Y + 0.12, Math.PI / 4, 0.95); k.reserve(ex, ez, 3.4);
        const IRON = k.lit(0x8d6e52, 0x9a6a2a);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
          const leg = k.box(n, 0.42, 3.4, 0.42, IRON, sx * 1.25, 0, sz * 1.25); leg.rotation.set(sz * 0.26, 0, -sx * 0.26);
          const up = k.box(n, 0.26, 3.0, 0.26, IRON, sx * 0.62, 3.2, sz * 0.62); up.rotation.set(sz * 0.14, 0, -sx * 0.14);
        });
        k.box(n, 2.4, 0.3, 2.4, IRON, 0, 3.05, 0);
        const arch = new T.Mesh(new T.TorusGeometry(0.9, 0.1, 6, 16, Math.PI), k.toon(IRON)); arch.position.set(0, 1.5, 1.05); n.add(arch);
        k.box(n, 1.25, 0.24, 1.25, IRON, 0, 6.05, 0);
        k.cyl(n, 0.1, 0.5, 3.6, IRON, 0, 6.29, 0, 4).rotation.y = Math.PI / 4;
        k.box(n, 0.34, 0.3, 0.34, IRON, 0, 9.85, 0); k.cyl(n, 0.02, 0.04, 0.9, 0x6a5040, 0, 10.15, 0, 6);
        const sparkle = [];
        [[3.25, 1.2], [6.3, 0.62], [8.2, 0.3], [10.05, 0.18]].forEach(([yy, rr]) => [0, 1, 2, 3].forEach((q) => { const a = q * Math.PI / 2 + Math.PI / 4; sparkle.push(k.bulb(n, 0.07, Math.cos(a) * rr, yy, Math.sin(a) * rr, 0xffd46a, 0x6b5440)); }));
        k.tick((t, dt, s) => { const night = s && s.lamp > 0.6; sparkle.forEach((b, i) => { b.visible = !night || Math.sin(t * 7 + i * 2.3) > -0.2; }); });
        // 院子：咖啡座（紅白條紋陽傘、小圓桌、兩張椅子）
        const [yx, yz] = S.yard, c = k.node(yx, yz, 0, 0);
        k.cyl(c, 0.3, 0.3, 0.04, 0xf3f0ea, 0, 0.6, 0, 16); k.cyl(c, 0.03, 0.03, 0.6, 0x2e3138, 0, 0, 0, 6);
        k.cyl(c, 0.025, 0.025, 1.8, 0x5a4a3a, 0, 0.6, 0, 6);
        [0, 1, 2, 3, 4, 5, 6, 7].forEach((i) => { const seg = new T.Mesh(new T.ConeGeometry(0.95, 0.4, 8, 1, true, i * Math.PI / 4, Math.PI / 4), new T.MeshToonMaterial({ color: i % 2 ? 0xffffff : 0xd9453a, gradientMap: k.grad, side: T.DoubleSide })); seg.position.y = 2.2; c.add(seg); });
        [[-0.6, 0.1], [0.6, -0.1]].forEach(([dx, dz]) => { k.box(c, 0.32, 0.04, 0.32, 0x3a5a8a, dx, 0.42, dz); k.box(c, 0.32, 0.4, 0.04, 0x3a5a8a, dx + Math.sign(dx) * 0.16, 0.44, dz).rotation.y = Math.PI / 2; [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]].forEach(([a, b]) => k.box(c, 0.03, 0.42, 0.03, 0x2e3138, dx + a, 0, dz + b)); });
        k.obs(yx - 0.85, yz - 0.4, yx + 0.85, yz + 0.4);
        // 前面：兩個花箱
        [-0.9, 0.9].forEach((dx) => { const [fx, fz] = [S.front[0] + dx, S.front[1]]; k.box(k.g, 1.1, 0.35, 0.4, 0x6a8a5a, fx, 0, fz); for (let i = 0; i < 6; i++) k.ball(k.g, 0.1, [0xe8687f, 0xffffff, 0x9a7ee0][i % 3], fx - 0.42 + i * 0.17, 0.42, fz, 8); k.obs(fx - 0.55, fz - 0.2, fx + 0.55, fz + 0.2); });
      },
      // 城市地面：石板大道＋兩排梧桐、奧斯曼公寓（奶油色牆、灰藍斜屋頂）、塞納河（石砌河岸＋幾座橋）、蒙馬特山丘
      surround(R) {
        const road = 3.0, block = 10.5, P = block + road, walk = 1.4;
        const rz1 = R.L.z0 - walk - road / 2 - P, rz0 = rz1 - P;                    // 塞納河：底座後面第二排街廓整排換成河
        const inRiver = (Z0, Z1) => Z1 > rz0 + 0.1 && Z0 < rz1 - 0.1;
        // 2026-09-13 兩排街區換成巴黎：奧斯曼公寓（鐵欄陽台、老虎窗、陶土煙囪，高度不一）、轉角圓塔公寓、條紋遮陽棚的街角咖啡館（露天小桌）、
        //   彩色門面的麵包店、瑪黑區的老屋（陡石板屋頂、百葉窗）、紅磚公寓；小地標：紅磨坊那樣的風車歌舞廳、藝術新藝術風格的地鐵口、
        //   莫里斯廣告柱、塞納河邊的舊書攤；路邊停雪鐵龍 2CV
        const blocks = R.grid({ block, road, walk, span: 95, roadC: 0x8a8580, walkC: 0xd8cfbd, lineC: 0xeeeeee, cross: true, lamps: true, lampC: 0x2e3a3a,
          skip: (X0, Z0, X1, Z1) => inRiver(Z0, Z1), fill() {},
          plaza(b) { R.box(b.cx, b.cz, b.w, b.d, 0.04, 0x9ab77a, { dy: 0.12, role: 'plant' }); },
        });
        let metro = 0;
        const STONE = [0xeadfc8, 0xe3d6bc, 0xefe6d2, 0xe6d8bf], ZINC = 0x6f7f95, SHOP = [0x2f4a3a, 0x5a2a32, 0x2e3a5a, 0x3a3a3e, 0x7a5a2a];
        blocks.forEach((b) => { if (!b.plaza && b.dist > 8 && R.rnd() < 0.12) { b.plaza = true; R.box(b.cx, b.cz, b.w, b.d, 0.04, 0x9ab77a, { dy: 0.12, role: 'plant' }); for (let i = 0; i < 7; i++) R.tree(b.x0 + R.rr(0.5, b.w - 0.5), b.z0 + R.rr(0.5, b.d - 0.5), 'plane', R.rr(0.8, 1.1), { dy: 0.16 }); } });   // 小公園
        const hauss = (F, t, w, d, h, c, o = {}) => {                                                                 // 奧斯曼：石牆、二樓和頂樓鐵欄陽台、灰藍斜屋頂、老虎窗、煙囪
          F.body(w, d, h, c, { cw: 0.42, ch: 0.5, wy: 0.62, wh: h - 0.75 }); F.roof('mansard', w, d, h, ZINC, { pitch: 0.55 });
          F.balcony(0, 0.95, w * 0.92, c, 0x2e2e33, 0.16, d / 2); F.balcony(0, h - 0.3, w, c, 0x2e2e33, 0.14, d / 2);
          if (t.lod > 1) { for (let x = -w / 2 + 0.5; x < w / 2 - 0.3; x += 0.7) F.box(x, d / 2 - 0.3, 0.24, 0.2, 0.26, 0xe8e0cc, { y: h + 0.12 }); F.box(w * 0.35, -d * 0.1, 0.4, 0.18, 0.3, 0xc98a6a, { y: h + 0.5 }); }
          if (!o.noShop) F.face(0, 0, w * 0.92, 0.56, R.pick(SHOP), d / 2);
        };
        const cafeTables = (F, w, z) => { for (let x = -w / 2 + 0.35; x < w / 2 - 0.2; x += 0.6) { F.put('cyl8', x, 0, z, 0.22, 0.3, 0.22, 0x2e2e33); F.put('cyl8', x, 0.3, z, 0.26, 0.03, 0.26, 0xd9d4c8); [-0.18, 0.18].forEach((dx) => F.box(x + dx, z, 0.1, 0.1, 0.2, 0x8a4a2a)); } };
        R.district(blocks, {
          depth: [2.2, 3.0],
          types: [
            { id: 'hauss', w: [2.0, 3.0], h: [2.3, 3.1], wt: 3.2, fn(F, t) { const w = t.w - 0.02, d = t.d; hauss(F, t, w, d, t.h, R.pick(STONE)); } },
            { id: 'rotunda', w: [2.4, 3.0], h: [2.8, 3.3], wt: 0.15, corner: 20, fn(F, t) {                        // 轉角圓塔：轉角那頭一個圓柱＋圓頂
              const w = t.w - 0.02, d = t.d, c = R.pick(STONE), e = t.end || 1; hauss(F, t, w, d, t.h, c);
              F.put('cyl8', e * (w / 2 - 0.4), 0, d / 2 - 0.4, 1.1, t.h + 0.1, 1.1, c, { ol: true }); F.put('dome8', e * (w / 2 - 0.4), t.h + 0.1, d / 2 - 0.4, 1.15, 0.9, 1.15, ZINC, { role: 'roof' }); F.put('cyl', e * (w / 2 - 0.4), t.h + 0.95, d / 2 - 0.4, 0.06, 0.4, 0.06, 0x2e2e33);
            } },
            { id: 'cafe', w: [2.2, 3.0], h: [2.2, 2.8], wt: 1, land: 2.6, corner: 1.8, fn(F, t) {                    // 咖啡館：紅白（或綠白）條紋遮陽棚、露天小桌、招牌
              const w = t.w - 0.02, d = t.d; hauss(F, t, w, d, t.h, R.pick(STONE), { noShop: true });
              const [c1, c2] = R.pick([[0xc9302c, 0xf4f1ea], [0x2f6a4a, 0xf4f1ea], [0x2e3a6a, 0xf5c83a]]);
              F.face(0, 0, w * 0.92, 0.56, 0x3a2a24, d / 2); F.awning(0, 0.66, w * 0.9, c1, c2, 0.5, d / 2); F.sign(0, 0.72, w * 0.4, 0.12, 0xf5d36a, d / 2 + 0.02); cafeTables(F, w * 0.8, d / 2 + 0.35);
            } },
            { id: 'boul', w: [1.8, 2.4], h: [2.0, 2.5], wt: 1, land: 1.4, fn(F, t) {                                  // 麵包店：彩繪木門面、金色招牌、小遮陽
              const w = t.w - 0.02, d = t.d; hauss(F, t, w, d, t.h, R.pick(STONE), { noShop: true });
              F.face(0, 0, w * 0.92, 0.62, R.pick([0x3f6f9a, 0x2f5a3a, 0x8a2a3a]), d / 2); F.sign(0, 0.48, w * 0.6, 0.13, 0xd9b65a, d / 2); F.win(0, 0.08, w * 0.6, 0.34, 0.3, 0.34, d / 2 + 0.02); F.awning(0, 0.62, w * 0.6, 0xe8dcc0, null, 0.3, d / 2);
            } },
            { id: 'marais', w: [1.4, 2.0], h: [1.7, 2.2], wt: 1.3, fn(F, t) {                                         // 瑪黑區老屋：淡灰泥、陡石板屋頂、百葉窗
              const w = t.w - 0.03, d = t.d * 0.95, sh = R.pick([0x8aa6b8, 0x8aa27a, 0x9a9aa0, 0x5a7a9a]);
              F.body(w, d, t.h, R.pick([0xe9dcc6, 0xd9c6a8, 0xefe4d0]), { win: false }); F.roof('gable', w, d, t.h, 0x5a6070, { pitch: 0.7 });
              [0.6, 1.2].forEach((y) => { if (y > t.h - 0.3) return; [-w / 4, w / 4].forEach((x) => { F.win(x, y, 0.2, 0.34, 0.2, 0.34, d / 2); F.face(x - 0.17, y, 0.12, 0.34, sh, d / 2); F.face(x + 0.17, y, 0.12, 0.34, sh, d / 2); }); });
              F.face(0, 0, 0.3, 0.45, sh, d / 2);
            } },
            { id: 'brick', w: [2.0, 2.8], h: [2.2, 2.8], wt: 0.6, fn(F, t) {                                          // 紅磚公寓：白色石頭腰帶
              const w = t.w - 0.02, d = t.d;
              F.body(w, d, t.h, 0xb0644a, { cw: 0.42, ch: 0.5 }); F.roof('mansard', w, d, t.h, 0x5a6070, { pitch: 0.4 });
              [0.9, t.h * 0.66].forEach((y) => F.face(0, y, w, 0.08, 0xefe6d2, d / 2)); F.face(0, 0, w, 0.55, 0xd8cfbd, d / 2);
            } },
          ],
          icons: [
            { w: 3.6, h: [1.4, 1.6], fn(F, t) {                                                                      // 風車歌舞廳：紅色樓、屋頂紅風車、一排燈泡、燈牌
              const w = 3.4, d = t.d * 0.92;
              F.body(w, d, t.h, 0xb8322c, { win: false }); F.roof('flat', w, d, t.h, 0x6a2a24);
              F.sign(0, t.h * 0.55, w * 0.7, 0.3, 0xf5c83a, d / 2); for (let i = 0; i < 9; i++) F.bulb(-1.5 + i * 0.375, t.h - 0.05, d / 2 + 0.08, 0.06);
              F.face(0, 0, 1.0, t.h * 0.42, 0x2a1a18, d / 2);
              const mx = 1.0, mz = d / 2 - 0.5; F.body(0.8, 0.8, 1.1, 0xb8322c, { x: mx, z: mz, y: t.h, win: false }); F.put('pyr', mx, t.h + 1.1, mz, 0.9, 0.5, 0.9, 0x6a2a24, { role: 'roof' });
              for (let i = 0; i < 4; i++) F.put('box', mx, t.h + 0.85, mz + 0.45, 0.1, 1.5, 0.03, 0x8a2a20, { rz: i * Math.PI / 2 + 0.4 });
              F.bulb(mx, t.h + 0.85, mz + 0.5, 0.09);
            } },
          ],
          street(b) {
            const ls = R.landSide(b), riverSide = b.z0 - 0.5 < rz1 + 0.8 + road;
            if (b.dist < 30) R.curb(b, 3.2, (F, i, face) => { if (face === 'e' || face === 'w') return; R.tree(...F.at(0, 0), 'plane', 0.72, { dy: 0.12 }); }, { sides: ['n', 's'], off: 0.1 });
            if (riverSide) R.curb(b, 1.4, (F) => { F.box(0, 0.05, 0.9, 0.34, 0.42, 0x2f5a3a); F.put('box', 0, 0.42, -0.1, 0.9, 0.32, 0.04, 0x2f5a3a, { rx: -0.5 }); }, { sides: ['n'], off: 0.3 });   // 塞納河邊的舊書攤
            if (b.dist < 9) R.curb(b, 5.5, (F, i, face) => {
              if (face !== ls) { if (R.rnd() < 0.3) { F.put('cyl8', 0, 0, 0, 0.36, 0.9, 0.36, 0x2f5a3a); F.face(0, 0.2, 0.3, 0.5, 0xefe6d2, 0.18); F.put('dome8', 0, 0.9, 0, 0.42, 0.26, 0.42, 0x2f5a3a); } return; }   // 莫里斯廣告柱
              if (i !== 1 || metro++) return;                                                                         // 地鐵口：綠色鐵欄、兩根彎燈柱、黃招牌
              [-0.55, 0.55].forEach((x) => { F.box(x, 0, 0.05, 0.8, 0.32, 0x2f5a3a); F.put('cyl', x, 0, 0.35, 0.05, 1.3, 0.05, 0x2f5a3a); F.bulb(x, 1.35, 0.35, 0.08); });
              F.box(0, -0.4, 1.1, 0.05, 0.32, 0x2f5a3a); F.sign(0, 1.05, 0.9, 0.14, 0xf5d36a, 0.3, 0.03); F.box(0, 0, 0.9, 0.7, 0.03, 0x3a3a3e, { y: 0.02 });
            });
          },
        });
        R.parked(0.4, (F) => { car(F, R.pick([0x9aa0a8, 0x7fb8b0, 0xe8dcc0, 0xb8322c, 0x3a4a6a]), 'car'); F.put('barrel', -0.05, 0.46, -0.05, 0.56, 0.12, 0.46, 0x3a4350); });
        R.river = { rz0, rz1, road, P };                       // 塞納河在 terrain(R) 裡蓋（它一路流出城市，接到外面的鄉間）
      },
      // 自然地形：塞納河流出城市、兩岸石砌河堤和橋，接著一路是平緩起伏的鄉間（一塊塊麥田、草地、樹籬和一排排白楊），左後方蒙馬特山丘
      terrain(R) {
        const N = R.noise, D0 = R.D0, { rz0, rz1, road, P } = R.river, rm = (rz0 + rz1) / 2, rw = (rz1 - rz0) / 2 - 0.6, L = R.L;
        R.wild({
          h: (x, z, d) => { const e = d - D0, bank = R.sstep(rw + 0.8, rw + 7, Math.abs(z - rm)); return bank * (R.sstep(8, 70, e) * 9 * N(x / 45, z / 45, 2) + R.sstep(2, 20, e) * 0.9 * N(x / 9, z / 9, 1)); },
          color: (x, z, h, d, ny) => {
            if (Math.abs(z - rm) < rw + 2) return [0x8fae6a, 'plant'];
            const k = cell(x + 4 * N(x / 20, z / 20, 1), z, 9, 7) % 7;
            return [[0xd2c77e, 0x9ab86e, 0xb9c670, 0xe0cf8e, 0x88ad62, 0xa7bf74, 0xc8b777][k], 'plant'];
          },
        });
        // 河：一段一段的水面（高度跟著地形抬），城市附近兩岸石砌河堤，每條大道一座橋
        for (let x = -360; x < 360; x += 10) R.waterAt(R.cx + x + 5, rm, 10.2, rw * 2, R.Y + R.lift(R.dist(R.cx + x + 5, rm)) + 0.07);
        const q0 = L.x0 - D0 - 18, q1 = L.x1 + D0 + 18;
        [rz0 + 0.3, rz1 - 0.3].forEach((z) => R.box((q0 + q1) / 2, z, q1 - q0, 0.6, 0.34, 0xcfc6b4, {}));
        (R.lines ? R.lines.xs : []).forEach((x, i) => { if (i % 3 || x < q0 + 2 || x > q1 - 2) return; R.box(x, rm, road, P - 0.4, 0.14, 0x8a8580, { dy: 0.2 }); R.box(x - road / 2, rm, 0.15, P - 0.4, 0.5, 0xcfc6b4, { dy: 0.2 }); R.box(x + road / 2, rm, 0.15, P - 0.4, 0.5, 0xcfc6b4, { dy: 0.2 }); });
        // 河岸外面：一排排白楊；鄉間：樹籬邊的圓樹
        for (let x = -300; x < 300; x += R.rr(3, 5)) { const xx = R.cx + x; if (xx > q0 && xx < q1) continue; [rz0 - 1.4, rz1 + 1.4].forEach((z) => { if (R.dist(xx, z) > D0 + 1) R.tree(xx, z, 'cypress', R.rr(1.0, 1.4), { y: R.hAt(xx, z) - 0.1 }); }); }
        R.wildScatter(220, 1, 70, (x, z, y) => R.tree(x, z, R.rnd() < 0.7 ? 'round' : 'plane', R.rr(1.0, 1.6), { y: y - 0.15 }), { bias: true, ok: (x, z) => Math.abs(z - rm) > rw + 3 && N(x / 14, z / 14, 1) > 0.5 });
        // 蒙馬特：左後方的小山＋白色圓頂教堂
        const [mx, mz] = R.polar(170, 120); R.hill(mx, mz, 30, 12, 26, 0x86a06a, { b: 'far' });
        R.building(mx, mz, 6, 4, 3, { y: Math.max(R.Y + 11.2, R.hAt(mx, mz) - 0.3), wall: 0xf4f1ea, roof: 'dome', roofC: 0xf4f1ea, win: false });
      },
    },
    {
      id: 'newyork', name: '紐約', country: '美國', tz: 'America/New_York', accent: '#e0a31a',
      ground: { top: 0x7fac5e, kerb: 0xa9a9a4, land: 0x7c828c }, sky: { tint: '#c9d2e0', k: 0.06 },
      trees: ['round', 'round', 'autumn'], flowers: null, lit: 0.62,
      weather: { clear: 3, cloudy: 3, rain: 2, snow: 1, fog: 0.5 },
      build(k, S) {
        // 帝國大廈：一層一層往上收、頂端尖塔與燈
        const [ex, ez] = k.view(10.7, 10.2), n = k.node(ex, ez, k.Y + 0.12, 0); k.reserve(ex, ez, 2.6);
        const STONE = 0xcfc8b8;
        tower(k, n, 2.8, 2.6, 2.6, STONE); tower(k, n, 2.1, 1.9, 3.6, STONE, 0, 0, 2.6); tower(k, n, 1.5, 1.4, 2.2, STONE, 0, 0, 6.2);
        k.box(n, 0.9, 0.9, 0.9, STONE, 0, 8.4, 0); k.cyl(n, 0.22, 0.4, 0.7, 0xb8b0a0, 0, 9.3, 0, 8);
        k.cyl(n, 0.03, 0.08, 1.6, 0x9a9a9a, 0, 10.0, 0, 6); k.bulb(n, 0.1, 0, 11.6, 0, 0xff5a5a, 0x7a3a3a);
        k.bulb(n, 0.36, 0, 8.85, 0, 0xfff1b0, 0xdcd4c2).scale.set(1.35, 1.2, 1.35);
        // 院子：熱狗餐車＋紅色消防栓
        const [yx, yz] = S.yard, c = k.node(yx, yz, 0, -Math.PI / 2);
        k.rbox(c, 1.5, 0.75, 0.75, 0.08, 0xd9dde3, 0, 0.18, 0); k.box(c, 1.5, 0.12, 0.76, 0x3c7fd1, 0, 0.62, 0);
        [-0.55, 0.55].forEach((dx) => { const w = k.cyl(c, 0.18, 0.18, 0.08, 0x2e3138, dx, 0.18, 0.4, 12); w.rotation.x = Math.PI / 2; });
        k.cyl(c, 0.025, 0.025, 1.0, 0x5a5a5a, 0, 0.93, 0, 6);
        const um = new T.Mesh(new T.ConeGeometry(0.9, 0.35, 8, 1, true), new T.MeshToonMaterial({ color: 0xf5c83a, gradientMap: k.grad, side: T.DoubleSide })); um.position.y = 2.05; c.add(um);
        k.obs(yx - 0.45, yz - 0.8, yx + 0.45, yz + 0.8);
        const hx = yx + 1.2, hz = yz + 1.2; k.cyl(k.g, 0.12, 0.14, 0.45, 0xd9453a, hx, 0, hz, 10); k.ball(k.g, 0.12, 0xd9453a, hx, 0.47, hz, 10); k.cyl(k.g, 0.05, 0.05, 0.3, 0xd9453a, hx, 0.26, hz, 8).rotation.z = Math.PI / 2; k.obs(hx - 0.2, hz - 0.2, hx + 0.2, hz + 0.2);
      },
      // 城市地面：棋盤大道（黃色中線）、停著的黃色計程車、旁邊一圈褐石公寓，外面一路是高樓，晚上整片窗戶亮
      // 2026-09-13 兩排街區換成紐約：有門口石階的褐石排屋、正面之字形逃生梯的紅磚公寓（屋頂木水塔）、轉角雜貨店（黃遮陽棚＋DELI 燈牌）、
      //   鑄鐵立柱的 SoHo 閣樓、第二排的裝飾藝術階梯大樓和藍玻璃大樓；小地標：熨斗大樓那樣的三角樓（轉角）、地鐵口（綠色球燈）、清真餐車；
      //   路邊停黃色計程車、消防栓
      surround(R) {
        const blocks = R.grid({ block: 9, road: 3.2, span: 115, roadC: 0x4a4d52, walkC: 0xb9b9b4, lineC: 0xf5c83a, cross: true, lamps: true, fill() {},
          plaza(b) { R.box(b.cx, b.cz, b.w, b.d, 0.04, 0x8fb070, { dy: 0.12, role: 'plant' }); for (let i = 0; i < 5; i++) R.tree(b.x0 + R.rr(0.5, b.w - 0.5), b.z0 + R.rr(0.5, b.d - 0.5), R.rnd() < 0.5 ? 'autumn' : 'round', 0.9, { dy: 0.16 }); },
        });
        const BRICK = [0x9a4a3a, 0xb05a44, 0x8a3f33, 0xa8664f], BROWN = [0x7a4a3a, 0x8a5a44, 0x6b3f33, 0x94634a];
        const tank = (F, x, z, y) => { F.box(x, z, 0.5, 0.5, 0.2, 0x3a3a3e, { y }); F.put('cyl8', x, y + 0.2, z, 0.56, 0.55, 0.56, 0x8a6a4a); F.put('cone', x, y + 0.75, z, 0.62, 0.3, 0.62, 0x3a3a3e); };
        const escape = (F, w, d, h) => { for (let y = 0.7; y < h - 0.2; y += 0.5) { F.box(0, d / 2 + 0.16, w, 0.3, 0.03, 0x2a2a2e, { y }); F.box(0, d / 2 + 0.3, w, 0.02, 0.2, 0x2a2a2e, { y: y + 0.03 }); F.put('box', 0, y - 0.45, d / 2 + 0.2, 0.04, 0.62, 0.04, 0x2a2a2e, { rz: 0.9 }); } };
        let subway = 0, carts = 0;
        R.district(blocks, {
          depth: [2.2, 2.8],
          types: [
            { id: 'brown', w: [2.2, 3.4], h: [1.8, 2.3], wt: 3, maxD: 12, fn(F, t) {                                  // 褐石排屋：幾戶一排、門口石階、上面一條簷口
              const n = Math.max(2, Math.round(t.w / 1.1)), uw = t.w / n, d = t.d * 0.9;
              for (let i = 0; i < n; i++) {
                const x = -t.w / 2 + uw * (i + 0.5), h = t.h + (i % 2) * 0.12, c = BROWN[(i + (t.w * 10 | 0)) % 4];
                F.body(uw - 0.02, d, h, c, { x, cw: 0.36, ch: 0.5, wy: 0.5, wh: h - 0.6, sides: false }); F.box(x, 0, uw + 0.04, d + 0.08, 0.12, 0x4a3a30, { y: h });
                if (t.lod > 1) { F.box(x + uw * 0.25, d / 2 + 0.12, 0.3, 0.24, 0.3, 0x6b5a4a); F.box(x + uw * 0.25, d / 2 + 0.3, 0.3, 0.14, 0.15, 0x6b5a4a); F.face(x + uw * 0.25, 0.3, 0.24, 0.42, 0x3a2a24, d / 2); }
              }
            } },
            { id: 'walkup', w: [2.0, 2.8], h: [2.6, 3.5], wt: 2.2, fn(F, t) {                                         // 紅磚公寓：逃生梯、屋頂水塔
              const w = t.w - 0.04, d = t.d * 0.92;
              F.body(w, d, t.h, R.pick(BRICK), { cw: 0.42, ch: 0.5 }); F.roof('parapet', w, d, t.h, 0x6b3f33, { inner: 0x4a4a4e });
              escape(F, w * 0.5, d, t.h); if (R.rnd() < 0.7) tank(F, -w * 0.25, -d * 0.15, t.h + 0.24);
            } },
            { id: 'bodega', w: [1.8, 2.4], h: [2.0, 2.6], wt: 0.3, corner: 12, land: 1.5, fn(F, t) {                   // 轉角雜貨店
              const w = t.w - 0.04, d = t.d * 0.92;
              F.body(w, d, t.h, R.pick(BRICK), { cw: 0.42, ch: 0.5, wy: 0.75, wh: t.h - 0.85 }); F.roof('parapet', w, d, t.h, 0x6b3f33, { inner: 0x4a4a4e });
              F.face(0, 0, w, 0.62, 0x2e2e33, d / 2); F.win(0, 0.08, w * 0.7, 0.4, 0.5, 0.4, d / 2 + 0.01); F.awning(0, 0.66, w * 0.95, R.pick([0xf5c83a, 0xd9453a, 0x2f8a4a]), null, 0.45, d / 2);
              F.sign(0, 0.8, w * 0.5, 0.16, R.pick([0xff5a5a, 0x9fe0e8]), d / 2); F.box(0.4, d / 2 + 0.3, 0.3, 0.2, 0.3, 0x6a8a3a);
            } },
            { id: 'castiron', w: [2.4, 3.2], h: [2.3, 2.9], wt: 1, minD: 6, fn(F, t) {                                // 鑄鐵閣樓：淺灰、高窗、白色立柱
              const w = t.w - 0.04, d = t.d * 0.92, c = R.pick([0xd9d4c8, 0xc9ced4, 0xe6dccb]);
              F.body(w, d, t.h, c, { cw: 0.5, ch: 0.62 }); F.box(0, 0, w + 0.1, d + 0.1, 0.14, 0xb9b3a6, { y: t.h });
              for (let x = -w / 2 + 0.05; x <= w / 2; x += w / 4) F.face(x, 0, 0.08, t.h, 0xf4f1ea, d / 2 + 0.01); F.face(0, 0, w, 0.5, 0x3a3a3e, d / 2);
              if (R.rnd() < 0.6) tank(F, w * 0.2, 0, t.h + 0.14);
            } },
            { id: 'deco', w: [2.8, 3.6], h: [5.0, 9.0], wt: 1, minD: 10, fn(F, t) {                                  // 裝飾藝術：三段往內收、小尖塔
              const w = t.w - 0.1, d = t.d, c = R.pick([0xd9d2c2, 0xcdb89f, 0xb9b3a6]), h1 = t.h * 0.55, h2 = t.h * 0.3;
              F.body(w, d, h1, c, { cw: 0.34, ch: 0.5 }); F.body(w * 0.72, d * 0.72, h2, c, { y: h1, cw: 0.34, ch: 0.5 }); F.body(w * 0.45, d * 0.45, t.h * 0.15, c, { y: h1 + h2, cw: 0.34, ch: 0.5 });
              F.put('pyr', 0, t.h, 0, w * 0.4, 0.9, d * 0.4, 0xb9b3a6); F.put('cyl', 0, t.h + 0.9, 0, 0.05, 0.7, 0.05, 0x9a9a9a);
            } },
            { id: 'glass', w: [2.6, 3.4], h: [5.0, 9.0], wt: 0.8, minD: 10, fn(F, t) {                                // 藍玻璃大樓
              const w = t.w - 0.2, d = t.d * 0.95;
              F.body(w, d, t.h, R.pick([0x7f9ab8, 0x6f8aa8, 0x8fa8c0]), { cw: 0.3, ch: 0.34, wy: 0.1, wh: t.h - 0.2 }); F.roof('flat', w, d, t.h, 0x5a5f68); F.box(0, 0, w * 0.4, d * 0.4, 0.4, 0x9aa0a8, { y: t.h + 0.1 });
            } },
          ],
          icons: [
            { w: 3.4, h: [4.0, 5.5], hMin: 3.2, corner: true, fn(F, t) {                                             // 熨斗大樓：三角柱，尖角朝路口
              const w = t.w, d = t.d, e = t.end || 1, c = 0xd9cbb0;
              const [sx, sz] = e > 0 ? [w, d] : [d, w];
              F.put('wedge', 0, 0, 0, sx, t.h, sz, c, { ol: true, ry: e > 0 ? 0 : -Math.PI / 2 });
              F.put('wedge', 0, t.h, 0, sx + 0.1, 0.18, sz + 0.1, 0xb9ab90, { ry: e > 0 ? 0 : -Math.PI / 2, role: 'roof' });
              F.win(0, 0.5, w * 0.8, t.h - 0.7, 0.3, 0.45, d / 2); F.win(0, 0.5, d * 0.8, t.h - 0.7, 0.3, 0.45, w / 2, e > 0 ? Math.PI / 2 : -Math.PI / 2);
              F.face(0, 0, w * 0.9, 0.5, 0x3a3a3e, d / 2);
            } },
          ],
          street(b) {
            if (b.dist > 10) return;
            const ls = R.landSide(b);
            R.curb(b, 3.6, (F, i, face) => {
              if (face === ls && !subway && i === 1) { subway++; [-0.5, 0.5].forEach((x) => { F.box(x, 0, 0.05, 0.9, 0.34, 0x2f6a3a); F.put('cyl', x, 0, 0.42, 0.06, 0.9, 0.06, 0x2f6a3a); F.bulb(x, 1.0, 0.42, 0.1); }); F.box(0, -0.45, 1.0, 0.05, 0.34, 0x2f6a3a); F.box(0, 0, 0.9, 0.8, 0.03, 0x2a2a2e, { y: 0.02 }); return; }
              if (face === ls && carts < 2 && R.rnd() < 0.3) { carts++; F.box(0, 0.05, 0.9, 0.5, 0.55, 0xc9ced4, { y: 0.12 }); F.sign(0, 0.35, 0.6, 0.18, 0xf5c83a, 0.3); F.put('cyl', 0, 0.67, 0, 0.03, 0.6, 0.03, 0x5a5a5a); F.put('cone', 0, 1.15, 0, 1.1, 0.3, 1.1, R.pick([0xd9453a, 0xf5c83a, 0x3c7fd1])); return; }
              if (R.rnd() < 0.3) { F.put('cyl8', 0, 0, 0, 0.18, 0.34, 0.18, 0xd9453a); F.put('ball', 0, 0.3, 0, 0.18, 0.16, 0.18, 0xd9453a); }
            });
          },
        });
        R.parked(0.55, (F) => (R.rnd() < 0.7 ? car(F, 0xf5c220, 'cab') : car(F, R.pick([0x3a3f48, 0xf2f2f2, 0x6f7a88]), 'car')));
      },
      // 自然地形：城市後面（畫面上方）是一條沿岸公園步道，接著一大片河口的水，對岸是 Palisades 那樣的崖和秋天的樹林；前面兩邊是公園綠地和緩坡
      terrain(R) {
        const N = R.noise, D0 = R.D0;
        const backW = (x, z) => R.sstep(12, -12, (x - R.cx) + (z - R.cz));                 // 1＝底座後面那半圈（有水）
        const outer = (x, z) => 34 + 14 * N(x / 40, z / 40, 2);                             // 水的外緣（離城市外框幾格）
        const wet = (x, z, d, m = 0) => { const e = d - D0; return backW(x, z) > 0.5 && e > 6 + m && e < outer(x, z) - m; };
        R.wild({
          h: (x, z, d) => {
            const e = d - D0, w = backW(x, z), front = R.sstep(6, 50, e) * 5 * N(x / 30, z / 30, 2);
            const o = outer(x, z), back = e < o ? 0 : R.sstep(o, o + 4, e) * (6 + 9 * N(x / 18, z / 18, 2)) + R.sstep(o + 20, o + 90, e) * 14 * N(x / 60, z / 60);
            return w * back + (1 - w) * front;
          },
          color: (x, z, h, d, ny) => {
            const e = d - D0;
            if (h < 0.35) return backW(x, z) > 0.5 && e > 5 ? [0x8f8a7a, 'ground'] : [0x86b060, 'plant'];
            if (ny < 0.65) return [0x6a6158, 'ground'];
            const n = N(x / 9, z / 9, 1);
            return [n < 0.3 ? 0xc9793e : n > 0.75 ? 0xd9a441 : 0x6f9a58, 'plant'];
          },
        });
        // 水面：一格一格鋪（四個角都在水裡才鋪；岸邊的地形會高過水面把邊蓋住）
        const C = 3.5, span = D0 + 80;
        for (let gx = R.L.x0 - span; gx < R.L.x1 + span; gx += C) for (let gz = R.L.z0 - span; gz < R.L.z1 + span; gz += C) {
          const x = gx + C / 2, z = gz + C / 2, d = R.dist(x, z);
          if (d < D0 + 5 || d > D0 + 70) continue;
          if (![[gx, gz], [gx + C, gz], [gx, gz + C], [gx + C, gz + C]].every(([a, b]) => wet(a, b, R.dist(a, b), -0.6))) continue;
          R.waterAt(x, z, C + 0.02, C + 0.02, R.Y + R.lift(d) + 0.08);
        }
        R.wildScatter(360, 0, 75, (x, z, y, d, h) => R.tree(x, z, R.rnd() < 0.55 ? 'autumn' : 'round', R.rr(1.0, 1.8), { y: y - 0.15 }), { bias: true, ok: (x, z, y, d, h) => !wet(x, z, d, -2) && (h > 0.8 || backW(x, z) < 0.5) });
      },
    },
    {
      id: 'reykjavik', name: '雷克雅維克', country: '冰島', tz: 'Atlantic/Reykjavik', accent: '#3fb8a0',
      ground: { top: 0xdfe8ee, kerb: 0x55565c, land: 0x2f5f7a }, sea: { drop: 0.7, color: 0x2f6f8f }, sky: { tint: '#bfe3e6', k: 0.1 },
      trees: ['snowpine'], skipTrees: [1, 3, 5, 8, 10, 12], flowers: null, lit: 0.5,
      weather: { aurora: 3, snow: 3, cloudy: 2, clear: 1, fog: 1 },
      build(k, S) {
        // 哈爾格林姆教堂：兩側一階一階往中間升高的混凝土塔
        const [cx, cz] = k.view(10.7, 10.2), n = k.node(cx, cz, k.Y + 0.12, Math.PI / 4, 0.95); k.reserve(cx, cz, 3.2);
        const CON = k.lit(0xd6d8d9, 0x3a4a5a);
        [[0.4, 1.4], [0.75, 2.4], [1.05, 3.5], [1.3, 4.7], [1.52, 6.0]].forEach(([off, h]) => { [-1, 1].forEach((sd) => k.box(n, 0.34, h, 1.4, CON, sd * (1.9 - off), 0, 0.3)); });
        k.box(n, 0.9, 8.2, 1.5, CON, 0, 0, 0.3); k.cone(n, 0.62, 1.8, CON, 0, 8.2, 0.3, 4).rotation.y = Math.PI / 4;
        k.box(n, 0.03, 0.8, 0.03, 0x5a5a5a, 0, 10.0, 0.3); k.box(n, 0.35, 0.03, 0.03, 0x5a5a5a, 0, 10.5, 0.3);
        const clock = k.bulb(n, 0.18, 0, 6.6, 1.06, 0xfff4d0, 0xf2efe6); clock.scale.set(1, 1, 0.3);
        k.box(n, 3.8, 2.2, 3.4, CON, 0, 0, -1.6); const nave = k.cyl(n, 0.1, 1.8, 1.1, 0x8f9699, 0, 2.2, -1.6, 4); nave.rotation.y = Math.PI / 4; nave.scale.set(1.1, 1, 0.95);
        snowPatches(k, 10);
        // 院子：冒煙的地熱溫泉池（黑色火山石圍一圈）
        const [yx, yz] = S.yard;
        const pool = k.decal(yx, yz, 2.4, 1.8, 0x7fd3d6, 0.85); pool.position.y = 0.03;
        for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; k.ball(k.g, RR(k, 0.14, 0.22), 0x2f3036, yx + Math.cos(a) * 1.25, 0.08, yz + Math.sin(a) * 0.95, 8); }
        k.obs(yx - 1.35, yz - 1.05, yx + 1.35, yz + 1.05);
        const puffs = [0, 1, 2, 3, 4].map((i) => { const m = new T.Mesh(new T.SphereGeometry(0.3, 10, 8), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false })); k.g.add(m); return { m, ph: i / 5, dx: RR(k, -0.6, 0.6), dz: RR(k, -0.4, 0.4) }; });
        k.tick((t) => puffs.forEach((p) => { const u = (t * 0.25 + p.ph) % 1; p.m.position.set(yx + p.dx + u * 0.4, 0.2 + u * 2.2, yz + p.dz); p.m.scale.setScalar(0.6 + u * 1.6); p.m.material.opacity = 0.45 * (1 - u); }));
        // 前面：黑色熔岩石
        for (let i = 0; i < 5; i++) { const m = k.mesh(k.g, new T.DodecahedronGeometry(RR(k, 0.2, 0.36)), 0x2f3036, S.front[0] - 1.2 + i * 0.6, 0.16, S.front[1] + RR(k, -0.25, 0.25), 0.8); m.rotation.set(k.rnd() * 3, k.rnd() * 3, 0); }
        k.obs(S.front[0] - 1.5, S.front[1] - 0.5, S.front[0] + 1.5, S.front[1] + 0.5);
      },
      // 城市地面：黑色熔岩地積著雪、港口（碼頭、小船），海的對面是戴雪的黑山
      // 2026-09-13 兩排街區換成雷克雅維克的房子：彩色波浪鐵皮屋（屋頂各種形狀）、山牆朝街的窄屋、草皮屋頂的老農舍、單斜屋頂的現代屋、
      //   港邊的筒形倉庫、復折屋頂木屋、彩色陽台公寓；小地標：Harpa 那樣的玻璃音樂廳、白牆紅頂小教堂、岸邊的太陽航海者鋼雕、熱狗攤；路上停大腳越野車
      surround(R) {
        R.coast({ out: 15, land: 0x3a3b40, cliff: 0x2a2b30 });
        const HOUSE = [0xd9453a, 0xf5c83a, 0x3c7fd1, 0xf2f2f2, 0x3fae6a, 0xe8873a, 0x7fc4c9, 0xe8687f], ROOF = [0xb03a2e, 0x3a3f48, 0x2f5a7a, 0x3f8a5a, 0xd9453a, 0x5a5b60];
        const door = (F, x, z, c = 0x2e3238) => F.face(x, 0, 0.32, 0.6, c, z);
        let dogs = 0;
        const blocks = R.grid({ block: 8, road: 2.2, span: 60, roadC: 0x5a5b60, walkC: 0x8d8f94, lineC: null, lamps: true, lampC: 0x2e3238, fill() {} });
        R.district(blocks, {
          depth: [2.1, 2.6], gap: 0.45,
          types: [
            { id: 'tin', w: [1.7, 2.4], h: [1.3, 1.8], wt: 3, fn(F, t) {                                           // 波浪鐵皮兩層屋：屋脊沿街、煙囪
              const w = t.w - 0.1, d = t.d * 0.78, c = R.pick(HOUSE);
              F.body(w, d, t.h, c, { z: -0.1, cw: 0.5, ch: 0.55 }); F.roof('gable', w, d, t.h, R.pick(ROOF), { z: -0.1, pitch: 0.55 });
              if (t.lod > 1) { F.box(w * 0.28, -0.25, 0.2, 0.2, d * 0.4, 0x5a5b60, { y: t.h + 0.1 }); door(F, -w * 0.25, d / 2 - 0.1); F.box(-w * 0.25, d / 2 - 0.1 + 0.15, 0.5, 0.3, 0.12, 0x6a6b70); }
            } },
            { id: 'narrow', w: [1.2, 1.6], h: [1.2, 1.7], wt: 2, corner: 1.6, fn(F, t) {                             // 窄窄的、陡陡的山牆朝街
              const w = t.w - 0.15, d = t.d * 0.85, c = R.pick(HOUSE);
              F.body(w, d, t.h, c, { z: -0.05, cw: 0.45, ch: 0.5 }); F.roof('gableEnd', w, d, t.h, R.pick(ROOF), { z: -0.05, pitch: 0.85 });
              F.win(0, t.h + 0.12, 0.3, 0.3, 0.3, 0.3, d / 2 - 0.05 - 0.06); door(F, 0, d / 2 - 0.05, R.pick([0xf2f2f2, 0x2e3238, 0xd9453a]));
            } },
            { id: 'turf', w: [2.0, 2.8], h: [0.7, 0.8], wt: 1.1, land: 1.8, fn(F, t) {                              // 草皮屋頂的老農舍：幾個白色山牆並排
              const n = Math.max(2, Math.round(t.w / 0.95)), uw = (t.w - 0.1) / n, d = t.d * 0.8;
              for (let i = 0; i < n; i++) {
                const x = -t.w / 2 + 0.05 + uw * (i + 0.5), h = 0.6 + (i % 2) * 0.1;
                F.box(x, -0.1, uw - 0.04, d, h, 0x6a625a, { ol: true }); F.put('gable', x, h, -0.1, d + 0.1, uw * 0.75, uw + 0.1, 0x6f8f4a, { ry: Math.PI / 2, role: 'plant', ol: 0.03 });
                F.put('gable', x, h, d / 2 - 0.02, 0.06, uw * 0.62, uw * 0.84, 0xf4f1ea, { ry: Math.PI / 2 }); F.face(x, 0, uw * 0.8, h, 0xf4f1ea, d / 2 - 0.1); F.face(x, 0, 0.22, 0.45, 0x5a3a26, d / 2 - 0.09);
              }
            } },
            { id: 'shed', w: [2.0, 2.8], h: [1.0, 1.5], wt: 1.2, fn(F, t) {                                         // 現代屋：單斜屋頂、木頭直條、大玻璃
              const w = t.w - 0.2, d = t.d * 0.8, c = R.pick([0xf2f2f2, 0x3a3b40, 0x8d8f94]);
              F.body(w, d, t.h, c, { z: -0.1, cw: 0.9, ch: 0.7, wy: 0.15 }); F.roof('shed', w, d, t.h, 0x3a3b40, { z: -0.1, pitch: 0.28 });
              F.face(w * 0.32, 0, w * 0.26, t.h, 0xa0714a, d / 2 - 0.1);
            } },
            { id: 'warehouse', w: [2.6, 3.6], h: [1.0, 1.3], wt: 0.6, faces: { n: 6, s: 0.4 }, land: 0.5, fn(F, t) {  // 港邊倉庫：筒形鐵皮屋頂、大門、紅鏽
              const w = t.w - 0.1, d = t.d * 0.9, c = R.pick([0xb0553a, 0x8d8f94, 0x5f7f8f]);
              F.body(w, d, t.h, c, { cw: 0.7, ch: 0.4, wy: t.h * 0.6, wh: t.h * 0.3 }); F.roof('barrel', w, d, t.h, 0x9a9ca0, { pitch: 0.35 });
              F.face(-w * 0.2, 0, 0.9, t.h * 0.75, 0x3a3b40, d / 2); F.sign(w * 0.25, t.h * 0.55, 0.9, 0.22, 0xf4f1ea, d / 2);
            } },
            { id: 'gambrel', w: [1.8, 2.3], h: [0.9, 1.1], wt: 1.2, fn(F, t) {                                      // 復折屋頂的木屋＋屋頂老虎窗
              const w = t.w - 0.2, d = t.d * 0.75, c = R.pick(HOUSE);
              F.body(w, d, t.h, c, { z: -0.1, cw: 0.5, ch: 0.5 }); F.roof('gambrel', w, d, t.h, R.pick(ROOF), { z: -0.1, pitch: 0.7 });
              if (t.lod > 1) { F.box(0, d * 0.22, 0.5, 0.4, 0.34, c, { y: t.h + 0.08 }); F.roof('gable', 0.5, 0.4, t.h + 0.42, R.pick(ROOF), { z: d * 0.22, pitch: 0.6 }); F.win(0, t.h + 0.12, 0.3, 0.24, 0.3, 0.24, d * 0.22 + 0.2); }
              door(F, w * 0.3, d / 2 - 0.1);
            } },
            { id: 'flats', w: [2.6, 3.4], h: [2.4, 3.4], wt: 1, minD: 7, fn(F, t) {                                  // 公寓：灰白水泥、每層彩色陽台
              const w = t.w - 0.15, d = t.d * 0.9, c = R.pick([0xe3e1dc, 0xcfd1d4]), bc = R.pick([0xf5c83a, 0x3fae6a, 0xd9453a, 0x3c7fd1]);
              F.body(w, d, t.h, c, { cw: 0.5, ch: 0.5 }); F.roof('flat', w, d, t.h, 0x5a5b60);
              for (let y = 0.55; y < t.h - 0.3; y += 0.62) [-w / 4, w / 4].forEach((x) => F.balcony(x, y, w * 0.36, 0xe3e1dc, bc, 0.3, d / 2));
            } },
          ],
          icons: [
            { w: 5.2, h: [2.6, 3.4], hMin: 2.2, ok: (b) => b.z1 < R.L.z0, fn(F, t) {                                  // Harpa：深色玻璃量體、斜屋頂、晚上亮起來的彩色玻璃格
              const w = t.w - 0.3, d = t.d, h = t.h;
              F.body(w, d, h, 0x3f5566, { cw: 0.32, ch: 0.32 }); F.put('shed', 0, h, 0, w + 0.1, 0.9, d + 0.1, 0x55697a, { ol: 0.03 });
              for (let i = 0; i < 16; i++) F.sign(-w / 2 + 0.2 + R.rr(0, w - 0.4), R.rr(0.2, h - 0.3), R.rr(0.25, 0.5), R.rr(0.2, 0.4), R.pick([0x9fe0e8, 0xf5d36a, 0x8fb8f0, 0xd6b0f0, 0xf4f1ea]), d / 2, 0.03);
              F.face(0, 0, 1.2, 0.5, 0x2a3440, d / 2 + 0.01);
            } },
            { w: 2.6, h: [1.1, 1.3], fn(F, t) {                                                                    // 白牆紅頂小教堂＋尖塔
              const d = t.d * 0.85, w = 1.6, sh = Math.min(t.cap + 0.5, 3.4);
              F.body(w, d, t.h, 0xf4f1ea, { x: -0.3, z: -0.1, cw: 0.5, ch: 0.7 }); F.roof('gableEnd', w, d, t.h, 0xc9402f, { x: -0.3, z: -0.1, pitch: 0.7 });
              F.box(0.85, d / 2 - 0.45, 0.6, 0.6, sh - 1.2, 0xf4f1ea, { ol: true }); F.put('pyr', 0.85, sh - 1.2, d / 2 - 0.45, 0.66, 1.2, 0.66, 0xc9402f, { role: 'roof' });
              F.win(0.85, sh - 1.75, 0.32, 0.3, 0.32, 0.3, d / 2 - 0.15); F.face(0.85, 0, 0.3, 0.55, 0x5a3a26, d / 2 - 0.15);
            } },
          ],
          court(b, c) { for (let i = 0; i < 2; i++) R.patch(c.x0 + R.rr(0, c.x1 - c.x0), c.z0 + R.rr(0, c.z1 - c.z0), R.rr(1, 2.2), R.rr(0.8, 1.6), 0xf4f7fb, 0.15); },
          street(b) {
            R.box(b.cx, b.cz, b.w + 0.8, b.d + 0.8, 0.02, 0x45464c, { dy: 0.12, role: 'ground' });
            if (!dogs && R.landSide(b) === 'w') R.curb(b, 2, (F) => { if (dogs++) return; F.body(1.2, 0.6, 0.75, 0xf2f2f2, { z: -0.1, win: false }); F.face(0, 0.42, 1.2, 0.26, 0xd9453a, 0.2); F.roof('shed', 1.2, 0.6, 0.75, 0xd9453a, { z: -0.1, pitch: 0.4 }); F.sign(0, 0.82, 0.8, 0.14, 0xf5c83a, 0.12); }, { sides: ['w'] });   // 熱狗攤（Bæjarins Beztu）
            else if (b.dist < 9) R.curb(b, 3.4, (F, i) => { if (R.rnd() < 0.45) bench(F, 0x6a5a4a); else if (R.rnd() < 0.3) F.put('ball', 0, 0.02, -0.05, 0.4, 0.3, 0.4, 0xf4f7fb, { role: 'roof' }); });
          },
        });
        R.parked(0.5, (F) => car(F, R.pick([0xd9453a, 0xf2f2f2, 0x3a3b40, 0x3c7fd1, 0x8d8f94]), R.rnd() < 0.4 ? 'jeep' : 'car'));
        // 太陽航海者：岸邊花崗岩台座上的鋼骨船（龍骨＋一根根往上翹的肋骨）
        { const sx = R.L.x0 + 1.5, sz = R.coastZ + 1.1, F = R.frame(sx, sz, 'n', { dy: 0 });
          F.box(0, 0, 3.2, 0.9, 0.18, 0x6a6b70); F.put('box', 0, 0.3, 0, 3.0, 0.06, 0.08, 0xc9ced4, { rz: 0.0 });
          for (let i = 0; i < 7; i++) { const x = -1.3 + i * 0.43, h = 0.35 + Math.abs(i - 3) * 0.12; [-1, 1].forEach((s) => F.put('box', x, 0.3, s * 0.12, 0.05, h, 0.05, 0xc9ced4, { rx: s * 0.45 })); }
          F.put('box', -1.55, 0.3, 0, 0.06, 0.75, 0.06, 0xc9ced4, { rz: 0.5 }); F.put('box', 1.55, 0.3, 0, 0.06, 0.9, 0.06, 0xc9ced4, { rz: -0.45 }); }
        // 港口：碼頭伸進海裡、幾艘小船
        const cz0 = R.coastZ, dropY = R.Y - R.sea.drop;
        [-10, 12, 34].forEach((x) => R.box(x, cz0 - 4, 1.4, 8, 0.75, 0x6a5a4a, { y: dropY - 0.2 }));
        for (let i = 0; i < 7; i++) boat(R, R.rr(-30, 50), cz0 - R.rr(3, 14), R.rr(-0.4, 0.4), R.pick([0xd9453a, 0x3c7fd1, 0xf2f2f2, 0xf5c83a]));
      },
      // 自然地形：陸地是黑色熔岩原（一塊塊青苔、積雪），往外升起戴雪的黑山；海灣裡幾座低矮的小島，對岸是 Esja 那樣的黑山
      terrain(R) {
        const N = R.noise, D0 = R.D0;
        R.wild({
          h: (x, z, d) => { const e = d - D0; return R.sstep(2, 16, e) * 2.4 * N(x / 6, z / 6, 2) + R.sstep(22, 80, e) * 34 * Math.pow(N(x / 48, z / 48, 2), 1.4); },
          seaH: (x, z, d) => { const r = Math.hypot(x - R.cx, z - R.cz); return (N(x / 20 + 5, z / 20, 2) - 0.64) * 22 * R.sstep(40, 55, r) + R.sstep(85, 110, r) * 26 * N(x / 40, z / 40, 2) - 1; },
          color: (x, z, h, d, ny, sea) => {
            if (h > (sea ? 9 : 14) && ny > 0.55) return [0xf4f7fb, 'ground'];
            if (ny < 0.62) return [0x34363d, 'rock'];
            if (sea && h < 0.6) return [0x55565c, 'rock'];
            const n = N(x / 9, z / 9, 1);
            return n < 0.3 ? [0x6f7d52, 'plant'] : n > 0.74 ? [0xe8eef3, 'ground'] : [n < 0.5 ? 0x3f4046 : 0x4a4b50, 'rock'];
          },
        });
        R.wildScatter(60, 1, 20, (x, z, y) => R.put('blob', x, y - 0.3, z, R.rr(0.8, 1.8), R.rr(0.5, 1.0), R.rr(0.8, 1.6), 0x2f3036, { ry: R.rnd() * 3 }), { bias: true });
        for (let i = 0; i < 7; i++) { const [x, z] = R.polar(20 + i * 40, R.rr(150, 200)); R.mountain(x, z, R.rr(30, 50), R.rr(16, 28), 0x3e4048, 0xf4f7fb, 0.35); }
      },
    },
    {
      id: 'sahara', name: '撒哈拉', country: '摩洛哥', tz: 'Africa/Casablanca', accent: '#d9822b',
      ground: { top: 0xe3c28c, kerb: 0xc99a62, land: 0xdcb57c }, sky: { tint: '#f4c98f', k: 0.14 },
      trees: ['palm', 'none', 'palm'], skipTrees: [1, 4, 8, 11], flowers: null, lit: 0.5, waterC: 0x3f9fb0,
      weather: { clear: 6, sand: 3, cloudy: 1 },
      build(k, S) {
        // 土造城堡（卡斯巴）：四角塔、城垛、黑色拱門
        const [cx, cz] = k.view(10.7, 10.2), n = k.node(cx, cz, k.Y, Math.PI / 4, 0.9); k.reserve(cx, cz, 3.4);
        const MUD = 0xc98a55, MUD2 = 0xb77645;
        k.box(n, 3.4, 3.2, 3.0, MUD, 0, 0, 0);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { k.cyl(n, 0.5, 0.72, 5.2, MUD2, sx * 1.7, 0, sz * 1.5, 4).rotation.y = Math.PI / 4; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.box(n, 0.22, 0.3, 0.22, MUD2, sx * 1.7 + Math.cos(a) * 0.38, 5.2, sz * 1.5 + Math.sin(a) * 0.38); } });
        for (let i = -3; i <= 3; i++) k.box(n, 0.26, 0.32, 0.26, MUD, i * 0.45, 3.2, 1.38);
        k.box(n, 0.8, 1.3, 0.05, 0x3a2a20, 0, 0, 1.52); const arch = k.cyl(n, 0.4, 0.4, 0.05, 0x3a2a20, 0, 1.3, 1.52, 16); arch.rotation.x = Math.PI / 2; arch.position.y = 1.3;
        [[-0.9, 2.2], [0.9, 2.2], [0, 4.2]].forEach(([x, y]) => { const w = new T.Mesh(new T.PlaneGeometry(0.3, 0.45), k.glow(0x4a3526, 0xffc070)); w.position.set(x, y, 1.52); n.add(w); });
        // 底座上的沙紋
        for (let i = 0; i < 16 * Math.max(1, ((k.land.x1 - k.land.x0) * (k.land.z1 - k.land.z0)) / 616); i++) { const [x, z] = k.rndOnLand(0.5); if (!k.clear(x, z)) continue; k.decal(x, z, RR(k, 0.8, 1.8), 0.1, 0xd4ad73, 0.05, 0.6); }
        // 院子：一隻坐著的駱駝；前面：小仙人掌和陶罐
        const [yx, yz] = S.yard, c = k.node(yx, yz, 0, -0.5), FUR = 0xc49a62;
        const body = k.ball(c, 0.5, FUR, 0, 0.95, 0, 16); body.scale.set(1.5, 0.8, 0.8);
        k.ball(c, 0.32, FUR, -0.1, 1.38, 0, 12); k.cyl(c, 0.11, 0.14, 0.9, FUR, 0.72, 0.9, 0, 8).rotation.z = -0.55;
        const head = k.box(c, 0.42, 0.22, 0.22, FUR, 1.12, 1.55, 0); head.rotation.z = -0.15;
        [[-0.45, -0.22], [-0.45, 0.22], [0.45, -0.22], [0.45, 0.22]].forEach(([x, z]) => k.cyl(c, 0.06, 0.05, 0.7, 0xb3874f, x, 0, z, 6));
        const rug = k.box(c, 0.6, 0.06, 0.82, 0xc2415a, -0.05, 1.3, 0); rug.rotation.z = 0.05;
        k.obs(yx - 1.0, yz - 0.7, yx + 1.1, yz + 0.7);
        const [fx, fz] = S.front; k.tree(fx - 0.9, fz, 'cactus', 0.7);
        [[0.4, 0xb8643a], [1.0, 0x9a5230]].forEach(([dx, c2]) => { k.ball(k.g, 0.26, c2, fx + dx, 0.25, fz + 0.1, 12).scale.set(1, 1.1, 1); k.cyl(k.g, 0.1, 0.14, 0.14, c2, fx + dx, 0.48, fz + 0.1, 10); });
        k.obs(fx + 0.1, fz - 0.2, fx + 1.3, fz + 0.4);
      },
      // 城市地面：沒有路——土城牆圍著一小片土屋聚落、綠洲水池和椰子樹、從大門往外的駱駝足跡，外面沙丘一路滾到地平線
      surround(R) {
        const MUD = [0xc98a55, 0xb77645, 0xd29a64], L = R.L;
        R.walkRing(0xc9a36a, 1.2);
        // 左邊（西）和前面（南）一片土屋，外圍一道有塔的土城牆
        const wx0 = L.x0 - 22, wz0 = L.z0 - 4, wz1 = L.z1 + 18, wx1 = L.x1 - 4;
        // 2026-09-13 土屋換成摩洛哥的在地房型，每棟朝向底座：女兒牆四角尖垛的土屋、中庭種椰子的 riad（綠磁磚腰帶＋拱門）、四角塔的塔樓屋、
        //   白色圓頂的聖人墓、掛地毯的藍門屋、一排彩色布棚的市集攤；小地標：清真寺宣禮塔、拱形城門、東邊沙丘上的柏柏爾帳篷
        const faceLand = (x, z) => (x < L.x0 ? 'e' : x > L.x1 ? 'w' : z < L.z0 ? 's' : 'n');
        const merlons = (F, w, d, h, c) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => F.box(a * (w / 2 - 0.1), b * (d / 2 - 0.1), 0.22, 0.22, 0.3, c, { y: h }));
        const archDoor = (F, x, z, c = 0x3a2a20) => { F.face(x, 0, 0.34, 0.42, c, z); F.put('barrel', x, 0.42, z + 0.02, 0.34, 0.2, 0.03, c); };
        const MTYPES = [
          { id: 'mud', w: [1.6, 2.4], dd: [1.5, 2.2], h: [0.9, 1.5], wt: 3, fn(F, t) { const c = R.pick(MUD); F.body(t.w, t.d, t.h, c, { win: false }); F.roof('parapet', t.w, t.d, t.h, c, { inner: 0xa86a3a }); merlons(F, t.w, t.d, t.h + 0.24, c); archDoor(F, -t.w * 0.2, t.d / 2); F.face(t.w * 0.25, t.h * 0.6, 0.16, 0.2, 0x3a2a20, t.d / 2); } },
          { id: 'riad', w: [2.6, 3.2], dd: [2.6, 3.0], h: [1.2, 1.5], wt: 0.8, fn(F, t) {
            const c = R.pick(MUD), th = 0.55;
            [[0, t.d / 2 - th / 2, t.w, th], [0, -t.d / 2 + th / 2, t.w, th], [-t.w / 2 + th / 2, 0, th, t.d - th * 2], [t.w / 2 - th / 2, 0, th, t.d - th * 2]].forEach(([x, z, w, d]) => { F.box(x, z, w, d, t.h, c, { ol: true }); F.box(x, z, w + 0.04, d + 0.04, 0.12, 0xb77645, { y: t.h }); });
            F.face(0, t.h - 0.3, t.w, 0.1, 0x2f8a6a, t.d / 2); archDoor(F, 0, t.d / 2, 0x2f5a8a); F.box(0, 0, t.w - th * 2, t.d - th * 2, 0.04, 0xe8d8b8, { role: 'ground' });
            const [px, pz] = F.at(0, 0); R.tree(px, pz, R.rnd() < 0.5 ? 'palm' : 'olive', 0.6, { dy: 0.1 });
          } },
          { id: 'tower', w: [2.0, 2.6], dd: [2.0, 2.4], h: [2.0, 2.8], wt: 0.8, minD: 7, fn(F, t) {
            const c = R.pick(MUD); F.body(t.w * 0.8, t.d * 0.8, t.h * 0.85, c, { win: false }); F.roof('flat', t.w * 0.8, t.d * 0.8, t.h * 0.85, 0xa86a3a);
            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { F.put('frustum:0.7', a * t.w * 0.4, 0, b * t.d * 0.4, 0.6, t.h, 0.6, 0xb77645, { ol: true }); F.box(a * t.w * 0.4, b * t.d * 0.4, 0.3, 0.3, 0.2, 0xb77645, { y: t.h }); });
            for (let i = 0; i < 3; i++) F.face(0, t.h * 0.35 + i * 0.3, t.w * 0.5, 0.08, 0xe8c090, t.d * 0.4); F.face(0, 0, 0.4, 0.55, 0x3a2a20, t.d * 0.4);
          } },
          { id: 'koubba', w: [1.3, 1.6], dd: [1.3, 1.6], h: [0.9, 1.1], wt: 0.4, fn(F, t) { F.body(t.w, t.d, t.h, 0xf4f1ea, { win: false }); F.put('cyl8', 0, t.h, 0, t.w * 0.7, 0.2, t.d * 0.7, 0xf4f1ea); F.put('dome8', 0, t.h + 0.2, 0, t.w * 0.75, 0.6, t.d * 0.75, 0xf4f1ea, { role: 'roof' }); archDoor(F, 0, t.d / 2, 0x2f8a6a); } },
          { id: 'rug', w: [1.8, 2.4], dd: [1.6, 2.0], h: [1.1, 1.5], wt: 1, fn(F, t) {
            const c = R.pick(MUD); F.body(t.w, t.d, t.h, c, { win: false }); F.roof('parapet', t.w, t.d, t.h, c, { inner: 0xa86a3a }); F.face(-t.w * 0.25, 0, 0.36, 0.55, 0x2f6ab8, t.d / 2);
            for (let i = 0; i < 2; i++) F.face(t.w * 0.08 + i * 0.4, t.h * 0.3, 0.34, 0.6, R.pick([0xc2415a, 0xe0a31a, 0x2f5a8a, 0x8a3a6a]), t.d / 2 + 0.01);
          } },
          { id: 'souk', w: [2.6, 3.2], dd: [1.2, 1.4], h: [1.0, 1.1], wt: 1.1, fn(F, t) {
            const n = Math.round(t.w / 0.95), sw = t.w / n; F.box(0, -t.d / 2 + 0.2, t.w, 0.4, 1.1, R.pick(MUD), { ol: true });
            for (let i = 0; i < n; i++) { const x = -t.w / 2 + sw * (i + 0.5), [px, pz] = F.at(x, 0.1); const G = R.frame(px, pz, F.ry, { dy: 0 }); stall(G, R.pick([0xc2415a, 0xe0a31a, 0x2f8a6a, 0x3c7fd1, 0xf4f1ea]), [0xe0a31a, 0xc2415a, 0x8a5a3a, 0x3f8a4a], sw - 0.15); }
          } },
        ];
        const spots = [[L.x0 + R.LW * 0.3, L.z1 + 8.5, 3.2], [L.x0 - 5, L.z1 + 4, 2.6]];   // 清真寺、城門先佔位
        R.scatter(500, 3.6, 17, (x, z) => {
          const t = R.pick(MTYPES.filter((m) => (!m.minD || R.dist(x, z) > m.minD) && R.rnd() < m.wt / 3)) || MTYPES[0], w = R.rr(t.w[0], t.w[1]), d = R.rr(t.dd[0], t.dd[1]), r = Math.max(w, d) / 2 + 0.35;
          if (spots.some(([a, b, rr]) => Math.hypot(a - x, b - z) < rr + r)) return; spots.push([x, z, r]);
          R.lot(t, x, z, faceLand(x, z), w, d, { dy: 0 });
        }, { r: 1.2, ok: (x, z) => x < L.x1 - 2 && z > L.z0 - 6 && x > wx0 + 1 && z < wz1 - 1 });
        // 清真寺：方塔（綠磁磚、城垛、頂上小燈籠塔和尖頂）＋綠色四角錐屋頂的禮拜堂
        { const [mx, mz] = [L.x0 + R.LW * 0.3, L.z1 + 8.5], F = R.frame(mx, mz, 'n', { dy: 0 }), th = Math.min(R.hcap(mx, mz) + 0.8, 5.4);
          R.whole(mx - 3, mz - 3, mx + 3, mz + 3, () => {
            F.body(3.2, 2.6, 1.3, 0xd29a64, { x: -0.6, win: false }); F.roof('parapet', 3.2, 2.6, 1.3, 0xd29a64, { x: -0.6, inner: 0xb77645 }); F.put('pyr', -0.6, 1.5, 0, 1.6, 0.7, 1.6, 0x2f8a6a, { role: 'roof' }); archDoor(F, -0.6, 1.3, 0x2f5a3a);
            F.box(1.6, -0.4, 1.0, 1.0, th, 0xd9a570, { ol: true }); for (let i = 0; i < 2; i++) F.face(1.6, th * (0.45 + i * 0.22), 0.6, 0.5, 0x2f8a6a, 0.1);
            merlons(F, 1.0, 1.0, th, 0xd9a570); F.put('box', 1.6, th, -0.4, 0.46, 0.55, 0.46, 0xd9a570); F.put('dome8', 1.6, th + 0.55, -0.4, 0.4, 0.3, 0.4, 0x2f8a6a); F.put('cyl', 1.6, th + 0.8, -0.4, 0.04, 0.4, 0.04, 0xe0a31a); F.bulb(1.6, th + 0.4, -0.12, 0.07);
          }); }
        // 拱形城門：土牆兩座塔夾一道拱，站在往西南的巷口
        { const [gx, gz] = [L.x0 - 5, L.z1 + 4], F = R.frame(gx, gz, 'e', { dy: 0 });
          R.whole(gx - 2.5, gz - 2.5, gx + 2.5, gz + 2.5, () => { [-1, 1].forEach((s) => { F.box(s * 1.1, 0, 0.9, 1.0, 2.4, 0xc08050, { ol: true }); merlons(F, 0.9, 1.0, 2.4, 0xc08050); }); F.box(0, 0, 1.4, 1.0, 0.7, 0xc08050, { y: 1.7 }); F.put('barrel', 0, 1.0, 0.52, 1.3, 0.7, 0.04, 0x3a2a20); F.face(0, 1.9, 1.2, 0.12, 0x2f8a6a, 0.5); }); }
        // 柏柏爾帳篷：綠洲北邊的沙地上，深褐色帳篷＋地毯
        { const [ox0, oz0] = R.edge('e', 0.2, 13); [[-3, -9], [1.5, -10.5], [5.5, -8.5]].forEach(([dx, dz], i) => { const F = R.frame(ox0 + dx, oz0 + dz, 'w', { dy: 0 }); F.put('gable', 0, 0, 0, 1.8, 0.9, 1.6, i % 2 ? 0x4a3a2e : 0x5a4232, { ol: 0.03 }); F.face(0, 0, 0.5, 0.5, 0x2a1e18, 0.8); F.box(0, 1.3, 1.2, 0.8, 0.03, 0xc2415a); }); }
        const wall = (x0, z0, x1, z1) => { const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0); R.put('box', (x0 + x1) / 2, R.Y, (z0 + z1) / 2, 0.5, 1.5, len, 0xc08050, { ry, ol: true }); for (let u = 0.5; u < len; u += 0.9) R.put('box', x0 + (x1 - x0) * u / len, R.Y + 1.5, z0 + (z1 - z0) * u / len, 0.5, 0.3, 0.4, 0xc08050, { ry }); };
        wall(wx0, wz0, wx0, wz1); wall(wx0, wz1, wx1, wz1);
        [[wx0, wz0], [wx0, wz1], [wx1, wz1], [wx0, (wz0 + wz1) / 2]].forEach(([x, z]) => R.put('frustum', x, R.Y, z, 1.8, 3, 1.8, 0xb77645, { ol: true }));
        // 綠洲：大門右邊的水池、一圈椰子樹和草
        const [ox, oz] = R.edge('e', 0.2, 13);
        R.patch(ox, oz, 16, 11, 0x8fae5a, 0.02); R.water(ox - 5, oz - 3, ox + 5, oz + 3, 0.05);
        for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; R.tree(ox + Math.cos(a) * R.rr(6, 8), oz + Math.sin(a) * R.rr(4, 5.5), 'palm', R.rr(0.9, 1.3)); }
        R.scatter(30, 5, 40, (x, z) => R.tree(x, z, 'palm', R.rr(0.8, 1.2)), { ok: (x, z) => x > L.x1 });
        // 駱駝足跡：從大門往東一路延伸
        for (let x = R.L.x1 + 2, i = 0; x < R.L.x1 + 90; x += 0.9, i++) { const z = R.gateZ + Math.sin(x * 0.08) * 3 + (i % 2 ? 0.25 : -0.25); R.flat(x, z, x + 0.3, z + 0.18, 0xc49a62, 0.03, { role: 'sand' }); }
        // 沙丘：越遠越大（城市範圍內的幾座；外面的沙丘海在 terrain）
        R.scatter(90, 12, R.D0 + 4, (x, z, d) => { const s = 0.5 + d / 35; R.hill(x, z, R.rr(5, 9) * s, R.rr(1.6, 3.0) * s, R.rr(4, 7) * s, R.pick([0xd9a560, 0xc58f50, 0xe6b877, 0xcf9858]), { role: 'sand', ry: R.rnd() * 3 }); }, { r: 3, bias: true, ok: (x, z) => !(x < L.x1 && x > wx0 - 6 && z > wz0 - 6 && z < wz1 + 6) && Math.hypot(x - ox, z - oz) > 16 });
      },
      // 自然地形：城市外面零星幾棵椰子樹和乾草叢，接著一道道新月形的沙丘，越遠越高，一路滾到地平線
      terrain(R) {
        const N = R.noise, D0 = R.D0;
        const dune = (x, z) => { const u = (x * 0.8 + z * 0.55) / 11 + 2.4 * N(x / 40, z / 40, 2), r = 1 - Math.abs(Math.sin(u)); return Math.pow(r, 1.8) * (0.55 + 0.8 * N(x / 25 + 5, z / 25, 1)); };
        R.wild({
          h: (x, z, d) => { const e = d - D0; return R.sstep(0, 14, e) * dune(x, z) * Math.min(14, 2.8 + e * 0.2) + R.sstep(0, 10, e) * 0.5 * N(x / 5, z / 5, 1); },
          color: (x, z, h, d, ny, sea, nx, nz) => [ny < 0.97 && nx * 0.8 + nz * 0.55 < 0 ? 0xbb8044 : h > 3 && ny > 0.985 ? 0xf2c98c : 0xe2b374, 'sand'],   // 背風的陡面深、迎風面亮
          jitter: 0.04,
        });
        R.wildScatter(26, 0, 8, (x, z, y) => R.tree(x, z, 'palm', R.rr(0.8, 1.2), { y: y - 0.1 }), { bias: true });
        R.wildScatter(80, 0, 30, (x, z, y) => R.put('blob', x, y - 0.1, z, R.rr(0.4, 0.8), R.rr(0.25, 0.45), R.rr(0.4, 0.8), R.pick([0x9a8a4a, 0x8a7a44]), { role: 'plant' }), { bias: true });
      },
    },
    {
      id: 'santorini', name: '聖托里尼', country: '希臘', tz: 'Europe/Athens', accent: '#2f7fd1',
      ground: { top: 0xece6d8, kerb: 0xf4f1ea, land: 0x3a8fc9 }, sea: { drop: 4.5, color: 0x2f7fb8 }, sky: { tint: '#bcdcf5', k: 0.12 },
      trees: ['olive'], skipTrees: [2, 6, 9], flowers: [0xe0488a, 0xf06aa5, 0xffffff], lit: 0.45,
      weather: { clear: 7, cloudy: 2, rain: 0.5 },
      build(k, S) {
        // 懸崖上的藍頂教堂＋風車（放在大螢幕右邊的縫）
        const [cx, cz] = k.view(10.7, 10.2), n = k.node(cx, cz, k.Y + 0.12, Math.PI / 4, 1.5); k.reserve(cx, cz, 3.4);
        k.box(n, 2.0, 1.6, 2.0, 0xfbfaf6, 0, 0, 0); const dm = k.mesh(n, new T.SphereGeometry(0.9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0x2a62b8, 0, 1.6, 0, 1.8);
        k.box(n, 0.06, 0.6, 0.06, 0xfbfaf6, 0, 2.45, 0); k.box(n, 0.3, 0.06, 0.06, 0xfbfaf6, 0, 2.85, 0);
        k.box(n, 0.6, 1.0, 0.05, 0x2a62b8, 0, 0, 1.01); k.box(n, 0.9, 0.9, 0.4, 0xfbfaf6, 0.7, 1.6, -0.6); k.bulb(n, 0.1, 0.7, 2.1, -0.6, 0xffd27a, 0xb08a3a);
        const mill = k.node(-1.6, -1.4, 0, 0, 1, n); k.cyl(mill, 0.5, 0.62, 2.6, 0xfbfaf6, 0, 0, 0, 12); k.cone(mill, 0.62, 0.6, 0x8a5a3a, 0, 2.6, 0, 12);
        const blades = new T.Group(); blades.position.set(0, 2.4, 0.66); mill.add(blades);
        for (let i = 0; i < 4; i++) { const b = k.box(blades, 0.1, 1.6, 0.02, 0x8a5a3a, 0, 0, 0); b.rotation.z = i * Math.PI / 2; }
        k.tick((t) => (blades.rotation.z = t * 0.8));
        // 海上的火山島（Nea Kameni）
        const [ix, iz] = k.view(-8, 60), isl = k.node(ix, iz, k.Y - 4.6, 0, 3);
        k.cyl(isl, 2.6, 3.6, 2.2, 0x6a5a50, 0, 0, 0, 9); k.cyl(isl, 1.2, 2.6, 1.2, 0x5a4a44, 0, 2.2, 0, 9);
        // 院子：藍頂小教堂；前面：九重葛花牆
        const [yx, yz] = S.yard, c = k.node(yx, yz, 0, -Math.PI / 2);
        k.box(c, 1.3, 1.1, 1.3, 0xfbfaf6, 0, 0, 0); k.mesh(c, new T.SphereGeometry(0.62, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0x2a62b8, 0, 1.1, 0, 1.2);
        k.box(c, 0.05, 0.45, 0.05, 0xfbfaf6, 0, 1.7, 0); k.box(c, 0.25, 0.05, 0.05, 0xfbfaf6, 0, 1.95, 0);
        k.box(c, 0.44, 0.7, 0.05, 0x2a62b8, 0, 0, 0.66);
        k.obs(yx - 0.75, yz - 0.75, yx + 0.75, yz + 0.75);
        const [fx, fz] = S.front; k.box(k.g, 2.6, 0.7, 0.35, 0xfbfaf6, fx, 0, fz);
        for (let i = 0; i < 14; i++) k.ball(k.g, RR(k, 0.14, 0.24), [0xe0488a, 0xf06aa5, 0x5a9a58][i % 3], fx - 1.2 + (i % 7) * 0.4, 0.75 + (i > 6 ? 0.18 : 0), fz + RR(k, -0.1, 0.1), 8);
        k.obs(fx - 1.35, fz - 0.25, fx + 1.35, fz + 0.25);
      },
      // 城市地面：底座在火山口的崖邊——白色小巷、方塊白屋和藍頂，崖面一層層白屋往海裡降；海對面是一整圈火山口懸崖
      surround(R) {
        const cz0 = R.coast({ out: 12, land: 0xece6d8, cliff: 0xa7856a }), drop = R.sea.drop, L = R.L;
        // 2026-09-13 兩排街區換成聖托里尼：藍門藍窗板的白方塊屋、筒形拱頂的洞穴屋、兩層錯落＋外樓梯的屋子、藍圓頂小教堂（鐘牆）、
        //   屋頂棚架爬滿九重葛的小酒館、伊亞那種赭紅粉黃的彩色屋；小地標：三層鐘樓的教堂、白色風車；巷子裡有驢子、九重葛、藍長凳
        const blocks = R.grid({ block: 6, road: 1.5, span: 60, roadC: 0xe6e0d2, walkC: 0xf1ece2, lineC: null, lamps: false, fill() {} });
        const WHITE = [0xfbfaf6, 0xefeae0, 0xe9e3d6], BLUE = 0x2a62b8;
        const bougain = (F, x, y, z, s = 1) => F.put('blob', x, y, z, 0.6 * s, 0.5 * s, 0.4 * s, R.pick([0xd9408a, 0xe0488a, 0xf06aa5]), { role: 'plant' });
        R.district(blocks, {
          depth: [1.4, 1.9],
          types: [
            { id: 'cube', w: [1.1, 1.6], h: [0.8, 1.3], wt: 3, fn(F, t) {                                               // 白方塊屋：圓潤女兒牆、藍門、藍窗板
              const w = t.w - 0.04, d = t.d * 0.95, c = R.pick(WHITE);
              F.body(w, d, t.h, c, { win: false }); F.roof('parapet', w, d, t.h, c, { inner: 0xece6d8 });
              F.face(-w * 0.22, 0, 0.3, 0.55, R.pick([BLUE, 0x3fa0c9, 0x2f8a8a]), d / 2); F.face(w * 0.22, t.h * 0.45, 0.28, 0.28, BLUE, d / 2);
              if (R.rnd() < 0.35) bougain(F, w * 0.4, 0, d / 2 + 0.1);
            } },
            { id: 'cave', w: [1.4, 2.0], h: [0.7, 0.85], wt: 1.6, fn(F, t) {                                          // 洞穴屋：筒形拱頂、拱門
              const w = t.w - 0.04, d = t.d * 0.95, c = R.pick(WHITE);
              F.body(w, d, t.h, c, { win: false }); F.put('barrel', 0, t.h, 0, d, w * 0.35, w, c, { ry: Math.PI / 2, role: 'roof', ol: 0.03 });
              F.face(0, 0, 0.32, 0.5, BLUE, d / 2); F.put('barrel', 0, 0.5, d / 2 + 0.03, 0.32, 0.16, 0.02, BLUE);
            } },
            { id: 'stepped', w: [1.6, 2.2], h: [1.3, 1.6], wt: 1.3, fn(F, t) {                                         // 錯落兩層＋外樓梯＋欄杆
              const w = t.w - 0.04, d = t.d * 0.95, c = R.pick(WHITE), h1 = t.h * 0.55;
              F.body(w, d, h1, c, { win: false }); F.body(w * 0.55, d * 0.7, t.h - h1, c, { x: -w * 0.2, z: -d * 0.12, y: h1, win: false }); F.roof('parapet', w * 0.55, d * 0.7, t.h, c, { x: -w * 0.2, z: -d * 0.12, inner: 0xece6d8 });
              F.box(w * 0.3, d * 0.3, w * 0.4, 0.04, 0.2, c, { y: h1 }); F.put('box', w * 0.3, 0, d / 2 + 0.12, 0.28, h1 * 1.15, 0.2, c, { rz: 0.8 });
              F.face(-w * 0.2, h1, 0.26, 0.4, BLUE, d * 0.35 - 0.12 + 0.01); F.face(-w * 0.28, 0, 0.3, 0.5, BLUE, d / 2);
            } },
            { id: 'chapel', w: [1.5, 2.0], h: [0.9, 1.05], wt: 0.6, corner: 3, land: 2, fn(F, t) {                   // 藍圓頂小教堂＋鐘牆
              const w = 1.4, d = t.d * 0.85;
              F.body(w, d, t.h, 0xfbfaf6, { x: -0.1, win: false }); F.put('cyl8', -0.1, t.h, 0, 0.8, 0.22, 0.8, 0xfbfaf6); F.put('dome8', -0.1, t.h + 0.22, 0, 0.9, 0.55, 0.9, BLUE, { role: 'roof' });
              F.box(-0.1, d / 2 - 0.05, 0.7, 0.12, 0.6, 0xfbfaf6, { y: t.h }); [-0.14, 0.14].forEach((x) => F.face(-0.1 + x, t.h + 0.15, 0.14, 0.24, 0x3a3a3e, d / 2 + 0.01)); F.box(-0.1, d / 2 - 0.05, 0.04, 0.04, 0.3, 0xfbfaf6, { y: t.h + 0.6 }); F.box(-0.1, d / 2 - 0.05, 0.18, 0.04, 0.04, 0xfbfaf6, { y: t.h + 0.78 });
              F.face(-0.1, 0, 0.3, 0.52, BLUE, d / 2);
            } },
            { id: 'taverna', w: [1.8, 2.4], h: [0.8, 0.95], wt: 0.45, land: 1.4, fn(F, t) {                            // 小酒館：屋頂棚架、九重葛、藍桌椅
              const w = t.w - 0.04, d = t.d * 0.95, c = R.pick(WHITE);
              F.body(w, d, t.h, c, { cw: 0.6, ch: 0.5, wy: 0.12, wh: 0.45 }); F.roof('parapet', w, d, t.h, c, { inner: 0xd9c9a8 });
              [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => F.box(a * (w / 2 - 0.15), b * (d / 2 - 0.15), 0.06, 0.06, 0.7, 0x8a6a4a, { y: t.h }));
              [-0.3, 0, 0.3].forEach((z) => F.box(0, z * d, w - 0.2, 0.05, 0.05, 0x8a6a4a, { y: t.h + 0.7 })); bougain(F, -w * 0.3, t.h + 0.45, d * 0.2, 1.2);
              if (t.lod > 1) [-0.35, 0.35].forEach((x) => { F.put('cyl8', x, t.h + 0.24, 0, 0.3, 0.3, 0.3, BLUE); });
            } },
            { id: 'pastel', w: [1.3, 1.8], h: [0.9, 1.3], wt: 2, fn(F, t) {                                          // 伊亞的彩色屋：白色壓頂
              const w = t.w - 0.04, d = t.d * 0.95;
              F.body(w, d, t.h, R.pick([0xd98a5a, 0xe8b86a, 0xe8a0a8, 0xc9603a, 0xf2d488]), { cw: 0.5, ch: 0.5 }); F.roof('parapet', w, d, t.h, 0xfbfaf6, { inner: 0xece6d8 });
              F.face(0, 0, 0.3, 0.52, R.pick([BLUE, 0x2f8a6a, 0xfbfaf6]), d / 2);
            } },
          ],
          icons: [
            { w: 2.6, h: [1.0, 1.1], fn(F, t) {                                                                    // 三層鐘樓的教堂＋藍圓頂
              const d = t.d * 0.85, bh = Math.min(t.cap + 0.8, 3.0);
              F.body(1.6, d, t.h, 0xfbfaf6, { x: -0.4, win: false }); F.put('cyl8', -0.4, t.h, 0, 1.0, 0.25, 1.0, 0xfbfaf6); F.put('dome8', -0.4, t.h + 0.25, 0, 1.1, 0.7, 1.1, BLUE, { role: 'roof' });
              let y = 0; [[0.8, bh * 0.45], [0.64, bh * 0.3], [0.5, bh * 0.25]].forEach(([s, h], i) => { F.box(0.8, d / 2 - 0.45, s, s, h, 0xfbfaf6, { y, ol: true }); if (i) F.face(0.8, y + h * 0.3, s * 0.4, h * 0.5, 0x3a3a3e, d / 2 - 0.45 + s / 2); y += h; });
              F.put('dome8', 0.8, y, d / 2 - 0.45, 0.5, 0.35, 0.5, BLUE); F.box(0.8, d / 2 - 0.45, 0.04, 0.04, 0.35, 0xfbfaf6, { y: y + 0.3 }); F.face(-0.4, 0, 0.36, 0.6, BLUE, d / 2);
            } },
            { w: 2.0, h: [1.6, 1.9], fn(F, t) {                                                                    // 白色風車：茅草尖頂、四片帆
              F.put('cyl8', 0, 0, 0, 1.2, t.h, 1.2, 0xfbfaf6, { ol: true }); F.put('cone12', 0, t.h, 0, 1.3, 0.6, 1.3, 0x8a6a4a, { role: 'roof' });
              for (let i = 0; i < 4; i++) F.put('box', 0, t.h - 0.1, 0.68, 0.1, 1.5, 0.03, 0x8a6a4a, { rz: i * Math.PI / 2 + 0.3 });
              F.face(0, 0, 0.3, 0.5, 0x6a4a34, 0.6);
            } },
          ],
          street(b) {
            if (b.dist < 12) R.curb(b, 2.6, (F) => {
              const r = R.rnd();
              if (r < 0.12) { F.box(0, 0, 0.55, 0.22, 0.26, 0x9a948c, { y: 0.2 }); F.box(0.28, 0, 0.2, 0.14, 0.18, 0x9a948c, { y: 0.38 }); [-0.2, 0.2].forEach((x) => F.box(x, 0, 0.06, 0.06, 0.2, 0x7a746c)); }   // 驢子
              else if (r < 0.35) bougain(F, 0, 0, 0, 0.9); else if (r < 0.45) bench(F, BLUE, 0xfbfaf6); else if (r < 0.6) F.put('cyl8', 0, 0, 0, 0.22, 0.3, 0.22, 0xc9603a);
            });
          },
          court(b, c) { if (R.rnd() < 0.5) R.tree((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, 'olive', 0.6, { dy: 0.12 }); },
        });
        // 崖面：一層層往海裡降的白屋（每層低 0.9、往海推 1.4）
        for (let x = L.x0 - 50; x < L.x1 + 50; x += R.rr(1.4, 2.0)) {
          const steps = 2 + ((R.rnd() * 3) | 0);
          for (let s = 0; s < steps; s++) {
            const z = cz0 - 0.8 - s * 1.4, top = R.Y - 0.9 * (s + 1);
            R.put('box', x, R.Y - drop - 0.3, z, 1.8, top - (R.Y - drop - 0.3), 1.5, 0xa7856a, {});
            if (R.rnd() < 0.8) { R.building(x, z, R.rr(1.0, 1.5), 1.1, R.rr(0.7, 1.0), { y: top, wall: 0xfbfaf6, ...(R.rnd() < 0.2 ? { roof: 'dome', roofC: 0x2a62b8 } : { roof: 'flat', roofC: 0xf4f1ea }), ol: true, cw: 0.6 }); }
          }
        }
        R.foam(-600, cz0 - 6.2, 600, cz0 - 5.4, R.Y - drop + 0.04);
      },
      // 自然地形：陸地往外是一層層的葡萄園、乾草坡和橄欖樹，慢慢爬上島中間的山；海那一側是一整圈火山口懸崖（紅褐色一層層的崖、崖頂一條白色村莊）
      terrain(R) {
        const N = R.noise, D0 = R.D0;
        R.wild({
          h: (x, z, d) => { const e = d - D0; return R.sstep(3, 36, e) * (2.5 + 12 * N(x / 35, z / 35, 2)) + R.sstep(40, 110, e) * 14; },
          seaH: (x, z, d) => { const r = Math.hypot(x - R.cx, z - R.cz), n = N(x / 30, z / 30, 2); return -5 + 21 * R.sstep(118 + 20 * n, 132 + 20 * n, r) * (0.8 + 0.4 * N(x / 16, z / 16, 1)); },
          color: (x, z, h, d, ny, sea) => {
            if (sea) { if (ny > 0.7 && h > 9) return [0xf4f1ea, 'roof']; return [[0x9a6f55, 0xa7856a, 0x8a5f4a, 0x6a5a50][Math.floor(Math.max(0, h + 5) / 2.4) % 4], 'rock']; }
            if (ny < 0.7) return [0xa7856a, 'rock'];
            if (N(x / 10, z / 10, 1) < 0.3) return [0x9aa878, 'plant'];
            return [Math.floor(h / 0.9) % 2 ? 0xc9b48a : 0xb8a070, 'ground'];
          },
        });
        R.wildScatter(160, 1, 60, (x, z, y) => R.tree(x, z, 'olive', R.rr(1.0, 1.6), { y: y - 0.15 }), { bias: true });
      },
    },
    {
      id: 'alps', name: '采爾馬特', country: '瑞士', tz: 'Europe/Zurich', accent: '#d8413a',
      ground: { top: 0x8cc26b, kerb: 0x9c968c, land: 0x78a85a }, sky: { tint: '#cfe6f5', k: 0.1 },
      trees: ['pine'], flowers: [0xffffff, 0xf5c83a, 0x9a7ee0], lit: 0.5,
      weather: { clear: 4, cloudy: 2, rain: 1, snow: 2, fog: 1 },
      build(k, S) {
        // 馬特洪峰：歪歪的尖四角錐，戴著雪帽（在遠一點的地方，才看起來大）
        const [mx, mz] = k.view(10.2, 13.5), n = k.node(mx, mz, k.Y, 0.2, 1.2); k.reserve(mx, mz, 5);
        const pk = k.cone(n, 3.4, 11, 0x7b7470, 0, 0, 0, 4); pk.rotation.z = 0.08; pk.scale.set(1, 1, 0.85);
        const cap = k.cone(n, 1.65, 5.3, 0xf4f7fb, 0.45, 5.75, 0, 4); cap.rotation.z = 0.08; cap.scale.set(1.02, 1, 0.87);
        // 院子：木屋（白色石頭底、深色木頭、紅色花台）
        const [yx, yz] = S.yard, c = k.node(yx, yz, 0, -Math.PI / 2), WOOD = 0x8a5230;
        k.box(c, 1.8, 0.45, 1.4, 0xe9e6de, 0, 0, 0); k.box(c, 1.8, 0.95, 1.4, WOOD, 0, 0.45, 0);
        [-1, 1].forEach((sd) => { const r = k.box(c, 1.0, 0.08, 1.7, 0x5a3a26, sd * 0.45, 1.62, 0); r.rotation.z = -sd * 0.62; });
        const gable = new T.Shape(); gable.moveTo(-0.9, 0); gable.lineTo(0.9, 0); gable.lineTo(0, 0.62); gable.lineTo(-0.9, 0);
        [0.7, -0.7].forEach((dz) => { const gm = new T.Mesh(new T.ShapeGeometry(gable), new T.MeshToonMaterial({ color: WOOD, gradientMap: k.grad, side: T.DoubleSide })); gm.position.set(0, 1.4, dz); c.add(gm); });
        k.box(c, 1.6, 0.08, 0.3, 0x5a3a26, 0, 1.0, 0.85); for (let i = 0; i < 7; i++) k.ball(c, 0.08, 0xd8413a, -0.7 + i * 0.23, 1.14, 0.9, 8);
        [-0.45, 0.45].forEach((dx) => { const w = new T.Mesh(new T.PlaneGeometry(0.34, 0.34), k.glow(0x4a5160, 0xffcf7a)); w.position.set(dx, 0.85, 0.71); c.add(w); });
        k.obs(yx - 0.8, yz - 1.0, yx + 0.8, yz + 1.0);
        // 前面：一頭乳牛（黑白斑點、牛鈴）
        const [fx, fz] = S.front, cow = k.node(fx, fz, 0, 0.4);
        k.rbox(cow, 1.1, 0.55, 0.55, 0.15, 0xfbfaf6, 0, 0.45, 0); [[-0.2, 0.2], [0.25, -0.1]].forEach(([dx, dy]) => k.box(cow, 0.3, 0.2, 0.57, 0x2e2733, dx, 0.6 + dy, 0));
        k.rbox(cow, 0.36, 0.34, 0.36, 0.08, 0xfbfaf6, 0.68, 0.7, 0); k.box(cow, 0.12, 0.14, 0.3, 0xf7a8c4, 0.88, 0.72, 0);
        [[-0.4, -0.18], [-0.4, 0.18], [0.35, -0.18], [0.35, 0.18]].forEach(([x, z]) => k.cyl(cow, 0.06, 0.06, 0.45, 0xfbfaf6, x, 0, z, 6));
        k.ball(cow, 0.07, 0xd9a93f, 0.6, 0.55, 0, 8);
        k.obs(fx - 0.7, fz - 0.45, fx + 0.8, fz + 0.45);
      },
      // 城市地面：高山草原上的木屋村、碎石小路、一片片松林、大門外面一條鐵道（紅色冰河列車），四周一圈雪山
      surround(R) {
        const L = R.L;
        R.walkRing(0x9c968c, 1.4);
        [[L.x0 - 3.6, L.z0 - 3.6, L.x1 + 3.6, L.z0 - 1.4], [L.x0 - 3.6, L.z1 + 1.4, L.x1 + 3.6, L.z1 + 3.6], [L.x0 - 3.6, L.z0 - 1.4, L.x0 - 1.4, L.z1 + 1.4], [L.x1 + 1.4, L.z0 - 1.4, L.x1 + 3.6, L.z1 + 1.4]].forEach(([a, b, c, d]) => R.flat(a, b, c, d, 0xa39c90, 0.02));
        // 2026-09-13 木屋換成采爾馬特的在地房型（朝向底座）：石頭底座的小木屋（山牆朝街、陽台花台）、三層大木屋（兩層陽台）、
        //   奶油色灰泥＋木頂的旅館（每層陽台、燈牌、旗子）、石盤高腳的穀倉（mazot）、一樓有遮陽棚的店、大玻璃的現代木屋；
        //   小地標：石砌尖塔教堂、纜車站（大輪子＋纜繩＋車廂）；小路上有馬車、電動小車、柴堆、花槽
        const WOODA = [0x8a5230, 0x7a4526, 0x9a6038, 0x6b3f22], ROOFA = [0x5a3a26, 0x6f6a64, 0x4a4540];
        const flowerBox = (F, x, y, w, z) => { F.box(x, z, w, 0.12, 0.08, 0x5a3a26, { y }); F.box(x, z, w * 0.95, 0.1, 0.07, 0xd8413a, { y: y + 0.08 }); };
        const ATYPES = [
          { id: 'chalet', w: [1.6, 2.1], dd: [1.5, 1.9], h: [1.1, 1.4], wt: 3, fn(F, t) {
            const w = t.w, d = t.d, base = 0.4, c = R.pick(WOODA);
            F.body(w, d, base, 0xe9e6de, { win: false }); F.body(w, d, t.h - base, c, { y: base, cw: 0.5, ch: 0.45 }); F.roof('gableEnd', w, d, t.h, R.pick(ROOFA), { pitch: 0.55 });
            F.balcony(0, base + 0.35, w * 0.8, 0x5a3a26, 0x5a3a26, 0.3, d / 2); flowerBox(F, 0, base + 0.63, w * 0.8, d / 2 + 0.3);
          } },
          { id: 'big', w: [2.2, 2.8], dd: [1.9, 2.3], h: [1.8, 2.2], wt: 1.4, minD: 6, fn(F, t) {
            const w = t.w, d = t.d, base = 0.5, c = R.pick(WOODA);
            F.body(w, d, base, 0xe9e6de, { win: false }); F.body(w, d, t.h - base, c, { y: base, cw: 0.5, ch: 0.5 }); F.roof('gableEnd', w, d, t.h, R.pick(ROOFA), { pitch: 0.5 });
            [base + 0.4, base + 0.95].forEach((y) => { F.balcony(0, y, w, 0x5a3a26, 0x5a3a26, 0.32, d / 2); flowerBox(F, 0, y + 0.28, w * 0.9, d / 2 + 0.32); });
            F.box(-w * 0.3, 0, 0.14, 0.14, 0.5, 0xe9e6de, { y: t.h + 0.1 });
          } },
          { id: 'hotel', w: [3.0, 3.6], dd: [2.0, 2.4], h: [2.2, 2.8], wt: 0.8, minD: 7, fn(F, t) {
            const w = t.w, d = t.d, h1 = t.h * 0.55;
            F.body(w, d, h1, 0xefe4c8, { cw: 0.45, ch: 0.45 }); F.body(w, d, t.h - h1, 0x8a5230, { y: h1, cw: 0.45, ch: 0.45 }); F.roof('gable', w, d, t.h, 0x6f6a64, { pitch: 0.45 });
            for (let y = 0.55; y < t.h - 0.2; y += 0.5) F.balcony(0, y, w * 0.9, 0x5a3a26, 0x5a3a26, 0.26, d / 2);
            F.sign(0, 0.2, w * 0.4, 0.18, 0xf5d36a, d / 2 + 0.3); F.put('cyl', w / 2 + 0.2, 0, d / 2, 0.04, 1.6, 0.04, 0xcfc6b0); F.put('box', w / 2 + 0.42, 1.3, d / 2, 0.4, 0.26, 0.02, 0xd8413a);
          } },
          { id: 'mazot', w: [1.0, 1.2], dd: [1.0, 1.2], h: [0.7, 0.8], wt: 1, fn(F, t) {
            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { F.box(a * 0.35, b * 0.35, 0.12, 0.12, 0.34, 0x8a7a6a); F.put('cyl8', a * 0.35, 0.34, b * 0.35, 0.3, 0.06, 0.3, 0x9a948c); });
            F.body(t.w, t.d, t.h, 0x4a2e1c, { y: 0.4, win: false }); F.roof('gableEnd', t.w, t.d, t.h + 0.4, 0x8a847f, { pitch: 0.5 });
          } },
          { id: 'shop', w: [2.0, 2.6], dd: [1.6, 2.0], h: [1.4, 1.7], wt: 1, fn(F, t) {
            const w = t.w, d = t.d, base = 0.7;
            F.body(w, d, base, 0xd9d2c2, { cw: 0.6, ch: 0.45, wy: 0.1, wh: 0.45 }); F.body(w, d, t.h - base, R.pick(WOODA), { y: base, cw: 0.5, ch: 0.45 }); F.roof('gableEnd', w, d, t.h, R.pick(ROOFA), { pitch: 0.5 });
            F.awning(0, 0.62, w * 0.85, R.pick([0xd8413a, 0x2f5a8a, 0x3f7a4a]), 0xf4f1ea, 0.4, d / 2); F.sign(0, 0.8, w * 0.5, 0.14, 0xf4f1ea, d / 2);
          } },
          { id: 'modern', w: [2.2, 2.8], dd: [1.8, 2.2], h: [1.2, 1.5], wt: 0.8, fn(F, t) {
            const w = t.w, d = t.d;
            F.body(w, d, t.h, 0x6b4a35, { cw: 0.9, ch: 0.6, wy: 0.1, wh: t.h - 0.2 }); F.roof('gableEnd', w, d, t.h, 0x4a4540, { pitch: 0.3 }); F.face(0, 0.1, w * 0.7, t.h - 0.3, 0x9fb8c9, d / 2 + 0.005);
          } },
        ];
        const aspots = [];
        const faceA = (x, z) => (x < L.x0 ? 'e' : x > L.x1 ? 'w' : z < L.z0 ? 's' : 'n');
        const takeA = (x, z, r) => { if (aspots.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r)) return false; aspots.push([x, z, r]); return true; };
        // 教堂：底座前面（南）偏西；纜車站：底座後面偏西（纜繩往西北山上去）
        { const cx0 = L.x0 + R.LW * 0.25, cz0 = L.z1 + 7; takeA(cx0, cz0, 3); const F = R.frame(cx0, cz0, 'n', { dy: 0 }), sh = Math.min(R.hcap(cx0, cz0) + 1.5, 5.5);
          R.whole(cx0 - 3, cz0 - 3, cx0 + 3, cz0 + 3, () => {
            F.body(2.0, 3.0, 1.4, 0xd9d2c2, { x: -0.5, z: -0.3, cw: 0.5, ch: 0.8, wy: 0.3 }); F.roof('gableEnd', 2.0, 3.0, 1.4, 0x5a5a5a, { x: -0.5, z: -0.3, pitch: 0.6 });
            F.box(0.9, 0.9, 0.9, 0.9, sh - 1.6, 0xd9d2c2, { ol: true }); F.put('pyr', 0.9, sh - 1.6, 0.9, 0.95, 1.6, 0.95, 0x5a5a5a, { role: 'roof' });
            F.put('cyl8', 0.9, sh - 2.2, 1.36, 0.36, 0.02, 0.36, 0xf4f1ea, { rx: Math.PI / 2 }); F.win(0.9, sh - 2.8, 0.3, 0.3, 0.3, 0.3, 1.35); F.face(-0.5, 0, 0.4, 0.7, 0x5a3a26, 1.2);
          }); }
        { const gx = L.x0 - 6, gz = L.z0 + 2; takeA(gx, gz, 3); const F = R.frame(gx, gz, 'e', { dy: 0 });
          R.whole(gx - 3, gz - 3, gx + 3, gz + 3, () => {
            F.body(2.6, 2.4, 1.5, 0xb9b3a6, { cw: 0.8, ch: 0.5, wy: 0.7, wh: 0.6 }); F.roof('shed', 2.6, 2.4, 1.5, 0x6f6a64, { pitch: 0.25 });
            F.put('cyl8', 0, 1.2, 1.3, 1.4, 0.1, 1.4, 0x3a3f48, { rx: Math.PI / 2 }); F.sign(-0.8, 1.0, 0.8, 0.2, 0xd8413a, 1.2);
            const [ax, az] = F.at(0, -1.2), bx = ax - 7, bz = az - 7, len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az);
            R.put('box', (ax + bx) / 2, R.Y + 2.1, (az + bz) / 2, 0.03, 0.03, len, 0x2e2e33, { ry, rx: -0.22 });
            R.put('box', bx, R.Y, bz, 0.25, 3.8, 0.25, 0x7b7470); R.put('box', bx, R.Y + 3.6, bz, 0.9, 0.12, 0.2, 0x7b7470, { ry });
            const cx1 = ax + (bx - ax) * 0.45, cz1 = az + (bz - az) * 0.45; R.put('box', cx1, R.Y + 2.1 + 0.45 * 7 * 0.32, cz1, 0.02, 0.4, 0.02, 0x2e2e33); R.put('box', cx1, R.Y + 1.4 + 0.45 * 7 * 0.32, cz1, 0.5, 0.45, 0.5, 0xd8413a, { ry, ol: 0.02 });
          }); }
        R.scatter(600, 4.5, 17, (x, z) => {
          const d0 = R.dist(x, z), t = R.pick(ATYPES.filter((m) => (!m.minD || d0 > m.minD) && R.rnd() < m.wt / 3)) || ATYPES[0], w = R.rr(t.w[0], t.w[1]), d = R.rr(t.dd[0], t.dd[1]);
          if (!takeA(x, z, Math.max(w, d) / 2 + 0.5)) return;
          R.lot(t, x, z, faceA(x, z), w, d, { dy: 0 });
          if (d0 < 12 && R.rnd() < 0.45) { const [px, pz] = R.frame(x, z, faceA(x, z)).at(w / 2 + 0.45, 0), G = R.frame(px, pz, faceA(x, z), { dy: 0 }); if (R.rnd() < 0.5) { G.box(0, 0, 0.3, 0.8, 0.5, 0x8a5a3a); G.face(0, 0.02, 0.8, 0.46, 0xc9a070, 0.15, Math.PI / 2); } else planter(G, 0x5a3a26, 0xd8413a); }
        }, { r: 1.8, ok: (x) => Math.abs(x - (L.x1 + 14)) > 3.5 });
        // 馬車、電動小車：停在底座外圈碎石路上
        [[0.3, 's'], [0.75, 'n']].forEach(([u, side], i) => {
          const [x, z] = side === 's' ? [L.x0 + R.LW * u, L.z1 + 2.5] : [L.x0 + R.LW * u, L.z0 - 2.5], F = R.frame(x, z, side, { dy: 0.02 });
          if (i === 0) { F.box(0.55, 0, 0.6, 0.24, 0.3, 0x6b4a2e, { y: 0.35 }); F.box(0.9, 0, 0.18, 0.16, 0.26, 0x6b4a2e, { y: 0.6, ol: 0.02 }); [-1, 1].forEach((s) => F.box(0.55, s * 0.08, 0.06, 0.06, 0.35, 0x4a3020)); F.box(-0.3, 0, 0.8, 0.55, 0.4, 0x2e2e33, { y: 0.22, ol: 0.02 }); F.put('barrel', -0.4, 0.62, 0, 0.5, 0.25, 0.55, 0x2e2e33, { ry: Math.PI / 2 }); [-1, 1].forEach((s) => F.put('cyl8', -0.3, 0.2, s * 0.3, 0.42, 0.04, 0.42, 0xb02a24, { rx: Math.PI / 2 })); }
          else car(F, 0xf4f4f0, 'cart');
        });
        // 松林：一叢一叢
        for (let c = 0; c < 26; c++) { const [x0, z0] = R.polar(R.rr(-180, 180), R.rr(40, 130)); for (let i = 0; i < 18; i++) { const x = x0 + R.rr(-12, 12), z = z0 + R.rr(-12, 12); if (R.free(x, z, 1) && Math.abs(x - (L.x1 + 14)) > 3 && !aspots.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + 0.6)) R.tree(x, z, R.pick(['pine', 'pine', 'snowpine']), R.rr(1.2, 2.2)); } }
        R.scatter(40, 8, 40, (x, z) => R.tree(x, z, 'pine', R.rr(0.9, 1.4)), { r: 1, ok: (x, z) => Math.abs(x - (L.x1 + 14)) > 3 && !aspots.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + 0.6) });
        // 鐵道：大門外面南北向一條（碎石路基、兩條鐵軌、枕木），一列紅色火車
        const RX = L.x1 + 14;
        R.flat(RX - 1.2, -300, RX + 1.2, 300, 0x8a8278, 0.03);
        [-0.45, 0.45].forEach((dx) => R.box(RX + dx, 0, 0.08, 600, 0.08, 0x5a5a5a, { dy: 0.04, dist: 14 }));
        for (let z = R.cz - 60; z < R.cz + 60; z += 0.9) R.box(RX, z, 1.3, 0.18, 0.05, 0x6a4a34, { dy: 0.03 });
        [0, 1, 2].forEach((i) => { const z = R.cz - 8 + i * 3.4; R.put('box', RX, R.Y + 0.25, z, 1.3, 1.3, 3.1, i ? 0xc8342c : 0xb02a24, { ol: true }); R.windows(RX + 0.67, R.Y + 0.85, z, 2.6, 0.4, Math.PI / 2, 0.5, 0.4); R.windows(RX - 0.67, R.Y + 0.85, z, 2.6, 0.4, -Math.PI / 2, 0.5, 0.4); });
        R.rail = RX;
      },
      // 自然地形：城市外面一小段開花的草原，接著松林沿著山坡往上爬，林線以上是灰色岩壁和雪；鐵道沿著谷底一路出去；最外面一圈雪山
      terrain(R) {
        const N = R.noise, D0 = R.D0, RX = R.rail;
        R.wild({
          h: (x, z, d) => { const e = d - D0, vale = R.sstep(2.5, 14, Math.abs(x - RX)); return vale * (R.sstep(3, 26, e) * (4 + 18 * N(x / 30, z / 30, 2)) + R.sstep(16, 70, e) * 30 * N(x / 60 + 7, z / 60, 2)); },
          color: (x, z, h, d, ny) => {
            if (h > 24 && ny > 0.5) return [0xf4f7fb, 'ground'];
            if (ny < 0.6) return [h > 10 ? 0x8a847f : 0x6f6a64, 'rock'];
            if (h < 0.6) return [cell(x, z, 6, 6) % 5 === 0 ? 0xc9d46a : cell(x, z, 6, 6) % 2 ? 0x8cc26b : 0x9ccf72, 'plant'];
            if (h > 16) return [0x8a9a70, 'plant'];
            return [N(x / 8, z / 8, 1) < 0.5 ? 0x3f6f45 : 0x4a7a4c, 'plant'];
          },
        });
        R.wildScatter(460, 1, 55, (x, z, y, d, h) => R.tree(x, z, h > 9 ? 'snowpine' : 'pine', R.rr(1.1, 2.0), { y: y - 0.2 }), { bias: true, ok: (x, z, y, d, h) => Math.abs(x - RX) > 3 && h < 17 && (h > 0.6 || R.rnd() < 0.25) });
        // 鐵道沿著谷底出城（碎石路基＋兩條鐵軌，一段一段跟著地形高度）
        for (let z = R.cz - 260; z < R.cz + 260; z += 6) {
          const y = R.hAt(RX, z + 3); if (R.dist(RX, z + 3) < D0 - 2) continue;
          R.put('box', RX, y - 0.04, z + 3, 2.4, 0.08, 6.05, 0x8a8278, { role: 'ground' });
          [-0.45, 0.45].forEach((dx) => R.put('box', RX + dx, y + 0.04, z + 3, 0.08, 0.08, 6.05, 0x5a5a5a));
        }
        // 四周的雪山
        for (let i = 0; i < 14; i++) { const [x, z] = R.polar(-180 + i * 26 + R.rr(-6, 6), R.rr(120, 175)); if (Math.abs(x - RX) < 45) continue; R.mountain(x, z, R.rr(35, 55), R.rr(26, 42), R.pick([0x8a847f, 0x7b7470, 0x948d86]), 0xf4f7fb, 0.45); }
      },
    },
    {
      id: 'sydney', name: '雪梨', country: '澳洲', tz: 'Australia/Sydney', accent: '#1f9e9e',
      ground: { top: 0x86b865, kerb: 0xc9b692, land: 0x2d86b5 }, sea: { drop: 0.6, color: 0x2d86b5 }, sky: { tint: '#bfe6f0', k: 0.1 },
      trees: ['palm', 'round'], flowers: [0xe0453a, 0xf5c83a], lit: 0.6,
      weather: { clear: 5, cloudy: 2, rain: 2 },
      build(k, S) {
        // 雪梨歌劇院：伸進港灣的石台上三對白色的帆
        const [ox, oz] = k.view(10.7, 11.4), n = k.node(ox, oz, k.Y - 0.6, Math.PI / 4 + 0.3, 1.05); k.reserve(ox, oz, 4);
        k.box(n, 5.2, 1.3, 3.2, 0xd8c7a6, 0, 0, 0); k.box(n, 4.2, 0.35, 2.4, 0xc9b692, 0, 1.3, 0);
        const sailMat = new T.MeshToonMaterial({ color: 0xf7f5ee, gradientMap: k.grad, side: T.DoubleSide });
        const sail = (x, s, flip) => { const m = new T.Mesh(new T.SphereGeometry(1, 16, 8, 0, Math.PI, 0, Math.PI / 2), sailMat); m.scale.set(0.8 * s, 2.3 * s, 1.3 * s); m.position.set(x, 1.65, 0); m.rotation.y = flip ? Math.PI / 2 : -Math.PI / 2; m.rotation.z = flip ? 0.25 : -0.25; n.add(m); return m; };
        [[-1.4, 1, 0], [-0.55, 0.85, 0], [0.2, 0.7, 0], [0.9, 0.6, 1], [1.55, 0.5, 1]].forEach(([x, s, f]) => sail(x, s, f));
        k.windows(n, 3.6, 0.3, 0, 1.48, 1.22, 0, 12, 1);
        // 海港大橋：鋼拱＋橋面，跨在港灣上（右後方）
        const [bx, bz] = k.view(24, 16), br = k.node(bx, bz, k.Y - 0.6, Math.PI / 4, 1.8);
        const arch = new T.Mesh(new T.TorusGeometry(3.2, 0.14, 6, 28, Math.PI), k.toon(0x7d8590)); arch.position.y = 0.3; br.add(arch);
        k.box(br, 8.4, 0.18, 0.7, 0x5f6670, 0, 1.6, 0);
        [-3.8, 3.8].forEach((x) => k.box(br, 0.6, 2.4, 0.8, 0xc9b692, x, 0, 0));
        for (let i = -5; i <= 5; i++) { const x = i * 0.55, yy = 0.3 + Math.sqrt(Math.max(0, 3.2 * 3.2 - x * x)); if (yy > 1.8) k.box(br, 0.04, yy - 1.78, 0.04, 0x7d8590, x, 1.78, 0); }
        for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; k.bulb(br, 0.07, Math.cos(a) * 3.2, 0.3 + Math.sin(a) * 3.2, 0.16, 0xfff1b0, 0x7d8590); }
        // 院子：插在沙裡的衝浪板＋紅黃救生員旗；前面：一小片沙灘
        const [yx, yz] = S.yard;
        k.decal(yx, yz, 2.8, 2.6, 0xf0d9a8, 0.9);
        [[-0.6, 0xf5c83a], [0, 0x3c7fd1], [0.6, 0xe8687f]].forEach(([dx, c], i) => { const b = k.rbox(k.g, 0.42, 1.6, 0.08, 0.2, c, yx - 0.4, 0, yz + dx); b.rotation.set(0, Math.PI / 2, (i - 1) * 0.12); });
        k.obs(yx - 0.7, yz - 0.9, yx - 0.1, yz + 0.9);
        const f = k.node(yx + 0.8, yz - 0.2, 0, Math.PI / 4); k.cyl(f, 0.025, 0.025, 1.7, 0x9a9a9a, 0, 0, 0, 6);
        const flag = new T.Group(); flag.position.set(0.3, 1.45, 0); f.add(flag);
        const fl = new T.Mesh(new T.PlaneGeometry(0.55, 0.36), new T.MeshToonMaterial({ color: 0xd9453a, gradientMap: k.grad, side: T.DoubleSide })); flag.add(fl);
        const fy = new T.Mesh(new T.PlaneGeometry(0.55, 0.18), new T.MeshToonMaterial({ color: 0xf5c83a, gradientMap: k.grad, side: T.DoubleSide })); fy.position.set(0, -0.09, 0.005); flag.add(fy);
        k.tick((t) => (flag.rotation.y = Math.sin(t * 2.4) * 0.3));
        k.obs(yx + 0.7, yz - 0.3, yx + 0.9, yz - 0.1);
        k.decal(S.front[0], S.front[1], 3.0, 1.6, 0xf0d9a8, 0.8);
      },
      // 城市地面：底座後面是港灣步道（棕櫚樹、路燈）直到海邊，旁邊是城市街廓，外面高樓；海對面北岸是矮矮的綠丘和房子
      surround(R) {
        const cz0 = R.coast({ out: 11, land: 0xc9bfae, cliff: 0x9a8a70 }), L = R.L;
        // 2026-09-13 兩排街區換成雪梨：鐵花欄杆陽台的聯排屋（Paddington，彎弧鐵皮簷）、高腳的昆士蘭木屋（環繞陽台）、轉角砂岩老酒吧（鐵欄陽台、HOTEL 燈牌）、
        //   陶瓦屋頂的紅磚聯邦式住宅、第二排的白色陽台公寓、藍白條紋棚的炸魚薯條店；小地標：衝浪救生俱樂部（紅黃旗）、港邊綠黃渡輪碼頭、救生員瞭望台；街上種藍花楹
        const blocks = R.grid({ block: 9, road: 3, span: 90, roadC: 0x55585e, walkC: 0xc9bfae, lineC: 0xeeeeee, cross: true, lamps: true, fill() {} });
        const PASTEL = [0xefe4c8, 0xc9d4b0, 0xd98a6a, 0xb8cfd8, 0xf2efe6, 0xe8c9a0];
        R.district(blocks, {
          depth: [2.2, 2.8],
          types: [
            { id: 'terrace', w: [2.4, 3.4], h: [1.5, 1.9], wt: 3, fn(F, t) {                                          // 聯排屋：每戶一色、二樓鐵花陽台、彎弧簷
              const n = Math.max(2, Math.round(t.w / 1.15)), uw = t.w / n, d = t.d * 0.8;
              for (let i = 0; i < n; i++) {
                const x = -t.w / 2 + uw * (i + 0.5), c = PASTEL[(i + (t.w * 7 | 0)) % PASTEL.length];
                F.body(uw - 0.03, d, t.h, c, { x, z: -0.15, cw: 0.4, ch: 0.5, sides: false }); F.box(x, -0.15, uw, d, 0.2, c, { y: t.h });
                F.balcony(x, 0.75, uw * 0.9, 0x5a4a3a, 0xf4f1ea, 0.34, d / 2 - 0.15); F.put('barrel', x, 1.05, d / 2 - 0.15 + 0.18, uw * 0.9, 0.14, 0.36, 0x9aa0a8, { role: 'roof' });
              }
              F.roof('flat', t.w, d * 0.9, t.h + 0.2, 0x8a8f96, { z: -0.2 });
            } },
            { id: 'queens', w: [2.2, 2.8], h: [1.1, 1.3], wt: 1.2, fn(F, t) {                                          // 昆士蘭木屋：高腳、環繞陽台、鐵皮四坡頂、前樓梯
              const w = t.w - 0.4, d = t.d * 0.7, up = 0.45;
              [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => F.box(a * (w / 2 + 0.05), b * (d / 2 + 0.05) - 0.1, 0.08, 0.08, up, 0x8a7a6a));
              F.box(0, -0.1, w + 0.3, d + 0.3, 0.06, 0xa0714a, { y: up }); F.body(w - 0.2, d - 0.2, t.h - up, R.pick([0xf4f1ea, 0xefe4c8, 0xd9e6d0]), { y: up + 0.06, z: -0.1, cw: 0.45, ch: 0.4 });
              F.box(0, d / 2 + 0.05, w + 0.3, 0.03, 0.2, 0xf4f1ea, { y: up + 0.06 }); F.roof('hip', w + 0.3, d + 0.3, t.h + 0.06, R.pick([0xb9bec4, 0xb03a2e, 0x3f7a5a]), { z: -0.1, pitch: 0.45 });
              F.put('box', w * 0.3, 0, d / 2 + 0.35, 0.3, up * 1.3, 0.06, 0xa0714a, { rx: -0.95 });
            } },
            { id: 'pub', w: [2.2, 3.0], h: [1.8, 2.2], wt: 0.3, corner: 12, fn(F, t) {                                  // 砂岩老酒吧
              const w = t.w - 0.04, d = t.d * 0.9;
              F.body(w, d, t.h, 0xd8b98a, { cw: 0.45, ch: 0.55 }); F.roof('parapet', w, d, t.h, 0xd8b98a, { inner: 0x8a8f96 });
              F.balcony(0, 0.9, w, 0x2f4a3a, 0x2f4a3a, 0.45, d / 2); [-w / 2 + 0.1, 0, w / 2 - 0.1].forEach((x) => F.box(x, d / 2 + 0.42, 0.05, 0.05, 0.9, 0x2f4a3a));
              F.put('barrel', 0, 1.3, d / 2 + 0.22, w, 0.14, 0.46, 0x2f4a3a, { role: 'roof' }); F.sign(0, t.h - 0.35, w * 0.45, 0.18, 0xf5d36a, d / 2);
            } },
            { id: 'federation', w: [2.0, 2.6], h: [0.95, 1.15], wt: 1.2, fn(F, t) {                                    // 紅磚聯邦式住宅：陶瓦屋頂＋前面一個白邊山牆
              const w = t.w - 0.3, d = t.d * 0.72;
              F.body(w, d, t.h, 0xa8543e, { z: -0.15, cw: 0.5, ch: 0.45 }); F.roof('hip', w, d, t.h, 0xc0603a, { z: -0.15, pitch: 0.5 });
              F.body(w * 0.42, 0.5, t.h, 0xa8543e, { x: -w * 0.25, z: d / 2 - 0.15 + 0.2, win: false }); F.roof('gableEnd', w * 0.42, 0.5, t.h, 0xc0603a, { x: -w * 0.25, z: d / 2 + 0.05, pitch: 0.7 }); F.win(-w * 0.25, 0.3, 0.4, 0.4, 0.4, 0.4, d / 2 + 0.3);
              F.box(0, d / 2 + 0.55, w + 0.3, 0.06, 0.3, 0xf4f1ea);
            } },
            { id: 'apart', w: [2.6, 3.4], h: [3.0, 6.0], wt: 1, minD: 9, fn(F, t) {                                    // 白色陽台公寓
              const w = t.w - 0.1, d = t.d * 0.92;
              F.body(w, d, t.h, R.pick([0xf2efe6, 0xe8dcc0]), { cw: 0.5, ch: 0.5 }); F.roof('flat', w, d, t.h, 0x8a8f96);
              for (let y = 0.6; y < t.h - 0.2; y += 0.55) F.balcony(0, y, w * 0.9, 0xf2efe6, 0x7fb8d0, 0.3, d / 2);
            } },
            { id: 'chips', w: [1.5, 1.9], h: [0.8, 0.9], wt: 0.6, land: 2.2, fn(F, t) {                                // 炸魚薯條店
              const w = t.w - 0.1, d = t.d * 0.7;
              F.body(w, d, t.h, 0xf4f1ea, { z: -0.25, cw: 0.7, ch: 0.5, wy: 0.1, wh: 0.4 }); F.roof('flat', w, d, t.h, 0x3c6fb8, { z: -0.25 });
              F.awning(0, 0.65, w, 0x3c6fb8, 0xf4f1ea, 0.45, d / 2 - 0.25); F.sign(0, t.h + 0.08, w * 0.7, 0.24, 0xf5d36a, d / 2 - 0.3); const [bx, bz] = F.at(w * 0.3, d / 2 + 0.05); bench(R.frame(bx, bz, F.ry), 0x3c6fb8);
            } },
          ],
          icons: [
            { w: 3.2, h: [1.3, 1.5], fn(F, t) {                                                                    // 衝浪救生俱樂部
              const w = 3.0, d = t.d * 0.85;
              F.body(w, d, t.h, 0xd8b98a, { cw: 0.7, ch: 0.5 }); F.roof('parapet', w, d, t.h, 0xd8b98a, { inner: 0x8a8f96 }); F.face(0, t.h * 0.55, w, 0.12, 0xd9453a, d / 2);
              F.sign(0, t.h + 0.1, w * 0.6, 0.26, 0xf5c83a, d / 2 - 0.1); F.put('cyl', w / 2 - 0.2, t.h, 0, 0.04, 1.2, 0.04, 0xcfd4dc);
              F.put('box', w / 2 + 0.05, t.h + 0.95, 0, 0.5, 0.18, 0.02, 0xd9453a); F.put('box', w / 2 + 0.05, t.h + 0.8, 0, 0.5, 0.14, 0.02, 0xf5c83a);
            } },
          ],
          street(b) { if (b.dist < 14) R.curb(b, 4.2, (F, i) => { if (i % 2) R.tree(...F.at(0, 0), 'jacaranda', 0.75, { dy: 0.12 }); else if (R.rnd() < 0.4) bench(F, 0x6a5a4a); }); },
        });
        R.parked(0.4, (F) => car(F, R.pick([0xf2f2f2, 0x3a3f48, 0x9aa0a8, 0x3c6fb8, 0xd9453a]), R.rnd() < 0.3 ? 'kei' : 'car'));
        // 渡輪碼頭：底座後面偏西的海岸，棧橋伸進海裡、綠黃碼頭亭、一艘綠色渡輪
        { const wx = L.x0 + R.LW * 0.15, dropY = R.Y - R.sea.drop, F = R.frame(wx, cz0, 'n', { y: dropY });
          F.box(0, 3.5, 1.6, 7, R.sea.drop + 0.05, 0x7a6a5a, { y: -0.3 }); F.body(2.2, 1.6, 0.9, 0x2f7a4a, { z: 6.2, y: R.sea.drop - 0.25, cw: 0.5, ch: 0.4, back: false }); F.roof('barrel', 2.2, 1.6, R.sea.drop + 0.65, 0xf5c83a, { z: 6.2, pitch: 0.35 });
          F.box(-2.3, 5.6, 1.1, 3.4, 0.5, 0x2f7a4a, { y: -0.2, ol: 0.03 }); F.box(-2.3, 5.6, 0.9, 2.6, 0.45, 0xf5d36a, { y: 0.3 }); F.box(-2.3, 5.4, 0.6, 1.2, 0.3, 0x2f7a4a, { y: 0.75 }); }
        // 救生員瞭望台：港灣步道東邊、紅黃高腳亭
        { const [lx, lz] = [L.x1 - 2, cz0 + 2.2], F = R.frame(lx, lz, 'n', { dy: 0 });
          [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => F.box(a * 0.35, b * 0.35, 0.07, 0.07, 1.1, 0xf4f1ea)); F.body(0.9, 0.9, 0.6, 0xd9453a, { y: 1.1, win: false, ol: true }); F.face(0, 1.35, 0.9, 0.2, 0xf5c83a, 0.45); F.roof('hip', 0.9, 0.9, 1.7, 0xf5c83a, { pitch: 0.5 }); }
        // 港灣步道：沿海岸一排棕櫚樹和路燈
        for (let x = L.x0 - 40; x < L.x1 + 40; x += 4) { R.tree(x, cz0 + 1.4, 'palm', 0.9); R.lamp(x + 2, cz0 + 0.8, { dy: 0, h: 1.8 }); }
        for (let i = 0; i < 6; i++) boat(R, R.rr(L.x0 - 20, L.x1 + 40), cz0 - R.rr(6, 30), R.rr(0, 3), R.pick([0xf2f2f2, 0xf5c83a, 0x2f9e7a]));
      },
      // 自然地形：陸地往外是尤加利樹的灌木丘陵（露出砂岩），海那一側是北岸——一個個綠色岬角和小海灣、岸邊一圈砂岩
      terrain(R) {
        const N = R.noise, D0 = R.D0;
        R.wild({
          h: (x, z, d) => { const e = d - D0; return R.sstep(5, 40, e) * (1 + 11 * N(x / 32, z / 32, 2)) + R.sstep(50, 130, e) * 12 * N(x / 70, z / 70); },
          seaH: (x, z, d) => { const r = Math.hypot(x - R.cx, z - R.cz); return R.sstep(58, 74, r) * (4.5 + 9 * N(x / 25, z / 25, 2) - 6 * R.sstep(0.6, 0.78, N(x / 28 + 9, z / 28, 1))) - 2.2; },
          color: (x, z, h, d, ny, sea) => {
            if (sea && h < 0.7) return [0xd9c08a, 'ground'];
            if (!sea && z - R.coastZ < 3.5) return [0xe8d4a0, 'ground'];
            if (ny < 0.7) return [0xc9a77a, 'rock'];
            return [[0x7d9a62, 0x6f8c58, 0x8aa36b][cell(x, z, 5, 5) % 3], 'plant'];
          },
        });
        R.wildScatter(220, 1, 60, (x, z, y) => R.tree(x, z, R.rnd() < 0.8 ? 'olive' : 'palm', R.rr(1.1, 1.8), { y: y - 0.15 }), { bias: true });
        R.wildScatter(160, 40, 110, (x, z, y) => R.tree(x, z, 'round', R.rr(1.2, 2.0), { y: y - 0.2 }), { sea: true, ok: (x, z, y, d, h) => h > 1.2 });
      },
    },
    {
      id: 'bali', name: '峇里島', country: '印尼', tz: 'Asia/Makassar', accent: '#2f9e5e',
      ground: { top: 0x6fb35a, kerb: 0x7a6250, land: 0x5f9a48 }, sky: { tint: '#d4f0c8', k: 0.1 },
      trees: ['palm'], skipTrees: [3, 9], flowers: [0xf5c83a, 0xffffff, 0xe0488a], lit: 0.4, waterC: 0x9fd0d8,
      weather: { clear: 4, cloudy: 2, rain: 3, fog: 0.5 },
      build(k, S) {
        // 院子：分裂門（峇里島寺廟入口，兩半石塔中間留一條縫）
        const [yx, yz] = S.yard, gate = k.node(yx, yz, 0, -Math.PI / 2), STONE = 0x7a6250, BRICK = 0xb0643e;
        [-1, 1].forEach((sd) => {
          let y = 0; [[1.0, 0.5], [0.85, 0.6], [0.72, 0.5], [0.58, 0.45], [0.42, 0.4], [0.26, 0.35]].forEach(([w, h], i) => { k.box(gate, w * 0.9, h, w, i % 2 ? STONE : BRICK, sd * (0.32 + w * 0.45), y, 0); y += h; });
          k.ball(gate, 0.1, STONE, sd * 0.45, y + 0.08, 0, 8);
        });
        k.obs(yx - 0.55, yz - 1.35, yx + 0.55, yz - 0.25); k.obs(yx - 0.55, yz + 0.25, yx + 0.55, yz + 1.35);
        // 前面：黃色傘蓋（tedung）和供品台
        const [fx, fz] = S.front;
        k.box(k.g, 0.8, 0.8, 0.8, STONE, fx, 0, fz); k.box(k.g, 1.0, 0.1, 1.0, BRICK, fx, 0.8, fz); k.ball(k.g, 0.12, 0xf5c83a, fx, 1.0, fz, 10);
        [-1, 1].forEach((sd) => { const u = k.node(fx + sd * 0.9, fz, 0, 0); k.cyl(u, 0.02, 0.02, 1.9, 0x6a4530, 0, 0, 0, 6); const tp = new T.Mesh(new T.ConeGeometry(0.42, 0.28, 12, 1, true), new T.MeshToonMaterial({ color: 0xf5c83a, gradientMap: k.grad, side: T.DoubleSide })); tp.position.y = 1.95; u.add(tp); const fr = k.cyl(u, 0.43, 0.43, 0.12, 0xfbfaf6, 0, 1.7, 0, 12); fr.material = new T.MeshToonMaterial({ color: 0xfbfaf6, gradientMap: k.grad, side: T.DoubleSide }); });
        k.obs(fx - 1.0, fz - 0.45, fx + 1.0, fz + 0.45);
      },
      // 城市地面：村子小路、紅磚牆圍著的院落與茅草涼亭、一座高高的多層塔（meru），外面梯田一階一階往上爬，遠方是阿貢火山
      surround(R) {
        const L = R.L;
        R.walkRing(0x9c8a6a, 1.4);
        [[L.x0 - 3.8, L.z0 - 3.8, L.x1 + 3.8, L.z0 - 1.4], [L.x0 - 3.8, L.z1 + 1.4, L.x1 + 3.8, L.z1 + 3.8], [L.x0 - 3.8, L.z0 - 1.4, L.x0 - 1.4, L.z1 + 1.4], [L.x1 + 1.4, L.z0 - 1.4, L.x1 + 3.8, L.z1 + 1.4]].forEach(([a, b, c, d]) => R.flat(a, b, c, d, 0xa8906a, 0.02));
        // 主地標：多層塔（大螢幕右邊的縫）
        const [mx, mz] = R.view(10.7, 10.2); R.reserve(mx, mz, 3);
        R.box(mx, mz, 4.2, 4.2, 0.5, 0x7a6250, { ol: true }); pagodaRoofs(R, mx, mz, 7, 3.4, 0xb0643e, 0x3a322c, 0.5);
        // 2026-09-13 院落換成峇里島的各種房子（朝向底座）：紅磚牆＋分裂門的家族院落（裡面茅草涼亭、小塔）、藍色桌布和陽傘的 warung 小吃攤、
        //   高腳茅草尖頂的 bale 涼亭、白灰泥＋石雕腰帶的別墅（旁邊雞蛋花樹）、高腳馬鞍屋頂的穀倉（lumbung）、兩層陶瓦的街屋；
        //   小地標：大分裂門（candi bentar）、茅草頂的報時鼓樓（kulkul）；路邊有摩托車、供品籃（canang）、彎彎的竹竿旗（penjor）
        const BRICK = 0xb0643e, STONE = 0x7a6250, THATCH = 0x6a5a40;
        const split = (F, z, s = 1) => [-1, 1].forEach((sd) => { let y = 0; [[0.7, 0.4], [0.58, 0.45], [0.46, 0.4], [0.32, 0.35], [0.18, 0.3]].forEach(([w, h], i) => { F.box(sd * (0.28 + w * 0.5) * s, z, w * s, w * 0.8 * s, h * s, i % 2 ? STONE : BRICK, { y, ol: i === 0 }); y += h * s; }); });
        const BTYPES = [
          { id: 'compound', w: [5.0, 6.5], dd: [4.5, 5.5], wt: 2.2, fn(F, t) {
            const w = t.w, d = t.d;
            [[0, -d / 2, w, 0.3], [-w / 2, 0, 0.3, d], [w / 2, 0, 0.3, d]].forEach(([x, z, ww, dd]) => F.box(x, z, ww, dd, 0.7, BRICK, { ol: true }));
            [-1, 1].forEach((s) => F.box(s * (w / 4 + 0.45), d / 2, w / 2 - 0.9, 0.3, 0.7, BRICK, { ol: true })); split(F, d / 2, 1);
            F.body(1.9, 1.7, 0.55, 0x8a6a4a, { x: -w * 0.18, win: false }); F.roof('hip', 2.3, 2.1, 0.55, THATCH, { x: -w * 0.18, pitch: 0.7 });
            if (R.rnd() < 0.6) { const [px, pz] = F.at(w * 0.25, -d * 0.2); pagodaRoofs(R, px, pz, 3, 1.3, BRICK, 0x3a322c, 0); }
            const [tx, tz] = F.at(w * 0.3, d * 0.2); R.tree(tx, tz, R.rnd() < 0.5 ? 'palm' : 'frangipani', 0.8);
          } },
          { id: 'warung', w: [2.2, 2.8], dd: [1.6, 2.0], h: [1.0, 1.1], wt: 1.5, fn(F, t) {
            const w = t.w, d = t.d;
            F.box(0, -d / 2 + 0.2, w, 0.3, t.h, 0x9a8a6a, { ol: true }); [-1, 1].forEach((s) => F.box(s * (w / 2 - 0.1), d / 2 - 0.2, 0.08, 0.08, t.h, 0x6a4530));
            F.roof('shed', w, d, t.h, R.pick([0x9aa0a8, THATCH, 0x3c7fd1]), { pitch: 0.25 }); F.box(0, 0.1, w * 0.8, 0.45, 0.5, 0x6a4530); F.box(0, 0.1, w * 0.82, 0.5, 0.04, 0x3c7fd1, { y: 0.5 });
            F.sign(0, t.h - 0.25, w * 0.5, 0.16, 0xf5c83a, d / 2 - 0.1); umbrella(R, ...F.at(w * 0.35, d / 2 + 0.6), R.pick([0xf5c83a, 0xe0453a, 0x2f9e5e]));
          } },
          { id: 'bale', w: [1.6, 2.0], dd: [1.6, 2.0], h: [0.5, 0.6], wt: 1.2, fn(F, t) {
            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => F.box(a * (t.w / 2 - 0.15), b * (t.d / 2 - 0.15), 0.1, 0.1, t.h + 0.55, 0x6a4530));
            F.box(0, 0, t.w, t.d, 0.1, 0x8a6a4a, { y: t.h, ol: true }); F.roof('hip', t.w + 0.4, t.d + 0.4, t.h + 0.55, THATCH, { pitch: 1.0 });
          } },
          { id: 'villa', w: [2.4, 3.0], dd: [2.0, 2.4], h: [1.0, 1.2], wt: 1.2, fn(F, t) {
            const w = t.w - 0.4, d = t.d - 0.3;
            F.body(w, d, t.h, 0xefe6d2, { cw: 0.6, ch: 0.5 }); F.face(0, 0, w, 0.25, 0x8a8278, d / 2); F.face(0, t.h - 0.18, w, 0.1, 0x8a8278, d / 2);
            F.roof('hip', w + 0.3, d + 0.3, t.h, R.pick([THATCH, 0x3a322c, 0xa8543e]), { pitch: 0.75 }); F.face(0, 0, 0.4, 0.62, 0x6a4530, d / 2 + 0.01);
            const [tx, tz] = F.at(w / 2 + 0.2, d / 2); R.tree(tx, tz, 'frangipani', 0.7);
          } },
          { id: 'lumbung', w: [1.2, 1.4], dd: [1.2, 1.4], h: [0.55, 0.6], wt: 0.8, fn(F, t) {
            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => F.box(a * 0.4, b * 0.4, 0.1, 0.1, t.h, 0x6a4530));
            F.box(0, 0, t.w, t.d, 0.25, 0x8a6a4a, { y: t.h }); F.put('barrel', 0, t.h + 0.25, 0, t.w + 0.2, 1.5, t.d + 0.2, THATCH, { ry: Math.PI / 2, role: 'roof', ol: 0.03 });
          } },
          { id: 'shophouse', w: [2.0, 2.6], dd: [1.8, 2.2], h: [1.6, 1.9], wt: 1, minD: 5, fn(F, t) {
            const w = t.w, d = t.d;
            F.body(w, d, t.h, R.pick([0xefe6d2, 0xe8d9b0, 0xd9e6d0]), { cw: 0.5, ch: 0.5, wy: 0.85, wh: 0.6 }); F.roof('hip', w + 0.2, d + 0.2, t.h, 0xa8543e, { pitch: 0.45 });
            F.face(0, 0, w * 0.85, 0.65, 0x6a4530, d / 2); F.balcony(0, 0.8, w * 0.9, 0x6a4530, 0x6a4530, 0.3, d / 2); F.sign(0, 0.66, w * 0.5, 0.12, R.pick([0xf5c83a, 0xf4f1ea]), d / 2 + 0.3);
          } },
        ];
        const bspots = [[mx, mz, 4]];
        const faceB = (x, z) => (x < L.x0 ? 'e' : x > L.x1 ? 'w' : z < L.z0 ? 's' : 'n');
        const takeB = (x, z, r) => { if (bspots.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r)) return false; bspots.push([x, z, r]); return true; };
        // 大分裂門：底座前面（南）偏東的路口；鼓樓：底座東邊偏北
        { const gx = L.x0 + R.LW * 0.55, gz = L.z1 + 6; takeB(gx, gz, 2.4); const F = R.frame(gx, gz, 'n', { dy: 0 }); R.whole(gx - 2, gz - 2, gx + 2, gz + 2, () => { split(F, 0, 1.7); F.box(0, 0, 0.9, 1.8, 0.05, 0x9c8a6a, { role: 'ground' }); }); }
        { const kx = L.x1 + 6.5, kz = L.z0 + 2.5; takeB(kx, kz, 1.6); const F = R.frame(kx, kz, 'w', { dy: 0 }), th = Math.min(R.hcap(kx, kz), 3.4);
          R.whole(kx - 1.5, kz - 1.5, kx + 1.5, kz + 1.5, () => { F.box(0, 0, 1.3, 1.3, th * 0.6, BRICK, { ol: true }); F.face(0, th * 0.25, 0.8, 0.25, STONE, 0.65); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => F.box(a * 0.45, b * 0.45, 0.1, 0.1, th * 0.25, 0x6a4530, { y: th * 0.6 })); F.put('cyl8', 0.1, th * 0.62, 0, 0.2, 0.55, 0.2, 0x8a6a4a); F.roof('hip', 1.6, 1.6, th * 0.85, THATCH, { pitch: 0.9 }); }); }
        R.scatter(600, 4.2, 17, (x, z) => {
          const t = R.pick(BTYPES.filter((m) => (!m.minD || R.dist(x, z) > m.minD) && R.rnd() < m.wt / 2.2)) || BTYPES[0], w = R.rr(t.w[0], t.w[1]), d = R.rr(t.dd[0], t.dd[1]);
          if (!takeB(x, z, Math.max(w, d) / 2 + 0.6)) return;
          R.lot(t, x, z, faceB(x, z), w, d, { dy: 0 });
          if (R.dist(x, z) < 12 && R.rnd() < 0.5) { const f = faceB(x, z), [px, pz] = R.frame(x, z, f).at(R.rr(-w / 3, w / 3), d / 2 + 0.7), G = R.frame(px, pz, f, { dy: 0 });   // 摩托車、供品籃
            if (R.rnd() < 0.6) { G.box(0, 0, 0.6, 0.18, 0.22, R.pick([0xd9453a, 0x2e2e33, 0x3c7fd1, 0xf4f1ea]), { y: 0.12 }); G.box(-0.15, 0, 0.26, 0.2, 0.08, 0x2e2e33, { y: 0.34 }); G.box(0.26, 0, 0.05, 0.35, 0.05, 0x5a5a5a, { y: 0.45 }); }
            else for (let i = 0; i < 3; i++) { G.box(i * 0.2 - 0.2, 0, 0.14, 0.14, 0.04, 0xc9b07a); G.put('ball', i * 0.2 - 0.2, 0.03, 0, 0.08, 0.06, 0.08, R.pick([0xf5c83a, 0xe0488a, 0xf4f1ea])); } }
        }, { r: 1.2 });
        R.scatter(60, 4, 60, (x, z) => { if (!bspots.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + 0.4)) R.tree(x, z, 'palm', R.rr(0.8, 1.3)); }, { r: 0.6 });
        // penjor：底座外圈碎石路外側，一根根往路中間彎的竹竿，尾巴吊著裝飾
        for (let x = L.x0 + 1; x < L.x1; x += 3.2) [[L.z1 + 3.9, 's'], [L.z0 - 3.9, 'n']].forEach(([z, f]) => { if (R.dist(x, z) > 4.2) return; const F = R.frame(x, z, f, { dy: 0 }); for (let i = 0; i < 4; i++) F.put('box', 0, i * 0.7, -i * i * 0.06, 0.05, 0.74, 0.05, 0xc9b07a, { rx: -0.12 - i * 0.18 }); F.put('ball', 0, 2.3, -0.9, 0.2, 0.3, 0.2, 0xf5c83a); F.put('box', 0, 1.7, -0.95, 0.12, 0.5, 0.02, 0xf4f1ea); });
      },
      // 自然地形：城市外面一圈椰子樹，接著梯田一階一階往外爬（等高線彎彎的，有些格子是水田反光），梯田外面是叢林山坡，遠方阿貢火山
      terrain(R) {
        const N = R.noise, D0 = R.D0, L = R.L, C = 6, T0 = D0 + 4.5, T1 = 78;
        const approx = (d) => 0.35 + Math.max(0, (d - T0 + 2) / 5) * 0.55;                         // 梯田大概的高度（地形在梯田底下要比它低）
        R.wild({
          h: (x, z, d) => d < T1 ? Math.max(0, approx(d) - 2.2) : approx(T1) - 1.6 + R.sstep(T1, 150, d) * 26 * N(x / 40, z / 40, 2) + 2.5 * N(x / 10, z / 10, 1),
          color: (x, z, h, d, ny) => ny < 0.7 ? [0x6a5a40, 'ground'] : [d < T1 + 2 ? 0x8fbf5a : [0x4f8a44, 0x5f9a48, 0x3f7a3c][cell(x, z, 6, 6) % 3], 'plant'],
        });
        // 梯田：離底座越遠越高，同一階同一種顏色（田埂只在換階的地方看得到）
        for (let gx = L.x0 - T1 - C; gx < L.x1 + T1; gx += C) for (let gz = L.z0 - T1 - C; gz < L.z1 + T1; gz += C) {
          const x = gx + C / 2, z = gz + C / 2, d = R.dist(x, z), dw = d + Math.sin(x * 0.07) * 5 + Math.cos(z * 0.06) * 5;
          if (d < T0 || d > T1) continue;
          const step = Math.max(0, Math.floor((dw - T0 + 2) / 5)), top = R.Y + 0.35 + step * 0.55;
          R.put('box', x, R.Y - 0.2, z, C, top - R.Y + 0.2 - 0.12, C, 0x8a6a45, {});
          const k2 = (Math.floor(gx / C) * 7 + Math.floor(gz / C) * 13) % 11;
          if (k2 === 0) R.waterAt(x, z, C, C, top + 0.02); else R.put('box', x, top - 0.12, z, C, 0.14, C, [0xb5d86a, 0x9fd06a, 0xc9e07a][step % 3], { role: 'plant' });
          if (k2 === 5 && step % 2) R.tree(x + 2.2, z + 2.2, 'palm', 1.2, { y: top });
        }
        R.wildScatter(40, 0, 4, (x, z, y) => R.tree(x, z, 'palm', R.rr(0.9, 1.3), { y: y - 0.1 }));
        R.wildScatter(260, T1 - D0 + 2, 120, (x, z, y) => R.tree(x, z, R.rnd() < 0.6 ? 'palm' : 'round', R.rr(1.3, 2.2), { y: y - 0.2 }));
        // 阿貢火山＋旁邊小一點的巴杜爾火山
        { const [x, z] = R.polar(-125, 190); R.mountain(x, z, 85, 62, 0x6b7a8a, 0x8d8a86, 0.12); }
        { const [x, z] = R.polar(-165, 175); R.mountain(x, z, 55, 34, 0x74808c, null); }
      },
    },
    {
      id: 'rio', name: '里約熱內盧', country: '巴西', tz: 'America/Sao_Paulo', accent: '#16a37f',
      ground: { top: 0x7fb85c, kerb: 0xe8dcc0, land: 0x2c8fb8 }, sea: { drop: 0.8, color: 0x2c8fb8 }, sky: { tint: '#c8eee0', k: 0.1 },
      trees: ['palm', 'palm', 'round'], flowers: [0xf5c83a, 0xe0453a], lit: 0.55,
      weather: { clear: 5, cloudy: 2, rain: 2 },
      build(k, S) {
        // 麵包山：從海裡冒出來的圓頂巨石＋纜車
        const [sx, sz] = k.view(12.5, 14.5), ROCK = 0x8a8f86, JUNGLE = 0x4f8a4f, SEA = k.Y - 0.8; k.reserve(sx, sz, 3);
        const big = k.ball(k.g, 1, ROCK, sx, SEA, sz, 20); big.scale.set(2.1, 8.6, 2.3);
        const green = k.ball(k.g, 1, JUNGLE, sx - 0.3, SEA, sz + 0.2, 16); green.scale.set(2.7, 2.6, 2.8);
        const [ux, uz] = k.view(20, 9.5), urca = k.ball(k.g, 1, ROCK, ux, SEA, uz, 16); urca.scale.set(2.2, 3.4, 2.2);
        k.ball(k.g, 1, JUNGLE, ux, SEA, uz, 14).scale.set(2.6, 2.0, 2.6);
        const a = new T.Vector3(sx, SEA + 8.4, sz), b = new T.Vector3(ux, SEA + 3.3, uz);
        const cable = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, a.distanceTo(b), 4), k.basic(0x3a3f48)); cable.position.copy(a).lerp(b, 0.5); cable.lookAt(b); cable.rotateX(Math.PI / 2); k.g.add(cable);
        const car = k.rbox(k.g, 0.5, 0.4, 0.4, 0.08, 0xe0453a, 0, 0, 0); const carLight = k.bulb(k.g, 0.06, 0, 0, 0, 0xfff1b0, 0xf2f2f2);
        k.tick((t) => { const u = 0.5 + 0.5 * Math.sin(t * 0.25); car.position.copy(a).lerp(b, u); car.position.y -= 0.45; carLight.position.copy(car.position); carLight.position.y += 0.45; });
        // 耶穌山與基督像：左後方的高山頂上
        const [cx, cz] = k.view(-16, 44), hill = k.node(cx, cz, k.Y, Math.PI / 4, 2.8); k.reserve(cx, cz, 13);
        k.cone(hill, 4.5, 7.5, JUNGLE, 0, -0.2, 0, 9);
        k.box(hill, 0.18, 0.75, 0.16, 0xf4f1ea, 0, 7.2, 0); k.box(hill, 0.9, 0.12, 0.12, 0xf4f1ea, 0, 7.7, 0); k.ball(hill, 0.08, 0xf4f1ea, 0, 8.05, 0, 8);
        k.bulb(hill, 0.1, 0, 7.5, 0.25, 0xfff6d0, 0x4f8a4f);
        // 前面：柯巴卡巴納的黑白波浪人行道；院子：沙灘傘、躺椅、足球
        const [fx, fz] = S.front;
        const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g2 = cv.getContext('2d');
        g2.fillStyle = '#f4f1ea'; g2.fillRect(0, 0, 256, 128); g2.fillStyle = '#2e2733';
        for (let row = 0; row < 3; row++) { g2.beginPath(); for (let x = 0; x <= 256; x += 4) { const y = 22 + row * 42 + Math.sin(x / 256 * Math.PI * 4) * 12; if (x === 0) g2.moveTo(x, y); else g2.lineTo(x, y); } for (let x = 256; x >= 0; x -= 4) g2.lineTo(x, 36 + row * 42 + Math.sin(x / 256 * Math.PI * 4) * 12); g2.fill(); }
        const walk = new T.Mesh(new T.PlaneGeometry(3.2, 1.5), new T.MeshToonMaterial({ map: new T.CanvasTexture(cv), gradientMap: k.grad })); walk.rotation.x = -Math.PI / 2; walk.position.set(fx, 0.014, fz); walk.receiveShadow = true; k.g.add(walk);
        const [yx, yz] = S.yard; k.decal(yx, yz, 2.8, 2.6, 0xf0d9a8, 0.9);
        const um = k.node(yx - 0.3, yz, 0, 0); k.cyl(um, 0.025, 0.025, 1.8, 0xfbfaf6, 0, 0, 0, 6);
        for (let i = 0; i < 8; i++) { const seg = new T.Mesh(new T.ConeGeometry(0.95, 0.4, 8, 1, true, i * Math.PI / 4, Math.PI / 4), new T.MeshToonMaterial({ color: [0x16a37f, 0xf5c83a][i % 2], gradientMap: k.grad, side: T.DoubleSide })); seg.position.y = 1.9; um.add(seg); }
        const ch = k.node(yx + 0.5, yz + 0.6, 0, -0.4); const seat = k.box(ch, 0.5, 0.05, 1.0, 0x3c7fd1, 0, 0.25, 0); seat.rotation.x = -0.15; const back = k.box(ch, 0.5, 0.6, 0.05, 0x3c7fd1, 0, 0.25, -0.5); back.rotation.x = -0.5;
        k.ball(k.g, 0.14, 0xfbfaf6, yx + 0.6, 0.14, yz - 0.8, 12);
        k.obs(yx - 0.45, yz - 0.15, yx - 0.15, yz + 0.15); k.obs(yx + 0.2, yz + 0.05, yx + 0.8, yz + 1.15);
      },
      // 城市地面：底座後面是柯巴卡巴納——黑白波浪人行道、沙灘（陽傘）、海；另外三邊是白色和粉彩的公寓，左邊山坡上擠滿彩色的貧民窟方塊屋
      surround(R) {
        const L = R.L, cz0 = R.coast({ out: 14, land: 0xd8cdb8, cliff: 0xe8d9a8 });
        const beach0 = L.z0 - 7.6;
        R.flat(-400, cz0, 400, beach0, 0xf0d9a8, 0.02, { dist: 8 });
        R.texStrip(-400, beach0, 400, L.z0 - 4.4, (g, w, h) => {
          g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#2e2733';
          g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x, h * 0.35 + Math.sin((x / w) * Math.PI * 2) * h * 0.22); for (let x = w; x >= 0; x -= 4) g.lineTo(x, h * 0.62 + Math.sin((x / w) * Math.PI * 2) * h * 0.22); g.fill();
        }, 3.2, 0.035);
        for (let x = L.x0 - 60; x < L.x1 + 60; x += R.rr(2.5, 4.5)) { const z = R.rr(cz0 + 1, beach0 - 1); umbrella(R, x, z, R.pick([0x16a37f, 0xf5c83a, 0xe0453a, 0x3c7fd1, 0xf06aa5])); }
        for (let x = L.x0 - 60; x < L.x1 + 60; x += 5) { R.tree(x, beach0 + 0.5, 'palm', 1.0); R.lamp(x + 2.5, beach0 + 0.4, { dy: 0.02, h: 2.0 }); }
        // 左邊的山（Morro）：公寓不蓋在山上，山坡下半截擠滿彩色方塊屋
        const [hx, hz] = R.view(-48, -4), HS = [26, 18, 24];
        R.hill(hx, hz, HS[0], HS[1], HS[2], 0x4f8a4f, { b: 'far' });
        const FAV = [0xe8687f, 0xf5c83a, 0x3c7fd1, 0xf29a6b, 0x86c47e, 0xf2efe6, 0x9a7ee0, 0xd9453a];
        for (let i = 0; i < 520; i++) {
          const a = R.rr(0, Math.PI * 2), u = Math.sqrt(R.rr(0.35, 0.97)), x = hx + Math.cos(a) * HS[0] * u, z = hz + Math.sin(a) * HS[2] * u;
          if (R.dist(x, z) < 6) continue;
          const y = R.hillY(hx, hz, HS[0], HS[1], HS[2], x, z) - 0.3;
          R.put('box', x, y, z, R.rr(0.9, 1.4), R.rr(0.8, 1.2), R.rr(0.9, 1.3), R.pick(FAV), { b: R.dist(x, z) < 30 ? 'near' : 'far', ry: R.rr(0, 0.3) });
        }
        // 2026-09-13 兩排街區換成里約：粉彩殖民老屋（白色線腳、高窗、鐵欄小陽台、陶瓦屋頂）、柯巴卡巴納的白色現代公寓（每層橫向陽台、底層架空）、
        //   正面藍白磁磚的屋子、轉角小酒吧 boteco（綠黃遮陽、黃色塑膠桌椅）、靠山那邊一疊疊彩色方塊屋（藍色水塔）、轉角圓弧的裝飾藝術樓；
        //   小地標：塞勒隆階梯（彩色磁磚台階）、雙塔教堂、沙灘上的椰子水亭；路邊停福斯麵包車
        const blocks = R.grid({ block: 9, road: 3, span: 85, roadC: 0x55585e, walkC: 0xd8cdb8, lineC: 0xeeeeee, cross: true, lamps: true,
          skip: (X0, Z0, X1, Z1) => Math.hypot(Math.max(X0 - hx, 0, hx - X1) / HS[0], Math.max(Z0 - hz, 0, hz - Z1) / HS[2]) < 1, fill() {},
        });
        const COL = [0xf5d36a, 0x7fb8d8, 0xf2a0a8, 0x8fcf9a, 0xf4f1ea, 0xe8a05a], TILE = 0xc0603a;
        R.district(blocks, {
          depth: [2.2, 2.8],
          types: [
            { id: 'colonial', w: [1.8, 2.6], h: [1.4, 1.9], wt: 2.6, fn(F, t) {
              const w = t.w - 0.04, d = t.d * 0.9, c = R.pick(COL);
              F.body(w, d, t.h, c, { cw: 0.45, ch: 0.75 }); F.box(0, 0, w + 0.08, d + 0.08, 0.1, 0xf4f1ea, { y: t.h }); F.roof('hip', w, d, t.h + 0.1, TILE, { pitch: 0.35 });
              F.face(0, 0, w, 0.12, 0xf4f1ea, d / 2); [-w / 4, w / 4].forEach((x) => F.balcony(x, 0.85, 0.42, 0xf4f1ea, 0x2e2e33, 0.16, d / 2));
            } },
            { id: 'copa', w: [2.6, 3.4], h: [3.0, 6.0], wt: 1.6, minD: 6, fn(F, t) {
              const w = t.w - 0.08, d = t.d * 0.92;
              F.body(w, d, t.h - 0.45, R.pick([0xf2efe6, 0xe8dcc0, 0xcfe3e0]), { y: 0.45, cw: 0.5, ch: 0.5 }); F.roof('flat', w, d, t.h, 0x9aa0a8);
              [-1, 1].forEach((s) => F.box(s * w * 0.35, 0, 0.18, 0.18, 0.45, 0xd8cdb8)); F.face(0, 0, w * 0.4, 0.45, 0x3a3f48, 0);
              for (let y = 0.95; y < t.h - 0.2; y += 0.55) F.balcony(0, y, w, 0xf2efe6, 0x7fb8d0, 0.3, d / 2);
            } },
            { id: 'azulejo', w: [1.6, 2.2], h: [1.3, 1.6], wt: 1, fn(F, t) {
              const w = t.w - 0.04, d = t.d * 0.9;
              F.body(w, d, t.h, 0xf4f1ea, { win: false }); F.roof('hip', w, d, t.h, TILE, { pitch: 0.35 });
              for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) F.face(-w / 2 + (w / 4) * (i + 0.5), 0.15 + j * (t.h / 3.2), w / 4 - 0.06, t.h / 3.2 - 0.08, (i + j) % 2 ? 0x3c6fb8 : 0x8fb4e0, d / 2);
              F.face(0, 0, 0.32, 0.6, 0x6a4530, d / 2 + 0.01);
            } },
            { id: 'boteco', w: [1.8, 2.4], h: [1.2, 1.5], wt: 0.3, corner: 10, land: 1.5, fn(F, t) {
              const w = t.w - 0.04, d = t.d * 0.9;
              F.body(w, d, t.h, R.pick([0xf5d36a, 0x8fcf9a]), { cw: 0.5, ch: 0.45, wy: 0.75, wh: 0.4 }); F.roof('parapet', w, d, t.h, 0xf4f1ea, { inner: 0x9aa0a8 });
              F.face(0, 0, w * 0.9, 0.6, 0x3a3a3e, d / 2); F.awning(0, 0.64, w * 0.9, 0x2f8a4a, 0xf5d36a, 0.45, d / 2); F.sign(0, 0.78, w * 0.4, 0.14, 0xf4f1ea, d / 2);
              [-0.45, 0.35].forEach((x) => { F.put('cyl8', x, 0, d / 2 + 0.35, 0.3, 0.28, 0.3, 0xf5c83a); [-0.2, 0.2].forEach((dx) => F.box(x + dx, d / 2 + 0.35, 0.12, 0.12, 0.2, 0xf5c83a)); });
            } },
            { id: 'favela', w: [2.0, 3.0], h: [1.4, 2.4], wt: 3, ok: (b) => b.cx < R.L.x0 + 2, fn(F, t) {
              const n = Math.max(2, Math.round(t.w / 0.9)), uw = t.w / n;
              for (let i = 0; i < n; i++) { let y = 0; const x = -t.w / 2 + uw * (i + 0.5); for (let k = 0; y < t.h - 0.3; k++) { const h = R.rr(0.5, 0.7), dd = t.d * R.rr(0.6, 0.95); F.body(uw * R.rr(0.8, 1.0), dd, h, R.pick([0xe8687f, 0xf5c83a, 0x3c7fd1, 0xf29a6b, 0x86c47e, 0xf2efe6, 0xb0644a]), { x, z: (t.d - dd) / 2 - k * 0.15, y, cw: 0.45, ch: 0.5, back: false }); y += h; }
                if (R.rnd() < 0.6) F.put('cyl8', x, y, 0, 0.3, 0.26, 0.3, 0x3c7fd1); }
            } },
            { id: 'deco', w: [2.2, 3.0], h: [2.4, 3.4], wt: 0.25, corner: 6, fn(F, t) {
              const w = t.w - 0.04, d = t.d * 0.9, c = R.pick([0xf2e6c8, 0xe8d0c0]), e = t.end || 1;
              F.body(w, d, t.h, c, { cw: 0.45, ch: 0.5 }); F.roof('flat', w, d, t.h, 0x9aa0a8); F.put('cyl8', e * (w / 2 - 0.45), 0, d / 2 - 0.45, 1.0, t.h + 0.15, 1.0, c, { ol: true });
              for (let y = 0.6; y < t.h; y += 0.55) F.face(0, y, w, 0.06, 0x7fb8a8, d / 2);
            } },
          ],
          icons: [
            { w: 2.6, h: [1.4, 1.6], pick: (b) => (b.cx < R.L.x0 ? 0 : 4), fn(F, t) {                            // 塞勒隆階梯：兩道磁磚牆夾著一階階彩色台階
              const d = t.d, n = 8;
              [-1, 1].forEach((s) => { F.box(s * 1.05, 0, 0.3, d, t.h, 0xd9453a, { ol: true }); F.face(s * 1.05, 0.2, 0.3, t.h - 0.3, s > 0 ? 0x2f8a4a : 0xf5c83a, d / 2); });
              for (let i = 0; i < n; i++) { F.box(0, d / 2 - (i + 0.5) * (d / n), 1.8, d / n, (i + 1) * (t.h / n), [0xd9453a, 0xf5c83a, 0x2f8a4a, 0x3c7fd1][i % 4]); F.face(0, i * (t.h / n), 1.8, t.h / n, [0xf5c83a, 0x2f8a4a, 0x3c7fd1, 0xd9453a][i % 4], d / 2 - i * (d / n)); }
            } },
            { w: 3.2, h: [1.5, 1.7], fn(F, t) {                                                                    // 雙塔教堂：白牆黃線腳、中間山形牆、兩座塔
              const d = t.d * 0.9, th = Math.min(t.cap + 1, 3.6);
              F.body(1.9, d, t.h, 0xf4f1ea, { win: false }); F.put('gable', 0, t.h, d / 2 - 0.1, 0.2, 0.5, 1.9, 0xf4f1ea, { ry: Math.PI / 2 }); F.roof('gableEnd', 1.9, d, t.h, TILE, { pitch: 0.3 });
              F.face(0, 0, 0.5, 0.8, 0x6a4530, d / 2); F.face(0, t.h - 0.15, 1.9, 0.08, 0xf5c83a, d / 2);
              [-1, 1].forEach((s) => { F.box(s * 1.2, d / 2 - 0.4, 0.6, 0.6, th, 0xf4f1ea, { ol: true }); F.face(s * 1.2, th - 0.6, 0.25, 0.35, 0x3a3a3e, d / 2 - 0.1); F.put('pyr', s * 1.2, th, d / 2 - 0.4, 0.6, 0.6, 0.6, 0x5a8aa8, { role: 'roof' }); });
            } },
          ],
          street(b) { if (b.dist < 11) R.curb(b, 4.0, (F, i) => { if (i % 2) R.tree(...F.at(0, 0), 'round', 0.6, { dy: 0.12 }); else if (R.rnd() < 0.3) bench(F, 0x2f8a4a); }); },
        });
        R.parked(0.45, (F) => (R.rnd() < 0.35 ? car(F, R.pick([0x5a9ad0, 0xe8687f, 0xf5c83a, 0x86c47e]), 'van') : car(F, R.pick([0xf2f2f2, 0xf5c83a, 0x3a3f48]), 'car')));
        // 沙灘上的椰子水亭：綠色圓亭＋頂蓋＋招牌
        for (let x = L.x0 - 4; x < L.x1 + 8; x += R.LW / 2.4 + 2) { const F = R.frame(x + 1.3, beach0 - 1.6, 'n', { dy: 0 }); F.put('cyl8', 0, 0, 0, 0.9, 0.9, 0.9, 0x2f9a6a, { ol: true }); F.put('cone12', 0, 1.25, 0, 1.6, 0.35, 1.6, 0xf4f1ea, { role: 'roof' }); F.put('cyl', 0, 0.9, 0, 0.12, 0.35, 0.12, 0x2f9a6a); F.sign(0, 0.55, 0.5, 0.2, 0xf5c83a, 0.45); F.put('ball', 0.3, 0.9, 0.2, 0.18, 0.18, 0.18, 0x6f9a3a); }
        R.morro = { hx, hz, HS };
      },
      // 自然地形：陸地往外是一座座陡陡的圓頂山（叢林、露出灰色花崗岩），岸邊一條沙灘；海那一側是花崗岩小島，遠遠是對岸 Niterói 的山
      terrain(R) {
        const N = R.noise, D0 = R.D0, { hx, hz, HS } = R.morro, beach = R.L.z0 - 4.4;
        const offMorro = (x, z) => R.sstep(0.95, 1.3, Math.hypot((x - hx) / HS[0], (z - hz) / HS[2]));
        R.wild({
          h: (x, z, d) => { const e = d - D0; return offMorro(x, z) * (R.sstep(5, 30, e) * 40 * Math.pow(N(x / 28, z / 28, 2), 2.2) + R.sstep(2, 20, e) * 1.5 * N(x / 8, z / 8, 1)); },
          seaH: (x, z, d) => { const r = Math.hypot(x - R.cx, z - R.cz); return (N(x / 22 + 4, z / 22, 2) - 0.6) * 42 * R.sstep(55, 70, r) + R.sstep(150, 175, r) * 20 * N(x / 50, z / 50) - 0.6; },
          color: (x, z, h, d, ny, sea) => {
            if (ny < 0.62) return [cell(x, z, 4, 4) % 2 ? 0x8a8f86 : 0x9a9f96, 'rock'];
            if (h < 0.6) return sea ? [0xe8d9a8, 'ground'] : z < beach + 3 ? [0xf0d9a8, 'ground'] : [0x7fae5c, 'plant'];
            return [[0x3f7a3f, 0x4f8a4f, 0x5a9a50][cell(x, z, 5, 5) % 3], 'plant'];
          },
        });
        R.wildScatter(280, 1, 55, (x, z, y, d, h) => R.tree(x, z, h < 1 ? 'palm' : 'round', R.rr(1.1, 1.9), { y: y - 0.2 }), { bias: true, ok: (x, z) => offMorro(x, z) > 0.5 });
        R.wildScatter(80, 40, 120, (x, z, y) => R.tree(x, z, 'round', R.rr(1.2, 1.8), { y: y - 0.2 }), { sea: true, ok: (x, z, y, d, h) => h > 1.5 });
      },
    },
  ];

  // ---------- which place today, and what weather ----------
  const hash = (str) => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return h >>> 0; };
  const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const byId = (id) => PLACES.find((p) => p.id === id) || null;
  // 同一天整天同一個地方；跟昨天不一樣（從一週前一路往今天推，保證連續兩天不重複）
  function placeFor(date) {
    let prev = -1, idx = 0;
    for (let back = 7; back >= 0; back--) {
      const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - back);
      idx = hash('place:' + dateKey(d)) % PLACES.length;
      if (idx === prev) idx = (idx + 1 + (hash('shift:' + dateKey(d)) % (PLACES.length - 1))) % PLACES.length;
      prev = idx;
    }
    return PLACES[idx];
  }
  function pickWeather(place, r) {
    const odds = Object.entries(place.weather || { clear: 1 }), total = odds.reduce((s, [, w]) => s + w, 0);
    let x = r * total; for (const [id, w] of odds) { x -= w; if (x < 0) return id; }
    return odds[0][0];
  }
  const weatherFor = (place, date) => pickWeather(place, (hash('wx:' + dateKey(date) + ':' + place.id) % 100000) / 100000);

  // 城市當地時間（小時，含分秒的小數）
  const fmtCache = {};
  function hourIn(tz, now = new Date()) {
    try {
      const f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }));
      const p = {}; f.formatToParts(now).forEach((x) => (p[x.type] = x.value));
      return (+p.hour % 24) + +p.minute / 60 + +p.second / 3600;
    } catch (e) { return now.getHours() + now.getMinutes() / 60; }
  }
  function weatherLabel(id, night) {
    const w = WEATHER[id] || WEATHER.clear;
    return { icon: (night && w.nightIcon) || w.icon, label: (night && w.nightLabel) || w.label };
  }

  // 英文版（作品集）：城市、國家、天氣換成英文（字串表 place.<id>／country.<id>／wx.<id>[.night]）；中文版不動
  const I18N = window.I18N;
  if (I18N && I18N.en) {
    PLACES.forEach((p) => { if (I18N.has('place.' + p.id)) p.name = I18N.t('place.' + p.id); if (I18N.has('country.' + p.id)) p.country = I18N.t('country.' + p.id); });
    Object.entries(WEATHER).forEach(([id, w]) => { if (I18N.has('wx.' + id)) w.label = I18N.t('wx.' + id); if (w.nightLabel && I18N.has('wx.' + id + '.night')) w.nightLabel = I18N.t('wx.' + id + '.night'); });
  }

  window.PLACES = { list: PLACES, WEATHER, byId, placeFor, weatherFor, pickWeather, hourIn, weatherLabel, dateKey };
})();
