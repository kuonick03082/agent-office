// 人物：KayKit Adventurers（CC0，Kay Lousberg）換成上班族——
// 拿掉奇幻裝備（頭盔／帽子／披風／武器／盾／書）、衣服依骨頭改指到部門色的色格、臉和頭髮保留（可換髮色）、掛辦公配件（識別證、眼鏡、耳麥…）。
// 換裝的做法在 2026-09-12 的比較頁（compare.js，已移除，見 git 2a7ac09）驗證過；這裡是同一套，另外把身體 6 塊合併成 1 個 mesh（少 draw call）。
// 依賴 THREE、GLTFLoader、SkeletonUtils、BufferGeometryUtils、MOCHI、KAYKIT（kaykit.js）。
(function () {
  const T = THREE;
  const { basic, shadowMat, grad } = window.MOCHI;
  const K = window.KAYKIT, A = K.assets || { chars: {}, tex: {}, clips: [] };
  const COLS = K.COLS, BLKS = K.BLKS, KSCALE = K.KSCALE;
  const BODIES = Object.keys(A.chars);

  // ---------- 載入：身體（GLTFLoader，非同步）＋色票（<img>，CSP 擋 fetch） ----------
  const loader = new T.GLTFLoader();
  const SRC = {};
  const loadImg = (url) => new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error('texture')); img.src = url; });
  const ready = (A.chars.Knight ? Promise.all(BODIES.map((n) => Promise.all([
    new Promise((res, rej) => { const u = K.charBytes[n]; loader.parse(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), '', res, rej); }),
    loadImg(A.tex[n]),
  ]).then(([g, img]) => { SRC[n] = g; g.img = img; }))) : Promise.reject(new Error(window.I18N ? window.I18N.t('err.noKaykit') : '沒有 KayKit 資料（先跑 python build.py）'))).then(setup);

  // ---------- 色票工具 ----------
  const cellOf = (u, v) => [Math.min(COLS - 1, Math.max(0, Math.floor(u * COLS))), Math.min(BLKS - 1, Math.max(0, Math.floor(v * BLKS)))];
  const ck = (c) => c[0] + ',' + c[1];
  const lum = (c) => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
  const isSkin = ([r, g, b]) => r > 180 && r > g + 15 && g > b + 10 && r - b > 55;
  function pixels(img) {
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, img.width, img.height);
  }
  const cellColor = (px, c) => {
    const w = px.width, h = px.height, x = Math.floor((c[0] + 0.4) * w / COLS), y = Math.floor((c[1] + 0.5) * h / BLKS), i = (y * w + x) * 4;
    return [px.data[i], px.data[i + 1], px.data[i + 2]];
  };
  // 把樣板格（灰色漸層）照亮度塗成 hex 色，寫到 dst 格
  function copyTemplate(S, D, w, h, tpl, dst, hex) {
    const cw = w / COLS, bh = h / BLKS, col = new T.Color(hex), tc = [col.r * 255, col.g * 255, col.b * 255];
    let sum = 0, n = 0;
    for (let y = 0; y < bh; y++) for (let x = 0; x < cw * 0.7; x++) { const i = ((tpl[1] * bh + y) * w + (tpl[0] * cw + x)) * 4; sum += S[i] * 0.3 + S[i + 1] * 0.59 + S[i + 2] * 0.11; n++; }
    const mean = sum / n || 1;
    for (let y = 0; y < bh; y++) for (let x = 0; x < cw; x++) {
      const si = ((tpl[1] * bh + y) * w + (tpl[0] * cw + x)) * 4, di = ((dst[1] * bh + y) * w + (dst[0] * cw + x)) * 4;
      const k = 1 + ((S[si] * 0.3 + S[si + 1] * 0.59 + S[si + 2] * 0.11) / mean - 1) * 0.8;
      D[di] = Math.min(255, tc[0] * k); D[di + 1] = Math.min(255, tc[1] * k); D[di + 2] = Math.min(255, tc[2] * k); D[di + 3] = 255;
    }
  }

  // ---------- 每個身體分析一次：哪些色格是臉、頭髮、衣服；重新指定 UV 並把 6 塊合併 ----------
  const HAND = /^(hand|handslot)[lr]$/, ARM = /^(upperarm|lowerarm)[lr]$/, WRIST = /^wrist[lr]$/, LEG = /^(upperleg|lowerleg)[lr]$/, FOOT = /^(foot|toes)[lr]$/;
  function analyse(name) {
    const src = SRC[name], px = pixels(src.img);
    const skinned = []; src.scene.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
    const headMesh = skinned.find((o) => /_Head/.test(o.name));
    const used = (mesh) => { const s = new Map(), uv = mesh.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) { const k = ck(cellOf(uv.getX(i), uv.getY(i))); s.set(k, (s.get(k) || 0) + 1); } return s; };
    const colorOfKey = (k) => cellColor(px, k.split(',').map(Number));
    const headUse = used(headMesh);
    const hatCells = new Set(); src.scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && /(Hat|Helmet|Cape)$/.test(o.name)) used(o).forEach((v, k) => hatCells.add(k)); });
    const clothCells = new Set(); skinned.forEach((m) => { if (m !== headMesh) used(m).forEach((n, k) => { if (!isSkin(colorOfKey(k))) clothCells.add(k); }); });
    // 頭上屬於頭本身的格子：皮膚、深色（眼睛眉毛）、沒有被帽子／衣服用到的（頭髮）
    const headOwn = new Set([...headUse.keys()].filter((k) => isSkin(colorOfKey(k)) || lum(colorOfKey(k)) < 0.2 || (!hatCells.has(k) && !clothCells.has(k))));
    let hairCell = null, best = 0;
    headUse.forEach((n, k) => { const c = k.split(',').map(Number); if (headOwn.has(k) && !isSkin(colorOfKey(k)) && n > best && !(c[0] === 2 && c[1] === 0)) { best = n; hairCell = c; } });
    let skinCell = [0, 0]; best = 0;
    if (!(headUse.has('0,0') && isSkin(cellColor(px, [0, 0])))) headUse.forEach((n, k) => { const c = k.split(',').map(Number); if (isSkin(colorOfKey(k)) && n > best) { best = n; skinCell = c; } });
    const reserved = new Set([...headUse.keys()]);
    skinned.forEach((m) => used(m).forEach((n, k) => { if (isSkin(colorOfKey(k))) reserved.add(k); }));
    const free = []; for (let b = BLKS - 1; b >= 0; b--) for (let c = COLS - 1; c >= 0; c--) if (!reserved.has(c + ',' + b)) free.push([c, b]);
    const pick = (i) => free[Math.min(i, free.length - 1)];
    const cells = { shirt: pick(0), shirtDark: pick(1), cuff: pick(2), pants: pick(3), shoes: pick(4), hair: pick(5), skin: skinCell };
    // 比上衣主色暗很多的布料（滾邊、腰帶）→ 深一階的上衣色
    const body = skinned.find((o) => /_Body$/.test(o.name)), bu = used(body); let domK = null; best = 0;
    bu.forEach((n, k) => { if (n > best && !isSkin(colorOfKey(k))) { best = n; domK = k; } });
    const darkCut = domK ? lum(colorOfKey(domK)) * 0.62 : 0.2;
    const geos = skinned.map((mesh) => {
      const role = mesh === headMesh ? 'head' : 'body';
      const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      const uv = geo.attributes.uv, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, bones = mesh.skeleton.bones.map((b) => b.name);
      const hairAttr = new Float32Array(uv.count);            // 1 = 這個三角形是頭髮（換髮色時改指到 hair 格）
      for (let f = 0; f < uv.count; f += 3) {
        const cu = (uv.getX(f) + uv.getX(f + 1) + uv.getX(f + 2)) / 3, cv = (uv.getY(f) + uv.getY(f + 1) + uv.getY(f + 2)) / 3;
        const cell = cellOf(cu, cv), rgb = cellColor(px, cell);
        const vote = {};
        for (let k = 0; k < 3; k++) {
          let bw = -1, bi = 0; for (let q = 0; q < 4; q++) { const w = [sw.getX, sw.getY, sw.getZ, sw.getW][q].call(sw, f + k); if (w > bw) { bw = w; bi = [si.getX, si.getY, si.getZ, si.getW][q].call(si, f + k); } }
          vote[bones[bi]] = (vote[bones[bi]] || 0) + 1;
        }
        const bone = Object.keys(vote).sort((a, b) => vote[b] - vote[a])[0];
        let target = null;
        if (role === 'head') {
          if (!headOwn.has(ck(cell))) target = hairCell || skinCell;       // 帽簷、頭巾的小面 → 頭髮
          if ((target || cell)[0] === (hairCell || [])[0] && (target || cell)[1] === (hairCell || [])[1]) hairAttr.fill(1, f, f + 3);
        } else if (isSkin(rgb)) target = null;
        else if (HAND.test(bone)) target = cells.skin;
        else if (WRIST.test(bone)) target = cells.cuff;
        else if (ARM.test(bone) || bone === 'chest' || bone === 'spine') target = lum(rgb) < darkCut ? cells.shirtDark : cells.shirt;
        else if (bone === 'hips' || LEG.test(bone)) target = cells.pants;
        else if (FOOT.test(bone)) target = cells.shoes;
        if (!target) continue;
        for (let k = 0; k < 3; k++) { const u = uv.getX(f + k), v = uv.getY(f + k); uv.setXY(f + k, (u * COLS - cell[0] + target[0]) / COLS, (v * BLKS - cell[1] + target[1]) / BLKS); }
      }
      geo.setAttribute('hair', new T.BufferAttribute(hairAttr, 1));
      Object.keys(geo.attributes).forEach((a) => { if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'hair'].includes(a)) geo.deleteAttribute(a); });
      return geo;
    });
    const merged = T.BufferGeometryUtils.mergeBufferGeometries(geos);
    // 換髮色的版本：頭髮三角形改指到 hair 格
    const hairGeo = merged.clone(); {
      const uv = hairGeo.attributes.uv, h = hairGeo.attributes.hair, hc = hairCell || skinCell;
      for (let i = 0; i < uv.count; i++) if (h.getX(i) > 0.5) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, (u * COLS - hc[0] + cells.hair[0]) / COLS, (v * BLKS - hc[1] + cells.hair[1]) / BLKS); }
    }
    [merged, hairGeo].forEach((g) => { g.deleteAttribute('hair'); g.computeBoundingSphere(); });
    const hc = cellColor(px, hairCell || skinCell), hairHex = (hc[0] << 16) | (hc[1] << 8) | hc[2];
    return { px, cells, merged, hairGeo, hairHex, geom: measure(src) };
  }

  // 配件要用的尺寸（骨頭座標、原始單位），從綁定姿勢量
  function measure(src) {
    const scene = src.scene; scene.updateMatrixWorld(true);
    const parts = []; scene.traverse((o) => { if (o.isSkinnedMesh) parts.push(o); });
    const headMesh = parts.find((o) => /_Head/.test(o.name)), bodyMesh = parts.find((o) => /_Body$/.test(o.name));
    const head = scene.getObjectByName('head'), chest = scene.getObjectByName('chest');
    const hw = new T.Vector3(), cw = new T.Vector3(); head.getWorldPosition(hw); chest.getWorldPosition(cw);
    const pos = headMesh.geometry.attributes.position, uv = headMesh.geometry.attributes.uv, bb = new T.Box3(), p = new T.Vector3();
    let ey = 0, ez = -1e9, ex = 0, en = 0;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(headMesh.matrixWorld); bb.expandByPoint(p);
      const c = cellOf(uv.getX(i), uv.getY(i)); if (c[0] === 2 && c[1] === 0) { ey += p.y; ex += Math.abs(p.x); en++; ez = Math.max(ez, p.z); }
    }
    const bpos = bodyMesh.geometry.attributes.position; let front = -1e9, neck = -1e9;
    for (let i = 0; i < bpos.count; i++) { p.fromBufferAttribute(bpos, i).applyMatrix4(bodyMesh.matrixWorld); if (p.y > cw.y - 0.1) front = Math.max(front, p.z); neck = Math.max(neck, p.y); }
    return {
      headMin: bb.min.clone().sub(hw).toArray().map((v) => +v.toFixed(3)), headMax: bb.max.clone().sub(hw).toArray().map((v) => +v.toFixed(3)),
      eyeY: (en ? ey / en : hw.y + 0.4) - hw.y, eyeZ: (en ? ez : bb.max.z) - hw.z, eyeX: en ? Math.max(0.1, ex / en * 0.92) : 0.16,
      headHalfW: (bb.max.x - bb.min.x) / 2, headTop: bb.max.y - hw.y, earY: (bb.max.y + bb.min.y) / 2 - hw.y,
      chestFront: front - cw.z, neckY: neck - cw.y,
    };
  }

  // ---------- 共用：動畫、描邊、坐姿量測 ----------
  const CLIPS = {};
  let OL_SKIN = null, OL_ACC = null, INFO = {}, BODY = {};
  function setup() {
    const clips = SRC.Knight.animations;
    // 原地播放：根骨頭的水平位移歸零（走路不會漂走；坐姿的前後位移也一起拿掉，椅子位置才固定）
    clips.forEach((c) => c.tracks.forEach((tr) => { if (/^root\.position$/.test(tr.name)) for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = 0; tr.values[i + 2] = 0; } }));
    clips.forEach((c) => (CLIPS[c.name] = c));
    OL_SKIN = K.outline(0.013 / KSCALE, true); OL_ACC = K.outline(0.011 / KSCALE, false);
    BODIES.forEach((n) => (BODY[n] = analyse(n)));
    // 坐姿：臀部在根骨頭的哪裡（辦公室單位）→ 椅面高度、椅子要往後放多少
    const probe = T.SkeletonUtils.clone(SRC.Knight.scene); probe.scale.setScalar(KSCALE);
    const mx = new T.AnimationMixer(probe); mx.clipAction(CLIPS.Sit_Chair_Idle).play(); mx.update(0.01); probe.updateMatrixWorld(true);
    const hp = new T.Vector3(); probe.getObjectByName('hips').getWorldPosition(hp);
    INFO.sitHips = hp.toArray().map((v) => +v.toFixed(4));
    window.PEOPLE.sit = { hipsY: hp.y, hipsZ: hp.z };
  }

  // ---------- 配件：簡單幾何合併成一個 mesh（頂點色），掛在骨頭上 ----------
  function bake(bone, parts, outline = true) {
    const geos = parts.map(([geo, color, m, srgb]) => {
      const g = (geo.index ? geo.toNonIndexed() : geo.clone()); g.applyMatrix4(m);
      Object.keys(g.attributes).forEach((a) => { if (a !== 'position' && a !== 'normal') g.deleteAttribute(a); });
      // srgb：頭髮、臉的顏色要跟身體貼圖（sRGB）一樣深，所以先轉成線性；舊的配件照原本的調過的樣子
      const c = srgb ? new T.Color(color).convertSRGBToLinear() : new T.Color(color), arr = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
      g.setAttribute('color', new T.BufferAttribute(arr, 3)); return g;
    });
    const geo = T.BufferGeometryUtils.mergeBufferGeometries(geos);
    const mesh = new T.Mesh(geo, ACC_MAT); if (outline) mesh.add(new T.Mesh(geo, OL_ACC)); bone.add(mesh); return mesh;
  }
  const ACC_MAT = new T.MeshToonMaterial({ vertexColors: true, gradientMap: grad });
  const HIT_GEO = new T.CylinderGeometry(0.3, 0.3, 1.05, 8), HIT_MAT = new T.MeshBasicMaterial({ visible: false });
  const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
  const ACC = {
    badge(p, g, c) {           // 識別證：頸繩（部門色）＋白卡
      p.chest.push([new T.TorusGeometry(0.2, 0.018, 6, 24), c, M4(0, g.neckY, 0.02, Math.PI / 2 + 0.35, 0, 0, 1, 0.85, 1)]);
      [-1, 1].forEach((s) => p.chest.push([new T.BoxGeometry(0.03, 0.3, 0.012), c, M4(s * 0.08, g.neckY - 0.16, g.chestFront - 0.01, 0, 0, s * 0.25)]));
      const cy = g.neckY - 0.38, cz = g.chestFront + 0.02;
      p.chest.push([new T.BoxGeometry(0.17, 0.22, 0.02), 0xffffff, M4(0, cy, cz)], [new T.BoxGeometry(0.17, 0.06, 0.022), c, M4(0, cy + 0.08, cz + 0.001)],
        [new T.BoxGeometry(0.1, 0.018, 0.022), 0x9aa3b0, M4(0, cy - 0.03, cz + 0.002)], [new T.BoxGeometry(0.07, 0.018, 0.022), 0x9aa3b0, M4(0, cy - 0.07, cz + 0.002)]);
    },
    glasses(p, g) {
      const ink = 0x241e29, y = g.eyeY, z = g.eyeZ + 0.03, ex = g.eyeX;
      [-1, 1].forEach((s) => p.head.push([new T.TorusGeometry(0.075, 0.015, 6, 20), ink, M4(s * ex, y, z)]));
      p.head.push([new T.BoxGeometry(Math.max(0.02, ex * 2 - 0.15), 0.016, 0.016), ink, M4(0, y + 0.02, z)]);
      [-1, 1].forEach((s) => p.head.push([new T.BoxGeometry(0.016, 0.016, 0.34), ink, M4(s * (ex + 0.075), y + 0.01, z - 0.17)]));
    },
    headset(p, g, c, mic = true) {
      const dark = 0x2a2f38, hw = g.headHalfW + 0.03;
      p.head.push([new T.TorusGeometry(hw, 0.03, 8, 28, Math.PI), dark, M4(0, g.earY, 0, 0, 0, 0, 1, (g.headTop - g.earY + 0.03) / hw, 1)]);
      [-1, 1].forEach((s) => p.head.push([new T.CylinderGeometry(0.1, 0.1, 0.07, 16), c, M4(s * hw, g.earY, 0, 0, 0, Math.PI / 2)]));
      if (mic) {
        p.head.push([new T.CylinderGeometry(0.014, 0.014, 0.36, 6), dark, M4(-(g.headHalfW - 0.02), g.earY - 0.14, 0.17, 1.05, 0, 0.25)]);
        p.head.push([new T.SphereGeometry(0.035, 10, 8), dark, M4(-(g.headHalfW - 0.12), g.earY - 0.24, 0.32)]);
      }
    },
    headphones(p, g, c) { ACC.headset(p, g, c, false); },
    cap(p, g, c) {             // 棒球帽（部門色）：野蠻人光頭／送信員；有新髮型時帽子大一圈、蓋住整個頭頂（不然會從頭髮裡露出一塊）
      const r = g.headHalfW * (g.style ? 1.1 : 0.98), top = g.headTop + (g.style ? 0.07 : 0);
      p.head.push([new T.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), c, M4(0, top - r * 0.72, -0.02, 0, 0, 0, 1, 0.62, g.style ? 1.0 : 1.02)]);
      p.head.push([new T.CylinderGeometry(r * 0.62, r * 0.62, 0.03, 18, 1, false, -Math.PI / 2, Math.PI), c, M4(0, top - r * 0.72, r * 0.72, 0.08, 0, 0)]);
      p.head.push([new T.SphereGeometry(0.035, 8, 6), 0xffffff, M4(0, top - r * 0.08, -0.02)]);
    },
    camera(p, g) {
      p.chest.push([new T.BoxGeometry(0.28, 0.18, 0.12), 0x3a3f48, M4(0, g.neckY - 0.42, g.chestFront + 0.06)]);
      p.chest.push([new T.CylinderGeometry(0.06, 0.06, 0.08, 14), 0x1c2230, M4(0, g.neckY - 0.42, g.chestFront + 0.15, Math.PI / 2)]);
      [-1, 1].forEach((s) => p.chest.push([new T.BoxGeometry(0.025, 0.4, 0.012), 0x2a2f38, M4(s * 0.1, g.neckY - 0.18, g.chestFront - 0.02, 0, 0, s * 0.3)]));
    },
    ribbon(p, g, c) {          // 髮夾／蝴蝶結：配件色太灰太暗時改用珊瑚粉
      const col = new T.Color(c), hsl = {}; col.getHSL(hsl);
      const hex = hsl.s < 0.3 || hsl.l < 0.35 ? 0xe8687f : c;
      const m = ribbonAt(g);
      RIBBON_PART.forEach((geo, i) => p.head.push([geo, i === 2 ? new T.Color(hex).multiplyScalar(0.8).getHex() : hex, m]));
    },
    book(p) {                  // 研究員抱著一本書（左手）
      p.handL.push([new T.BoxGeometry(0.34, 0.08, 0.44), 0x4b74c8, M4(0.05, 0.12, 0.05)], [new T.BoxGeometry(0.3, 0.07, 0.42), 0xfff8ec, M4(0.07, 0.12, 0.05)]);
    },
  };

  // ---------- 髮型（2026-09-13）：低面數的頭髮殼，掛在 head 骨頭上，跟配件合併成同一個 mesh（不多 draw call） ----------
  // 殼＝圓角方塊形的頭頂（超橢球，貼著 KayKit 方方的頭）＋往下垂的「裙擺」（側邊、後面各自的長度；前面是瀏海）。
  // 原本烤在頭上的頭髮一律換成同一個髮色，所以從殼底下露出來也看不出來。
  // 座標：head 骨頭空間（原始單位），+y 上、+z 臉朝的方向；g＝measure() 量到的頭的尺寸。
  const DEG = Math.PI / 180;
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // end(φ)：φ＝繞 y 軸的角度（0＝正前方）→ 這一欄從頭頂往下到哪裡；0～1 是頭頂（1＝赤道），1 以上是往下垂的長度（每 1 ＝ DROP 單位）
  function hood(g, o) {
    const N = 48, M1 = 8, M2 = 7, P = 3, DROP = 0.5;
    const eq = o.eq != null ? o.eq : 0.42;
    const a = g.headHalfW + (o.pad != null ? o.pad : 0.04), b = Math.max(0.5, g.headMax[1] - eq) + 0.035, cf = g.headMax[2] + 0.035, cb = Math.min(0.6, -g.headMin[2] + 0.05);
    const pos = [], nrm = [], idx = [];
    const surf = (dx, dy, dz) => {                       // 沿方向 d 打到超橢球的點與法線
      const c = dz >= 0 ? cf : cb;
      const t = Math.pow(Math.pow(Math.abs(dx / a), P) + Math.pow(Math.abs(dy / b), P) + Math.pow(Math.abs(dz / c), P), -1 / P);
      const x = dx * t, y = dy * t, z = dz * t;
      const n = new T.Vector3(Math.sign(x) * Math.pow(Math.abs(x / a), P - 1) / a, Math.sign(y) * Math.pow(Math.abs(y / b), P - 1) / b, Math.sign(z) * Math.pow(Math.abs(z / c), P - 1) / c).normalize();
      return [x, y + eq, z, n];
    };
    for (let j = 0; j <= N; j++) {
      const ph = -Math.PI + (j / N) * Math.PI * 2, e = o.end(ph), sx = Math.sin(ph), sz = Math.cos(ph);
      const domeEnd = Math.min(1, e);
      for (let i = 0; i <= M1; i++) {
        const th = (i / M1) * domeEnd * Math.PI / 2;
        const [x, y, z, n] = surf(Math.sin(th) * sx + (i === 0 ? 1e-4 * sx : 0), Math.cos(th), Math.sin(th) * sz + (i === 0 ? 1e-4 * sz : 0));
        pos.push(x, y, z); nrm.push(n.x, n.y, n.z);
      }
      const [ex, , ez, en] = surf(sx, 0, sz);
      if (e <= 1) {                                       // 沒有往下垂（瀏海那幾欄）：裙擺的點全部疊在頭頂最後一點（面積 0，不會多出一片蓋住額頭）
        const k = pos.length - 3;
        for (let i = 1; i <= M2; i++) { pos.push(pos[k], pos[k + 1], pos[k + 2]); nrm.push(nrm[k], nrm[k + 1], nrm[k + 2]); }
        continue;
      }
      for (let i = 1; i <= M2; i++) {
        const u = (i / M2) * Math.max(0, e - 1), f = 1 + u * (o.flare || 0) + (o.tuck ? -o.tuck * smooth(0.5, 1, i / M2) : 0);
        const hn = new T.Vector3(en.x, 0, en.z).normalize();
        pos.push(ex * f, eq - u * DROP, ez * f); nrm.push(hn.x, hn.y, hn.z);
      }
    }
    const R = M1 + M2 + 1;
    for (let j = 0; j < N; j++) for (let i = 0; i < R - 1; i++) {
      const p0 = j * R + i, p1 = p0 + 1, q0 = p0 + R, q1 = q0 + 1;
      idx.push(p0, p1, q0, p1, q1, q0);
    }
    // 垂下來那一段加一層內面（往內縮一點、法線朝內）：從斜側面看得到頭髮內側，不然只看到灰色的描邊
    const base = pos.length / 3, R2 = M2 + 1;
    for (let j = 0; j <= N; j++) for (let i = M1; i < R; i++) {
      const k = (j * R + i) * 3;
      pos.push(pos[k] - nrm[k] * 0.03, pos[k + 1] - nrm[k + 1] * 0.03, pos[k + 2] - nrm[k + 2] * 0.03); nrm.push(-nrm[k], -nrm[k + 1], -nrm[k + 2]);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < R2 - 1; i++) {
      const p0 = base + j * R2 + i, p1 = p0 + 1, q0 = p0 + R2, q1 = q0 + 1;
      idx.push(p0, q0, p1, p1, q0, q1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3)); geo.setIndex(idx);
    return geo;
  }
  // 一束頭髮（馬尾、雙馬尾）：沿曲線、半徑一路變細的管子，末端收尖
  function tube(points, radii, flat = 1) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), K = 14, RS = 10;
    const fr = curve.computeFrenetFrames(K, false), pos = [], nrm = [], idx = [];
    const rAt = (t) => { const s = t * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(s)), f = s - i; return radii[i] * (1 - f) + radii[i + 1] * f; };
    for (let k = 0; k <= K; k++) {
      const t = k / K, c = curve.getPointAt(t), r = rAt(t), N0 = fr.normals[k], B0 = fr.binormals[k];
      for (let s = 0; s <= RS; s++) {
        const an = (s / RS) * Math.PI * 2, cx = Math.cos(an), sy = Math.sin(an);
        const n = new T.Vector3().addScaledVector(N0, cx).addScaledVector(B0, sy * flat).normalize();
        pos.push(c.x + (N0.x * cx + B0.x * sy * flat) * r, c.y + (N0.y * cx + B0.y * sy * flat) * r, c.z + (N0.z * cx + B0.z * sy * flat) * r); nrm.push(n.x, n.y, n.z);
      }
    }
    for (let k = 0; k < K; k++) for (let s = 0; s < RS; s++) { const a0 = k * (RS + 1) + s, a1 = a0 + 1, b0 = a0 + RS + 1, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3)); geo.setIndex(idx);
    return geo;
  }
  const I4 = new T.Matrix4();
  // 瀏海：正面一排小鋸齒
  const bangs = (ph, base, amp = 0.07, n = 5) => base + amp * Math.abs(Math.sin((ph / (40 * DEG)) * n * Math.PI / 2));
  // 前 → 側 → 後的長度：front(φ)、側邊 side、後面 back；fw＝瀏海的寬度（度）
  const profile = (front, side, back, fw = 40, sw = 62) => (ph) => {
    const A = Math.abs(ph) / DEG;
    if (A <= fw) return front(ph);
    if (A <= sw) return front(Math.sign(ph) * fw * DEG) + (side - front(Math.sign(ph) * fw * DEG)) * smooth(fw, sw, A);
    return side + (back - side) * smooth(100, 150, A);
  };
  // 髮型名稱（面板用）與做法；每個都回傳要併進頭上 mesh 的零件
  const STYLE_NAMES = Object.fromEntries(['long', 'ponytail', 'twin', 'bun', 'bob'].map((k) => [k, window.I18N ? window.I18N.t('looks.style.' + k) : k]));   // 名字在字串表（i18n.js）
  const HAIR_CACHE = new Map();
  const STYLES = {
    long(g, hex) {
      return [[hood(g, { end: profile((ph) => bangs(ph, 0.88, 0.08), 2.25, 3.1), flare: 0.035 }), hex, I4]];
    },
    bob(g, hex) {
      return [[hood(g, { end: profile((ph) => bangs(ph, 0.89, 0.07, 6), 1.72, 1.78, 40, 58), flare: 0.1, tuck: 0.05 }), hex, I4]];
    },
    ponytail(g, hex) {
      const top = g.headMax[1], back = g.headMin[2];
      return [[hood(g, { end: profile((ph) => bangs(ph, 0.87, 0.08), 1.22, 1.45), flare: 0 }), hex, I4],
        [tube([[0, top - 0.1, back - 0.02], [0, top - 0.02, back - 0.3], [0.03, top - 0.32, back - 0.48], [-0.03, top - 0.8, back - 0.44], [0.02, top - 1.18, back - 0.32]], [0.15, 0.2, 0.21, 0.15, 0.02], 1), hex, I4],
        [new T.TorusGeometry(0.14, 0.055, 6, 14), 0x3a2f3a, M4(0, top - 0.04, back - 0.2, 1.0, 0, 0)]];
    },
    twin(g, hex) {
      const top = g.headMax[1], w = g.headHalfW;
      const out = [[hood(g, { end: profile((ph) => bangs(ph, 0.88, 0.08), 1.25, 1.45), flare: 0 }), hex, I4]];
      [-1, 1].forEach((s) => {
        out.push([tube([[s * (w - 0.05), top - 0.2, -0.12], [s * (w + 0.22), top - 0.2, -0.2], [s * (w + 0.38), top - 0.55, -0.22], [s * (w + 0.36), top - 1.0, -0.18], [s * (w + 0.26), top - 1.32, -0.12]], [0.14, 0.17, 0.16, 0.11, 0.02], 0.85), hex, I4]);
        out.push([new T.TorusGeometry(0.11, 0.045, 6, 14), 0x3a2f3a, M4(s * (w + 0.1), top - 0.2, -0.16, 0, 0, Math.PI / 2 - s * 0.2)]);
      });
      return out;
    },
    bun(g, hex) {
      const top = g.headMax[1];
      return [[hood(g, { end: profile((ph) => bangs(ph, 0.85, 0.07, 4), 1.2, 1.45), flare: 0 }), hex, I4],
        [new T.SphereGeometry(0.27, 16, 12), hex, M4(0, top + 0.12, -0.28, 0, 0, 0, 1, 0.92, 1)],
        [new T.TorusGeometry(0.2, 0.045, 6, 16), 0x3a2f3a, M4(0, top + 0.02, -0.24, Math.PI / 2 - 0.5, 0, 0)]];
    },
  };
  // 髮夾／蝴蝶結的位置跟著髮型（馬尾、雙馬尾綁在髮圈上，包包頭在丸子旁邊，其他在右上方）
  function ribbonAt(g) {
    const top = g.headMax[1], w = g.headHalfW, st = g.style;
    if (st === 'ponytail') return M4(0, top - 0.02, g.headMin[2] - 0.2, -0.9, 0, 0);
    if (st === 'twin') return M4(-(w + 0.12), top - 0.1, -0.1, 0, -Math.PI / 2, 0, 0.8, 0.8, 0.8);
    if (st === 'bun') return M4(0.18, top + 0.08, -0.05, -0.2, 0.5, 0.2, 0.8, 0.8, 0.8);
    return M4(-(w - 0.02), top - 0.08, 0.28, -0.1, -0.75, 0.35);
  }
  const RIBBON_PART = (() => {
    const wing = (s) => { const c = new T.ConeGeometry(0.11, 0.2, 4); c.applyMatrix4(M4(s * 0.1, 0, 0, 0, 0, s * Math.PI / 2, 1, 1, 0.45)); return c; };
    return [wing(-1), wing(1), new T.SphereGeometry(0.055, 8, 6)];
  })();
  // 可愛一點的臉：臉頰淡淡的腮紅（另外一個不描邊的小 mesh）。試過外眼角加睫毛：配上 KayKit 原本的粗眉毛像在生氣，拿掉
  function cuteFace(p, g) {
    const y = g.eyeY, z = g.eyeZ, ex = g.eyeX;
    [-1, 1].forEach((s) => {
      p.face.push([new T.SphereGeometry(0.07, 10, 5), 0xf49aa0, M4(s * (ex + 0.11), y - 0.12, z - 0.004, 0, 0, 0, 1, 0.6, 0.25), true]);
    });
  }

  // 動作 → KayKit 動畫
  const MAP = { walk: 'Walking_A', type: 'Sit_Chair_Idle', sit: 'Sit_Chair_Idle', sleep: 'Sit_Chair_Idle', coffee: 'Use_Item', cheer: 'Cheer', chat: 'Interact', worry: 'Walking_B',
    scratch: 'Interact', queue: 'Idle', drop: 'PickUp', write: 'Interact', stretch: 'Idle', wave: 'Idle', idle: 'Idle' };
  const SEATED = new Set(['type', 'sleep', 'sit']);
  const SIT_FWD = 0.07;               // 坐下時整個人往桌子挪一點（椅子也放在這裡）

  function textSprite(txt, color) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'); g.font = '700 90px "IBM Plex Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color; g.fillText(txt, 64, 70);
    return new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false }));
  }
  let SIGN_TEX = null;
  function signBoard() {
    const g = new T.Group();
    if (!SIGN_TEX) {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96;
      const x = cv.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 96);
      x.strokeStyle = '#f5a05a'; x.lineWidth = 10; x.strokeRect(5, 5, 118, 86);
      x.fillStyle = '#e07a2e'; x.font = '700 70px "IBM Plex Mono", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('!', 64, 52);
      SIGN_TEX = new T.CanvasTexture(cv);
    }
    const pole = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.8, 8), window.MOCHI.toon(0x8a929e)); pole.position.y = 0.4; g.add(pole);
    const board = new T.Mesh(new T.PlaneGeometry(0.38, 0.28), basic(0xffffff, { map: SIGN_TEX, side: T.DoubleSide })); board.position.y = 0.92; g.add(board);
    return g;
  }

  class Person {
    // look：{ body: 'Knight'…, color: 上衣, pants, hair: 髮色或 null（保留原色）, acc: ['badge', 'glasses', …], accent: 配件色 }
    constructor(look) {
      const name = SRC[look.body] ? look.body : 'Knight', src = SRC[name], info = BODY[name];
      this.root = new T.Group(); this.body = new T.Group(); this.root.add(this.body);
      this.root.userData.person = true;   // 遮擋檢查不把人當牆
      const obj = T.SkeletonUtils.clone(src.scene); obj.scale.setScalar(KSCALE); this.body.add(obj); this.obj = obj;
      const skinned = [], statics = [];
      obj.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); else if (o.isMesh) statics.push(o); });
      statics.forEach((o) => o.parent.remove(o));                       // 奇幻裝備全拿掉
      // 衣服：這個人的色票（上衣、深一階、袖口、褲子、鞋、頭髮）
      const cv = document.createElement('canvas'); cv.width = info.px.width; cv.height = info.px.height;
      const g2 = cv.getContext('2d'), out = g2.createImageData(cv.width, cv.height); out.data.set(info.px.data);
      const tpl = [3, 0], col = new T.Color(look.color != null ? look.color : 0x8a929e);
      const paint = (cell, hex) => copyTemplate(info.px.data, out.data, cv.width, cv.height, tpl, cell, hex);
      paint(info.cells.shirt, col.getHex()); paint(info.cells.shirtDark, col.clone().multiplyScalar(0.72).getHex()); paint(info.cells.cuff, col.clone().multiplyScalar(0.6).getHex());
      paint(info.cells.pants, look.pants != null ? look.pants : 0x3b4458); paint(info.cells.shoes, 0x2e2a2b);
      const style = STYLES[look.style] ? look.style : null;
      const hairHex = look.hair != null ? new T.Color(look.hair).getHex() : info.hairHex;
      if (look.hair != null) paint(info.cells.hair, look.hair);
      this.look = look;
      g2.putImageData(out, 0, 0);
      const map = new T.CanvasTexture(cv); map.flipY = false; map.encoding = T.sRGBEncoding; map.generateMipmaps = false; map.minFilter = map.magFilter = T.LinearFilter;
      this.map = map;
      const main = skinned.find((o) => /_Body$/.test(o.name)) || skinned[0];
      skinned.forEach((o) => { if (o !== main) o.parent.remove(o); });
      main.geometry = look.hair != null ? info.hairGeo : info.merged;
      main.frustumCulled = false;
      main.material = new T.MeshToonMaterial({ map, gradientMap: grad, skinning: true });
      const hull = new T.SkinnedMesh(main.geometry, OL_SKIN); hull.frustumCulled = false; hull.bind(main.skeleton, main.bindMatrix); main.add(hull);
      this.skinned = [main];
      this.bones = { head: obj.getObjectByName('head'), chest: obj.getObjectByName('chest'), spine: obj.getObjectByName('spine'), handR: obj.getObjectByName('handslotr'), handL: obj.getObjectByName('handslotl'),
        armL: obj.getObjectByName('upperarml'), armR: obj.getObjectByName('upperarmr'), foreL: obj.getObjectByName('lowerarml'), foreR: obj.getObjectByName('lowerarmr') };
      // 配件
      // 配件；有新髮型時，戴在頭上的（耳麥、耳機、帽子）放大一點蓋在頭髮外面
      const parts = { head: [], chest: [], handL: [], face: [] }, accent = look.accent != null ? look.accent : col.getHex();
      const g0 = info.geom, ga = style ? Object.assign({}, g0, { headHalfW: g0.headHalfW + 0.08, headTop: g0.headTop + 0.07, style }) : Object.assign({}, g0, { style: null });
      if (style) {
        const key = name + '|' + style;                                   // 同一個身體＋髮型的幾何只做一次（顏色在合併時才上）
        if (!HAIR_CACHE.has(key)) HAIR_CACHE.set(key, STYLES[style](g0, -1));
        HAIR_CACHE.get(key).forEach(([geo, c, m]) => parts.head.push([geo, c === -1 ? hairHex : c, m, c === -1]));
      }
      if (look.cute) cuteFace(parts, g0);
      (look.acc || []).forEach((a) => ACC[a] && ACC[a](parts, a === 'glasses' ? g0 : ga, accent));
      this.baked = [];
      Object.entries(parts).forEach(([b, list]) => { if (b !== 'face' && list.length && this.bones[b]) this.baked.push(bake(this.bones[b], list)); });
      if (parts.face.length) { const fm = bake(this.bones.head, parts.face, false); fm.userData.noShadow = true; this.baked.push(fm); }   // 腮紅不描邊（描邊會變成一圈黑框，像眼鏡）
      // 咖啡時手上的馬克杯（handslot 在待機姿勢：+x 朝下、+y 朝前、+z 朝外）
      const mg = K.mugGeometry(0.55 / KSCALE * KSCALE);
      this.mug = new T.Mesh(mg, K.material); this.mug.add(new T.Mesh(K.hullGeometry(mg), K.outline(0.011)));
      const mm = new T.Matrix4().makeBasis(new T.Vector3(0, -1, 0), new T.Vector3(-1, 0, 0), new T.Vector3(0, 0, -1));
      this.mug.quaternion.setFromRotationMatrix(mm); this.mug.scale.setScalar(1 / KSCALE); this.mug.position.set(0.02, 0.15, 0);
      if (this.bones.handR) this.bones.handR.add(this.mug);

      this.mixer = new T.AnimationMixer(obj); this.actions = {};
      Object.values(CLIPS).forEach((c) => (this.actions[c.name] = this.mixer.clipAction(c)));
      this.sign = signBoard(); this.sign.position.set(-0.36, 0, 0.05); this.body.add(this.sign);
      this.zs = [0, 1, 2].map(() => { const z = textSprite('z', '#8a93a1'); this.root.add(z); return z; });
      this.stars = [0, 1, 2, 3, 4].map(() => { const s = new T.Mesh(new T.OctahedronGeometry(0.05), basic(0xf5c83a, { transparent: true })); this.root.add(s); return s; });
      this.shadow = new T.Mesh(new T.PlaneGeometry(0.8, 0.8), shadowMat); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = 0.014; this.root.add(this.shadow);
      // 點選用：看不見的圓柱（跟著坐下往前挪的 body 走）；點人物開「換造型」
      this.hit = new T.Mesh(HIT_GEO, HIT_MAT); this.hit.position.y = 0.5; this.body.add(this.hit);
      this.anim = null; this.animT = 0; this.walkPhase = 0; this.off = Math.random() * 3; this.clip = null;
      this.mixer.update(Math.random() * 0.5);
      this.setAnim('idle');
    }
    // 換造型時丟掉舊的：只釋放這個人自己的東西（共用的身體幾何、描邊材質、馬克杯不動）
    dispose() {
      const keepGeo = new Set([HIT_GEO, this.mug.geometry]), keepMat = new Set([OL_SKIN, OL_ACC, ACC_MAT, K.material, shadowMat, HIT_MAT]);
      Object.values(BODY).forEach((b) => { keepGeo.add(b.merged); keepGeo.add(b.hairGeo); });
      this.root.traverse((o) => {
        if (o.geometry && !o.isSprite && !keepGeo.has(o.geometry) && !o.material.userData.outline) o.geometry.dispose();   // Sprite 的幾何是 three.js 全部共用的
        const mats = o.material ? [].concat(o.material) : [];
        mats.forEach((m) => { if (keepMat.has(m) || m.userData.outline) return; if (m.map && m.map !== SIGN_TEX) m.map.dispose(); m.dispose(); });
      });
      this.skinned.forEach((m) => m.skeleton && m.skeleton.dispose());          // 骨頭貼圖（每個人一張）
      this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.obj);
    }
    // 馬上完整做出現在的動作（不淡入）：換造型重蓋時、預覽排排站時，不會閃一下 T-pose
    snap() {
      Object.values(this.actions).forEach((x) => { if (x !== this.clip) x.stop(); });
      if (this.clip) { this.clip.stopFading(); this.clip.setEffectiveWeight(1); }
      this.mixer.update(0.001);
    }
    setAnim(a) {
      if (a === this.anim) return;
      this.anim = a; this.animT = 0;
      const next = this.actions[MAP[a] || 'Idle'];
      if (!next || next === this.clip) return;
      next.reset(); next.setEffectiveTimeScale(a === 'walk' ? 1.15 : a === 'worry' ? 1.3 : 1); next.setEffectiveWeight(1); next.fadeIn(0.2).play();
      if (this.clip) this.clip.fadeOut(0.2);
      this.clip = next;
    }
    update(dt, t) {
      this.animT += dt;
      this.mixer.update(dt);
      const a = this.anim, B = this.bones, k = this.animT;
      let zs = false, sign = false, mug = false, stars = false, hop = 0;
      switch (a) {
        case 'sleep': {                                             // 趴在桌上：上身往前、頭低下
          const br = Math.sin(t * 1.6 + this.off);
          B.spine && B.spine.rotateX(0.35 + br * 0.03); B.head && B.head.rotateX(0.55); zs = true;
          break;
        }
        case 'type': if (B.head) B.head.rotateX(0.12 + Math.sin(t * 2.2 + this.off) * 0.04); break;   // 低頭看螢幕，偶爾點一下頭
        case 'scratch': if (B.head) B.head.rotateZ(0.15 + Math.sin(t * 3) * 0.05); break;
        case 'cheer': stars = true; break;
        case 'queue': { const ph = (t * 1.35 + this.off) % 1; hop = Math.sin(ph * Math.PI) * 0.04; sign = true; this.sign.rotation.z = Math.sin(t * 8.5) * 0.12; break; }
        case 'coffee': mug = true; break;
        case 'stretch': { const s = Math.sin(Math.min(1, k / 1.2) * Math.PI); B.armL && B.armL.rotateZ(-2.4 * s); B.armR && B.armR.rotateZ(2.4 * s); break; }
        case 'wave': if (B.armR) B.armR.rotateZ(2.3 + Math.sin(t * 10) * 0.3); break;
        default: break;
      }
      const seated = SEATED.has(a);
      this.body.position.set(0, hop, seated ? SIT_FWD + (window.PEOPLE.sit ? -window.PEOPLE.sit.hipsZ : 0) : 0);
      this.shadow.scale.setScalar(seated ? 0.85 : 1);
      this.sign.visible = sign; this.mug.visible = mug;
      this.zs.forEach((z, i) => {
        z.visible = zs; if (!zs) return;
        const p = (t * 0.45 + i / 3) % 1;
        z.position.set(0.22 + p * 0.3, 1.0 + p * 0.6, 0.1);
        z.material.opacity = Math.sin(p * Math.PI);
        const sc = 0.12 + p * 0.12; z.scale.set(sc, sc, 1);
      });
      this.stars.forEach((s, i) => {
        s.visible = stars; if (!stars) return;
        const p = (k * 0.9 + i / 5) % 1, ang = (i / 5) * Math.PI * 2 + k;
        s.position.set(Math.cos(ang) * (0.25 + p * 0.3), 1.05 + p * 0.45, Math.sin(ang) * (0.25 + p * 0.3));
        s.material.opacity = 1 - p; s.rotation.y = t * 4;
      });
    }
  }

  // 椅子要放在人坐下後臀部的正下方：從座位（根骨頭的位置）往面向的方向挪 chairOffset()
  const chairOffset = () => SIT_FWD;
  window.PEOPLE = { ready, Person, SIT_FWD, chairOffset, info: () => INFO, bodies: BODIES, geom: (n) => BODY[n] && BODY[n].geom,
    styles: STYLE_NAMES, hairOf: (n) => BODY[n] && '#' + BODY[n].hairHex.toString(16).padStart(6, '0') };
})();
