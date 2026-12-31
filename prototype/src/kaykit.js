// KayKit（CC0，Kay Lousberg，www.kaylousberg.com）共用工具：比例、家具幾何、色票貼圖、推出描邊材質。
// 資料來自 window.KAYKIT_ASSETS（build.py 產生的 dist/kaykit-assets.js）。依賴 THREE、MOCHI。
// 為什麼不用 GLTFLoader 載家具：Artifact 的 CSP 擋 fetch（GLTFLoader 用 fetch 讀圖），而且 world.js 要同步蓋辦公室；
// 家具都是單一 mesh，build.py 直接把頂點陣列存成 base64，這裡同步組回 BufferGeometry。
(function () {
  const T = THREE;
  const { grad } = window.MOCHI;
  const A = window.KAYKIT_ASSETS || null;
  const COLS = 8, BLKS = 4;                      // KayKit 貼圖都是 8 欄 × 4 列的色票（每格一條漸層）
  const TARGET_H = 0.95;                         // 角色頭頂高度（辦公室單位）

  const b64 = (s) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

  // ---------- 比例：騎士頭頂在原始單位是 2.315 → 辦公室裡 0.95；家具跟角色是同一套比例，所以一起縮 ----------
  const charBytes = {};
  let headTop = 2.315;
  if (A) {
    Object.keys(A.chars).forEach((n) => (charBytes[n] = b64(A.chars[n])));
    try {
      const u = charBytes.Knight, dv = new DataView(u.buffer), jlen = dv.getUint32(12, true);
      const doc = JSON.parse(new TextDecoder().decode(u.subarray(20, 20 + jlen)));
      const node = doc.nodes.find((n) => /_Head$/.test(n.name) && n.mesh != null);
      headTop = doc.accessors[doc.meshes[node.mesh].primitives[0].attributes.POSITION].max[1];
    } catch (e) { /* 用預設值 */ }
  }
  const KSCALE = TARGET_H / headTop;

  // ---------- 色票貼圖：上半是家具原本的色票，下半是我們自己塗的色格（部門色椅墊、咖啡色…），所以全部家具共用一個材質 ----------
  const atlasCv = document.createElement('canvas'); atlasCv.width = 1024; atlasCv.height = 2048;
  const atlasTex = new T.CanvasTexture(atlasCv);
  atlasTex.flipY = false; atlasTex.encoding = T.sRGBEncoding; atlasTex.generateMipmaps = false; atlasTex.minFilter = atlasTex.magFilter = T.LinearFilter;
  const swatches = [];                           // 下半部第 i 格的顏色
  let atlasImg = null;
  const TEMPLATE = [7, 0];                        // 白到淺灰的漸層：塗色時保留一點明暗
  function paintSwatch(i) {
    if (!atlasImg) return;
    const g = atlasCv.getContext('2d'), cw = atlasCv.width / COLS, bh = atlasCv.height / 2 / BLKS;
    const c = [i % COLS, BLKS + (Math.floor(i / COLS) % BLKS)];
    const src = g.getImageData(TEMPLATE[0] * cw, TEMPLATE[1] * bh, cw, bh), dst = g.createImageData(cw, bh), col = new T.Color(swatches[i]);
    let sum = 0; for (let k = 0; k < src.data.length; k += 4) sum += src.data[k] * 0.3 + src.data[k + 1] * 0.59 + src.data[k + 2] * 0.11;
    const mean = sum / (src.data.length / 4) || 1;
    for (let k = 0; k < src.data.length; k += 4) {
      const l = src.data[k] * 0.3 + src.data[k + 1] * 0.59 + src.data[k + 2] * 0.11, f = 1 + (l / mean - 1) * 2.2 - (k / src.data.length) * 0.12;
      dst.data[k] = Math.min(255, col.r * 255 * f); dst.data[k + 1] = Math.min(255, col.g * 255 * f); dst.data[k + 2] = Math.min(255, col.b * 255 * f); dst.data[k + 3] = 255;
    }
    g.putImageData(dst, c[0] * cw, c[1] * bh);
    atlasTex.needsUpdate = true;
  }
  function swatch(hex) {
    const h = new T.Color(hex).getHex();
    let i = swatches.indexOf(h);
    if (i < 0) { i = swatches.length; swatches.push(h); paintSwatch(i); }
    return [i % COLS, BLKS + (Math.floor(i / COLS) % BLKS)];   // 回傳大圖上的格子（列 4～7 是下半部）
  }
  const texReady = new Promise((res) => {
    if (!A) { res(); return; }
    const img = new Image();
    img.onload = () => {
      atlasCv.getContext('2d').drawImage(img, 0, 0, 1024, 1024);
      atlasImg = img; swatches.forEach((_, i) => paintSwatch(i)); atlasTex.needsUpdate = true; res();
    };
    img.onerror = () => res();
    img.src = A.tex.furniture;
  });

  // ---------- 材質 ----------
  const material = new T.MeshToonMaterial({ map: atlasTex, gradientMap: grad });
  // 描邊：背面沿法線往外推（單位＝物件空間；家具的幾何已經先縮到辦公室單位，所以 push 就是辦公室單位）
  const outlines = new Map();
  function outline(push = 0.012, skinning = false) {
    const key = push.toFixed(5) + (skinning ? 's' : '');
    if (outlines.has(key)) return outlines.get(key);
    const m = new T.MeshToonMaterial({ color: 0x2e2733, side: T.BackSide, skinning, gradientMap: grad });
    m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += normalize(objectNormal) * ' + push.toFixed(5) + ';'); };
    m.userData.outline = true;
    outlines.set(key, m); return m;
  }

  // ---------- 家具幾何 ----------
  // opts.remap：{ 'c,r': [c2, r2] | hex }：某個原色格改指到另一格（hex → 自動塗一格）；opts.scale：再乘上的比例
  const gcache = new Map();
  function geometry(name, opts = {}) {
    const key = name + '|' + JSON.stringify(opts);
    if (gcache.has(key)) return gcache.get(key);
    const rec = A && A.furn[name]; if (!rec) return null;
    const f32 = (s) => { const u = b64(s); return new Float32Array(u.buffer, u.byteOffset, u.byteLength / 4); };
    const pos = f32(rec.p).slice(), nrm = f32(rec.n).slice(), uv = f32(rec.uv).slice();
    const iu = b64(rec.i), idx = rec.i32 ? new Uint32Array(iu.buffer, iu.byteOffset, iu.byteLength / 4).slice() : new Uint16Array(iu.buffer, iu.byteOffset, iu.byteLength / 2).slice();
    const s = KSCALE * (opts.scale || 1);
    for (let i = 0; i < pos.length; i++) pos[i] *= s;
    const remap = {};
    Object.entries(opts.remap || {}).forEach(([k, v]) => (remap[k] = typeof v === 'number' || typeof v === 'string' ? swatch(v) : v));
    // 每個頂點：屬於哪一格（用三角形中心判斷，避免邊上的頂點算錯格）
    const cellOfV = new Int16Array(uv.length / 2).fill(-1);
    for (let t = 0; t < idx.length; t += 3) {
      let cu = 0, cv = 0; for (let k = 0; k < 3; k++) { cu += uv[idx[t + k] * 2]; cv += uv[idx[t + k] * 2 + 1]; }
      const c = Math.min(COLS - 1, Math.floor((cu / 3) * COLS)), r = Math.min(BLKS - 1, Math.floor((cv / 3) * BLKS));
      for (let k = 0; k < 3; k++) cellOfV[idx[t + k]] = r * COLS + c;
    }
    for (let i = 0; i < uv.length / 2; i++) {
      const cell = cellOfV[i], c = cell % COLS, r = (cell / COLS) | 0, to = remap[c + ',' + r];
      let u = uv[i * 2], v = uv[i * 2 + 1];
      if (to) { u = (u * COLS - c + to[0]) / COLS; v = (v * BLKS - r + to[1]) / BLKS; }
      uv[i * 2] = u; uv[i * 2 + 1] = v * 0.5;             // 大圖是兩倍高：原色票在上半
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    gcache.set(key, geo); return geo;
  }
  // 描邊用的外殼：KayKit 是平面著色（每個面自己的法線），直接沿法線推會在邊上裂開、看起來像一層灰色的殼；
  // 這裡把同一個位置的法線平均，推出去才是完整鼓起來的外殼
  const hulls = new WeakMap();
  function hullGeometry(geo) {
    if (hulls.has(geo)) return hulls.get(geo);
    const pos = geo.attributes.position, n = pos.count, acc = new Map(), keyOf = (i) => Math.round(pos.getX(i) * 2000) + ',' + Math.round(pos.getY(i) * 2000) + ',' + Math.round(pos.getZ(i) * 2000);
    const src = geo.attributes.normal;
    for (let i = 0; i < n; i++) { const k = keyOf(i); const a = acc.get(k) || [0, 0, 0]; a[0] += src.getX(i); a[1] += src.getY(i); a[2] += src.getZ(i); acc.set(k, a); }
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = acc.get(keyOf(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l; }
    const h = new T.BufferGeometry(); h.setAttribute('position', pos); h.setAttribute('normal', new T.BufferAttribute(out, 3)); if (geo.index) h.setIndex(geo.index);
    hulls.set(geo, h); return h;
  }
  // 馬克杯（props/mug_full，原本是野蠻人的木頭啤酒杯）：木頭→白瓷、鐵箍→淺灰、啤酒泡→咖啡
  const mugGeometry = (scale = 1) => geometry('mug_full', { scale, remap: { '5,1': [7, 0], '3,1': [6, 0], '1,3': 0x5a3a28 } });

  window.KAYKIT = { ok: !!A, assets: A, KSCALE, TARGET_H, COLS, BLKS, charBytes, material, outline, geometry, mugGeometry, hullGeometry, swatch, texReady, atlasTex };
})();
