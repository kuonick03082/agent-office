// 麻糬豆豆角色：身體、表情、部門配件、各種動作。依賴全域 THREE（r128）。
(function () {
  const T = THREE;

  // ---------- shared materials ----------
  const grad = (() => {
    const d = new Uint8Array([105, 105, 105, 255, 185, 185, 185, 255, 255, 255, 255, 255]);
    const t = new T.DataTexture(d, 3, 1, T.RGBAFormat);
    t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  })();
  const cache = new Map();
  const toon = (c) => { const k = 't' + new T.Color(c).getHex(); if (!cache.has(k)) cache.set(k, new T.MeshToonMaterial({ color: c, gradientMap: grad })); return cache.get(k); };
  const basic = (c, o = {}) => new T.MeshBasicMaterial(Object.assign({ color: c }, o));
  const OL = basic(0x2e2733, { side: T.BackSide });
  const INK = basic(0x241e29);
  function mk(geo, mat, x = 0, y = 0, z = 0, outline = 0) {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z);
    if (outline) { const o = new T.Mesh(geo, OL); o.scale.setScalar(1 + outline); m.add(o); }
    return m;
  }
  const sph = (r, a = 20, b = 14) => new T.SphereGeometry(r, a, b);
  const darker = (c, k = 0.8) => new T.Color(c).multiplyScalar(k);

  // soft round contact shadow shared by characters and furniture
  const shadowMat = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(70,45,80,0.55)'); gr.addColorStop(0.6, 'rgba(70,45,80,0.22)'); gr.addColorStop(1, 'rgba(70,45,80,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false });
  })();

  function textSprite(txt, color) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'); g.font = '700 90px "IBM Plex Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color; g.fillText(txt, 64, 70);
    return new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false }));
  }
  function signBoard() {
    const g = new T.Group();
    g.add(mk(new T.CylinderGeometry(0.018, 0.018, 0.72, 8), toon(0x8a929e), 0, 0.36, 0));
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96;
    const x = cv.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 96);
    x.strokeStyle = '#f5a05a'; x.lineWidth = 10; x.strokeRect(5, 5, 118, 86);
    x.fillStyle = '#e07a2e'; x.font = '700 70px "IBM Plex Mono", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('!', 64, 52);
    const w = toon(0xffffff);
    const board = new T.Mesh(new T.BoxGeometry(0.38, 0.28, 0.03), [w, w, w, w, basic(0xffffff, { map: new T.CanvasTexture(cv) }), w]);
    board.position.y = 0.82;
    const bo = new T.Mesh(board.geometry, OL); bo.scale.set(1.06, 1.08, 1.4); board.add(bo);
    g.add(board);
    return g;
  }

  // ---------- accessories ----------
  const ACC = {
    visor(b) { // CFO: green eyeshade
      const band = mk(new T.TorusGeometry(0.27, 0.022, 8, 32), toon(0x2f7d5b), 0, 0.5, 0); band.rotation.x = Math.PI / 2; band.scale.set(1.03, 0.93, 1); b.add(band);
      const brim = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.018, 20, 1, false, -Math.PI / 2, Math.PI), basic(0x3fbf7f, { transparent: true, opacity: 0.7 }));
      brim.position.set(0, 0.5, 0.2); b.add(brim);
    },
    headset(b, phones) { // chief (with mic) / personal (headphones)
      const col = phones ? 0x5a4a8a : 0x2a2f38;
      b.add(mk(new T.TorusGeometry(0.3, phones ? 0.028 : 0.02, 8, 24, Math.PI), toon(col), 0, 0.38, 0, 0.12));
      [-1, 1].forEach((s) => b.add(mk(sph(phones ? 0.095 : 0.07), toon(phones ? 0x9a7ee0 : col), s * 0.33, 0.38, 0, 0.08)));
      if (!phones) {
        const arm = mk(new T.CylinderGeometry(0.01, 0.01, 0.3, 6), toon(col), -0.26, 0.29, 0.15); arm.rotation.set(0.9, 0, 0.5); b.add(arm);
        b.add(mk(sph(0.03), toon(col), -0.15, 0.24, 0.29));
      }
    },
    camera(b) { // family
      b.add(mk(new T.BoxGeometry(0.2, 0.13, 0.08), toon(0x3a3f48), 0, 0.2, 0.33, 0.06));
      const lens = mk(new T.CylinderGeometry(0.045, 0.045, 0.06, 16), toon(0x1c2230), 0, 0.2, 0.39); lens.rotation.x = Math.PI / 2; b.add(lens);
      b.add(mk(new T.BoxGeometry(0.05, 0.025, 0.02), basic(0xffffff), 0.06, 0.28, 0.36));
    },
    badge(b) { // work
      const card = mk(new T.BoxGeometry(0.1, 0.13, 0.012), toon(0xffffff), 0.12, 0.2, 0.315, 0.1); card.rotation.set(-0.3, 0.35, 0); b.add(card);
      const clip = mk(new T.BoxGeometry(0.1, 0.03, 0.014), toon(0x2f64c8), 0.12, 0.26, 0.3); clip.rotation.set(-0.3, 0.35, 0); b.add(clip);
    },
    hardhat(b) { // business
      const g = new T.Group(), y = toon(0xf5c83a);
      g.add(mk(new T.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), y, 0, 0, 0, 0.05));
      g.add(mk(new T.CylinderGeometry(0.26, 0.26, 0.025, 28), y, 0, 0, 0, 0.04));
      g.scale.setScalar(1.35); g.position.y = 0.56; b.add(g);
    },
    tie(b) { // Nick
      const k = toon(0x2f3b55);
      b.add(mk(new T.BoxGeometry(0.06, 0.04, 0.02), k, 0, 0.27, 0.315));
      const t = mk(new T.ConeGeometry(0.045, 0.14, 4), k, 0, 0.19, 0.305); t.rotation.set(0.25, Math.PI / 4, Math.PI); b.add(t);
    },
    cap(b) { // mail carrier
      const k = toon(0x2f3b55);
      b.add(mk(new T.CylinderGeometry(0.22, 0.24, 0.1, 24), k, 0, 0.6, 0, 0.06));
      b.add(mk(new T.CylinderGeometry(0.2, 0.2, 0.02, 20, 1, false, -Math.PI / 2, Math.PI), k, 0, 0.56, 0.16));
    },
    glasses(b) { // researcher
      [-1, 1].forEach((s) => { const r = new T.Mesh(new T.TorusGeometry(0.058, 0.012, 6, 18), INK); r.position.set(s * 0.1, 0.37, 0.305); b.add(r); });
      b.add(mk(new T.BoxGeometry(0.06, 0.012, 0.012), INK, 0, 0.375, 0.315));
      const books = new T.Group(); [0xc2415a, 0x2f64c8, 0x4fa57e].forEach((c, i) => books.add(mk(new T.BoxGeometry(0.26, 0.05, 0.19), toon(c), 0, i * 0.055, 0, 0.05)));
      books.position.set(0, 0.2, 0.36); b.add(books);
    },
  };

  // ---------- character ----------
  class Mochi {
    constructor({ color, acc }) {
      this.root = new T.Group(); this.body = new T.Group(); this.root.add(this.body);
      const b = this.body, c = toon(color), cd = toon(darker(color));
      [-1, 1].forEach((s) => { const f = mk(sph(0.07), cd, s * 0.12, 0.03, 0.1, 0.1); f.scale.set(1.1, 0.5, 1.3); b.add(f); });
      const blob = mk(sph(0.33, 32, 24), c, 0, 0.31, 0, 0.035); blob.scale.set(1.05, 0.95, 0.95); b.add(blob);
      this.hands = [-1, 1].map((s) => { const h = mk(sph(0.06), c, s * 0.34, 0.25, 0.07, 0.1); b.add(h); return h; });

      const face = new T.Group(); face.position.y = 0.31; b.add(face); this.face = face;
      this.eyesN = []; this.eyesH = new T.Group(); this.eyesS = new T.Group(); face.add(this.eyesH, this.eyesS);
      [-1, 1].forEach((s) => {
        const e = new T.Mesh(sph(0.046, 16, 12), INK); e.scale.set(1, 1.3, 0.5); e.position.set(s * 0.1, 0.06, 0.3);
        const h = new T.Mesh(sph(0.017, 10, 8), basic(0xffffff)); h.position.set(0.016, 0.02, 0.035); e.add(h);
        face.add(e); this.eyesN.push(e);
        const arc = new T.TorusGeometry(0.045, 0.013, 6, 18, Math.PI);
        const eh = new T.Mesh(arc, INK); eh.position.set(s * 0.1, 0.05, 0.3); this.eyesH.add(eh);
        const es = new T.Mesh(arc, INK); es.rotation.z = Math.PI; es.position.set(s * 0.1, 0.07, 0.3); this.eyesS.add(es);
      });
      [-1, 1].forEach((s) => { const bl = new T.Mesh(sph(0.042, 12, 8), basic(0xff8fb1, { transparent: true, opacity: 0.8 })); bl.scale.set(1, 0.55, 0.3); bl.position.set(s * 0.19, -0.005, 0.266); face.add(bl); });
      this.mouth = new T.Mesh(new T.TorusGeometry(0.022, 0.008, 6, 12, Math.PI), INK); this.mouth.rotation.z = Math.PI; this.mouth.position.set(0, 0.01, 0.314); face.add(this.mouth);
      this.bubble = new T.Mesh(sph(0.06, 16, 12), basic(0xbfe6ff, { transparent: true, opacity: 0.55 })); this.bubble.position.set(0.07, -0.01, 0.36); face.add(this.bubble);

      this.sign = signBoard(); this.sign.position.set(0.36, 0, 0); b.add(this.sign);
      this.mug = mk(new T.CylinderGeometry(0.045, 0.04, 0.08, 14), toon(0xffffff), 0, 0.04, 0.02, 0.1); this.hands[1].add(this.mug);
      this.zs = [0, 1, 2].map(() => { const z = textSprite('z', '#6b7482'); this.root.add(z); return z; });
      this.stars = [0, 1, 2, 3, 4].map(() => { const s = new T.Mesh(new T.OctahedronGeometry(0.05), basic(0xf5c83a, { transparent: true })); this.root.add(s); return s; });

      if (acc === 'headphones') ACC.headset(b, true); else if (acc && ACC[acc]) ACC[acc](b);
      this.shadow = new T.Mesh(new T.PlaneGeometry(0.85, 0.85), shadowMat); this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = 0.014; this.root.add(this.shadow);
      this.anim = 'idle'; this.animT = 0; this.walkPhase = 0; this.blinkOff = Math.random() * 3;
    }
    setAnim(a) { if (a !== this.anim) { this.anim = a; this.animT = 0; } }
    update(dt, t) {
      this.animT += dt;
      const a = this.anim, b = this.body, H = this.hands, k = this.animT;
      b.position.set(0, 0, 0); b.rotation.set(0, 0, 0); b.scale.set(1, 1, 1);
      H[0].position.set(-0.34, 0.25, 0.07); H[1].position.set(0.34, 0.25, 0.07);
      let eyes = 'n', bubble = false, zs = false, sign = false, mug = false, stars = false;
      const breathe = Math.sin(t * 2 + this.blinkOff);
      switch (a) {
        case 'walk': {
          const p = this.walkPhase, hop = Math.abs(Math.sin(p * Math.PI)), sq = 1 - hop;
          b.position.y = hop * 0.07; b.scale.set(1 + sq * 0.05, 1 - sq * 0.06 + hop * 0.03, 1 + sq * 0.05); b.rotation.x = 0.1;
          H[0].position.z = 0.07 + Math.sin(p * Math.PI) * 0.08; H[1].position.z = 0.07 - Math.sin(p * Math.PI) * 0.08;
          break;
        }
        case 'type': {
          const s = Math.sin(t * 9 + this.blinkOff);
          b.position.y = Math.abs(s) * 0.01; b.scale.set(1 + s * 0.012, 1 - s * 0.018, 1 + s * 0.012); b.rotation.x = 0.06;
          H.forEach((h, i) => h.position.set((i ? 1 : -1) * 0.2, 0.44 + Math.max(0, Math.sin(t * 14 + i * Math.PI)) * 0.05, 0.3));
          break;
        }
        case 'scratch': {
          b.rotation.z = Math.sin(t * 2) * 0.08; b.scale.y = 1 + breathe * 0.01;
          H[1].position.set(0.2 + Math.sin(t * 16) * 0.03, 0.6, 0.12);
          break;
        }
        case 'worry': {
          b.rotation.z = Math.sin(t * 30) * 0.04; b.scale.set(1.03, 0.97, 1.03);
          H[0].position.set(-0.26, 0.38, 0.22); H[1].position.set(0.26, 0.38, 0.22);
          break;
        }
        case 'sleep': {
          b.rotation.x = 0.35 + breathe * 0.03; b.scale.set(1 + breathe * 0.012, 1 + breathe * 0.02, 1 + breathe * 0.012);
          H[0].position.set(-0.24, 0.42, 0.28); H[1].position.set(0.24, 0.42, 0.28);
          eyes = 's'; bubble = true; zs = true;
          this.bubble.scale.setScalar(0.5 + (breathe + 1) * 0.45);
          break;
        }
        case 'cheer': {
          const ph = (k * 1.6) % 1, air = Math.sin(ph * Math.PI), land = ph < 0.18 ? Math.sin((ph / 0.18) * Math.PI) : 0;
          b.position.y = air * 0.28; b.scale.set(1 + land * 0.12, 1 - land * 0.14 + air * 0.07, 1 + land * 0.12);
          H[0].position.set(-0.3, 0.62, 0.05); H[1].position.set(0.3, 0.62, 0.05);
          eyes = 'h'; stars = true;
          break;
        }
        case 'queue': {
          const ph = (t * 1.35 + this.blinkOff) % 1, air = Math.sin(ph * Math.PI), land = ph < 0.18 ? Math.sin((ph / 0.18) * Math.PI) : 0;
          b.position.y = air * 0.16; b.scale.set(1 + land * 0.1, 1 - land * 0.12 + air * 0.05, 1 + land * 0.1);
          this.sign.rotation.z = Math.sin(t * 8.5) * 0.14; H[1].position.set(0.3, 0.42, 0.05);
          eyes = 'h'; sign = true;
          break;
        }
        case 'coffee': {
          b.scale.y = 1 + breathe * 0.015; mug = true;
          const sip = Math.sin(k * 2) > 0.3;
          H[1].position.set(0.16, sip ? 0.36 : 0.26, 0.3);
          if (sip) eyes = 'h';
          break;
        }
        case 'stretch': {
          const s = Math.sin(Math.min(1, k / 1.2) * Math.PI);
          b.scale.set(1 - s * 0.06, 1 + s * 0.16, 1 - s * 0.06);
          H[0].position.set(-0.22, 0.25 + s * 0.5, 0.05); H[1].position.set(0.22, 0.25 + s * 0.5, 0.05);
          if (s > 0.5) eyes = 's';
          break;
        }
        case 'chat': {
          b.position.y = Math.abs(Math.sin(t * 5)) * 0.015; b.rotation.z = Math.sin(t * 1.7) * 0.07;
          H[1].position.set(0.34, 0.3 + Math.abs(Math.sin(t * 6)) * 0.08, 0.12);
          if (Math.sin(t * 1.3 + this.blinkOff) > 0.4) eyes = 'h';
          break;
        }
        case 'write': {
          b.rotation.x = 0.05;
          H[1].position.set(0.12 + Math.cos(t * 7) * 0.08, 0.5 + Math.sin(t * 9) * 0.06, 0.34);
          break;
        }
        case 'drop': {
          const s = Math.sin(Math.min(1, k / 0.6) * Math.PI);
          b.rotation.x = s * 0.25; H[0].position.set(-0.2, 0.3, 0.3 + s * 0.1); H[1].position.set(0.2, 0.3, 0.3 + s * 0.1);
          break;
        }
        case 'wave': {
          b.scale.y = 1 + breathe * 0.015; H[1].position.set(0.34, 0.55, 0.1); H[1].position.x += Math.sin(t * 12) * 0.05; eyes = 'h';
          break;
        }
        case 'sit': default: {
          b.scale.set(1 - breathe * 0.008, 1 + breathe * 0.015, 1 - breathe * 0.008);
        }
      }
      this.shadow.scale.setScalar(1 - Math.min(0.4, b.position.y * 1.8));
      const closed = eyes === 'n' && ((t + this.blinkOff) % 3.6) < 0.12;
      this.eyesN.forEach((e) => { e.visible = eyes === 'n'; e.scale.y = closed ? 0.12 : 1.3; });
      this.eyesH.visible = eyes === 'h'; this.eyesS.visible = eyes === 's';
      this.mouth.visible = eyes !== 's';
      this.bubble.visible = bubble; this.sign.visible = sign; this.mug.visible = mug;
      this.zs.forEach((z, i) => {
        z.visible = zs; if (!zs) return;
        const p = (t * 0.45 + i / 3) % 1;
        z.position.set(0.22 + p * 0.3, 0.72 + p * 0.6, 0.1); z.material.opacity = Math.sin(p * Math.PI);
        const sc = 0.12 + p * 0.12; z.scale.set(sc, sc, 1);
      });
      this.stars.forEach((s, i) => {
        s.visible = stars; if (!stars) return;
        const p = (k * 0.9 + i / 5) % 1, ang = (i / 5) * Math.PI * 2 + k;
        s.position.set(Math.cos(ang) * (0.25 + p * 0.3), 0.75 + p * 0.45, Math.sin(ang) * (0.25 + p * 0.3));
        s.material.opacity = 1 - p; s.rotation.y = t * 4;
      });
    }
  }

  window.MOCHI = { Mochi, toon, basic, mk, sph, OL, shadowMat, grad };
})();
