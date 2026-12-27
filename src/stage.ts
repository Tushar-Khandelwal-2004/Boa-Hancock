import * as THREE from 'three/webgpu';

type SilkPalette = { base: number; deep: number; emissive: number; bounce: number };
const PALETTES: Record<string, SilkPalette> = {
  Crimson: { base: 0x7c0e22, deep: 0x3a0510, emissive: 0x1e0208, bounce: 0xb01e3a },
  Midnight: { base: 0x12264d, deep: 0x060f24, emissive: 0x04091a, bounce: 0x264b8c },
  Jade: { base: 0x0c4a3a, deep: 0x032018, emissive: 0x02140f, bounce: 0x1a7d64 },
};

const makeTex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true, rep?: [number, number]) => {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]); t.needsUpdate = true; return t;
};

const createStudioEnv = () => {
  const t = makeTex(512, 256, (ctx) => {
    const bg = ctx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, '#2a0d16'); bg.addColorStop(0.5, '#120408'); bg.addColorStop(1, '#3d0816');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 256);
    const strip = (x: number, y: number, w: number, h: number, col: string, a: number) => {
      const g = ctx.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, 'rgba(255,244,224,0)'); g.addColorStop(0.25, col); g.addColorStop(0.75, col); g.addColorStop(1, 'rgba(255,244,224,0)');
      ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
    };
    strip(40, 12, 84, 150, '#fff5e2', 0.95); strip(165, 24, 34, 185, '#ffe6b8', 0.85);
    strip(265, 8, 96, 125, '#ffffff', 0.98); strip(400, 30, 58, 175, '#ffd796', 0.8);
    const warm = ctx.createRadialGradient(256, 232, 10, 256, 232, 180);
    warm.addColorStop(0, 'rgba(205,42,74,0.65)'); warm.addColorStop(1, 'rgba(40,4,12,0)');
    ctx.fillStyle = warm; ctx.fillRect(0, 110, 512, 146);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; return t;
};

const createScaleTextures = () => {
  const cols = 12, rows = 8, cw = 512 / cols, ch = 256 / rows;
  const layer = (bg: string, srgb: boolean, fn: (ctx: CanvasRenderingContext2D, cx: number, cy: number) => void) =>
    makeTex(512, 256, (ctx) => {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 256);
      for (let r = -1; r <= rows; r++) for (let c = -1; c <= cols; c++) {
        const cx = (c + (r & 1 ? 0.5 : 0)) * cw + cw * 0.5, cy = r * ch + ch * 0.5;
        ctx.beginPath(); ctx.moveTo(cx, cy - ch * 0.58); ctx.quadraticCurveTo(cx + cw * 0.55, cy - ch * 0.08, cx, cy + ch * 0.6);
        ctx.quadraticCurveTo(cx - cw * 0.55, cy - ch * 0.08, cx, cy - ch * 0.58); ctx.closePath(); fn(ctx, cx, cy);
      }
    }, srgb, [14, 2]);
  return {
    map: layer('#7b5314', true, (ctx, cx, cy) => {
      const g = ctx.createRadialGradient(cx - cw * 0.08, cy - ch * 0.16, 1, cx, cy, ch * 0.65);
      g.addColorStop(0, '#ffe496'); g.addColorStop(0.55, '#e8b648'); g.addColorStop(1, '#98691b');
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#5e3b0a'; ctx.lineWidth = 1.6; ctx.stroke();
    }),
    bumpMap: layer('#181818', false, (ctx, cx, cy) => {
      const g = ctx.createRadialGradient(cx, cy - ch * 0.1, 1, cx, cy, ch * 0.62);
      g.addColorStop(0, '#fff'); g.addColorStop(0.72, '#b0b0b0'); g.addColorStop(1, '#1a1a1a');
      ctx.fillStyle = g; ctx.fill(); ctx.beginPath(); ctx.moveTo(cx, cy - ch * 0.42); ctx.lineTo(cx, cy + ch * 0.34);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5; ctx.stroke();
    }),
    roughnessMap: layer('#9e9e9e', false, (ctx) => { ctx.fillStyle = '#2b2b2b'; ctx.fill(); }),
  };
};

const createSilkBump = () => makeTex(256, 256, (ctx) => {
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 2) { ctx.fillStyle = i % 4 ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.09)'; ctx.fillRect(0, i, 256, 1); ctx.fillRect(i, 0, 1, 256); }
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  for (let i = -256; i < 512; i += 4) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke(); }
}, false, [12, 10]);

const createEmbroideryTex = () => makeTex(256, 64, (ctx) => {
  ctx.fillStyle = '#6f4b10'; ctx.fillRect(0, 0, 256, 64); ctx.fillStyle = '#f2c968'; ctx.fillRect(0, 6, 256, 6); ctx.fillRect(0, 52, 256, 6);
  for (const [amp, w, col] of [[12, 5, '#ffe394'], [-12, 3.5, '#d8a237']] as const) {
    ctx.beginPath(); for (let x = 0; x <= 256; x += 2) ctx.lineTo(x, 32 + Math.sin((x / 256) * Math.PI * 16) * amp);
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
  }
  ctx.fillStyle = '#fff0b8'; for (let x = 8; x < 256; x += 16) { ctx.beginPath(); ctx.arc(x, 32, 4, 0, Math.PI * 2); ctx.fill(); }
}, true, [22, 1]);

function buildSerpentBody(curve: THREE.CatmullRomCurve3, uSegs = 128, vSegs = 24): THREE.BufferGeometry {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [], stride = vSegs + 1;
  const ref = new THREE.Vector3(0, 0, 1), bin = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs, p = curve.getPointAt(u), t = curve.getTangentAt(u).normalize();
    bin.crossVectors(t, ref); if (bin.lengthSq() < 1e-4) bin.set(1, 0, 0); bin.normalize();
    nrm.crossVectors(bin, t).normalize();
    const r = 0.02 + 0.135 * Math.sin(Math.pow(u, 0.7) * Math.PI * 0.84) + (u > 0.75 ? (u - 0.75) * 0.07 : 0);
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs, a = v * Math.PI * 2;
      const rx = Math.cos(a) * r * (1.1 + 0.06 * Math.sin(a * 2));
      const ry = Math.sin(a) * r * (Math.sin(a) > 0 ? 1.04 : 0.86) + Math.pow(Math.max(0, Math.sin(a)), 6) * r * 0.14;
      pos.push(p.x + bin.x * rx + nrm.x * ry, p.y + bin.y * rx + nrm.y * ry, p.z + bin.z * rx + nrm.z * ry);
      uvs.push(u, v);
    }
  }
  for (let i = 0; i < uSegs; i++) for (let j = 0; j < vSegs; j++) {
    const a = i * stride + j, b = a + stride;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

function buildSnakeHead(goldMat: THREE.MeshStandardMaterial, polishGold: THREE.MeshStandardMaterial, rubyMat: THREE.MeshStandardMaterial) {
  const head = new THREE.Group(), skullGeo = new THREE.SphereGeometry(1, 32, 22);
  const sp = skullGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) {
    let x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
    const snout = Math.max(0, z), rear = Math.max(0, -z);
    x *= 0.165 * (1 + rear * 0.44 - snout * 0.56); y *= 0.11 * (1 - snout * 0.32 + rear * 0.12) * (y < 0 ? 0.62 : 1); z *= 0.28;
    const brow = Math.exp(-Math.pow(z * 10, 2) - Math.pow((Math.abs(x) - 0.1) * 18, 2));
    if (y > 0) y += brow * 0.044 + Math.exp(-Math.pow(x * 16, 2)) * 0.016 * (1 - rear * 0.6);
    sp.setXYZ(i, x, y + Math.exp(-Math.pow((z - 0.24) * 12, 2)) * 0.022, z);
  }
  skullGeo.computeVertexNormals();
  const skull = new THREE.Mesh(skullGeo, goldMat); skull.position.set(0, 0.02, 0.09);
  const jawGeo = new THREE.SphereGeometry(1, 20, 14); jawGeo.scale(0.115, 0.038, 0.23);
  const jaw = new THREE.Mesh(jawGeo, polishGold); jaw.position.set(0, -0.042, 0.08); jaw.rotation.x = 0.16;
  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), polishGold); crest.scale.set(0.75, 0.45, 1.55); crest.position.set(0, 0.105, 0.02);
  head.add(skull, jaw, crest);
  for (const s of [-1, 1]) {
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.013, 12, 24), polishGold); bezel.position.set(s * 0.144, 0.056, 0.11); bezel.rotation.y = s * 1.15;
    const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.044, 1), rubyMat); eye.position.set(s * 0.152, 0.056, 0.115);
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.068, 10), polishGold); fang.position.set(s * 0.046, -0.034, 0.245); fang.rotation.x = Math.PI + 0.18;
    head.add(bezel, eye, fang);
  }
  return head;
}

export function createStage(scene: THREE.Scene) {
  scene.background = new THREE.Color(0x22060c); scene.environment = createStudioEnv();
  const scaleTex = createScaleTextures(), silkBump = createSilkBump();
  const goldScaleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: scaleTex.map, bumpMap: scaleTex.bumpMap, bumpScale: 0.035, roughnessMap: scaleTex.roughnessMap, roughness: 0.85, metalness: 0.9, envMapIntensity: 1.45 });
  const polishGold = new THREE.MeshStandardMaterial({ color: 0xf4c861, metalness: 0.94, roughness: 0.14, envMapIntensity: 1.65 });
  const rubyMat = new THREE.MeshStandardMaterial({ color: 0xd8072b, emissive: 0x4a000d, emissiveIntensity: 0.72, metalness: 0.22, roughness: 0.06, envMapIntensity: 1.9, flatShading: true });
  const silkBackMat = new THREE.MeshStandardMaterial({ color: PALETTES.Crimson.deep, emissive: PALETTES.Crimson.emissive, emissiveIntensity: 0.75, bumpMap: silkBump, bumpScale: 0.012, roughness: 0.62, metalness: 0.09, envMapIntensity: 0.6, side: THREE.DoubleSide });
  const silkFrontMat = new THREE.MeshStandardMaterial({ color: PALETTES.Crimson.base, emissive: PALETTES.Crimson.emissive, emissiveIntensity: 0.7, bumpMap: silkBump, bumpScale: 0.016, roughness: 0.52, metalness: 0.09, envMapIntensity: 0.8, side: THREE.DoubleSide });
  const embMat = new THREE.MeshStandardMaterial({ color: 0xf7d06b, map: createEmbroideryTex(), bumpMap: scaleTex.bumpMap, bumpScale: 0.02, metalness: 0.92, roughness: 0.22, envMapIntensity: 1.4, side: THREE.DoubleSide });

  const hero = new THREE.Group(), curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, -1.42, -0.02), new THREE.Vector3(0.58, -1.16, 0.14), new THREE.Vector3(-0.20, -0.80, 0.30), new THREE.Vector3(-0.62, -0.26, 0.14),
    new THREE.Vector3(0.10, 0.22, 0.34), new THREE.Vector3(0.54, 0.68, 0.16), new THREE.Vector3(0.16, 1.00, 0.20), new THREE.Vector3(-0.14, 0.80, 0.44),
  ]);
  const head = buildSnakeHead(goldScaleMat, polishGold, rubyMat), headPos = curve.getPointAt(1), headTan = curve.getTangentAt(1).normalize();
  head.position.copy(headPos); head.lookAt(headPos.clone().add(headTan).add(new THREE.Vector3(-0.18, -0.05, 0.55)));
  let apex = curve.getPointAt(0.8); for (let i = 0; i <= 60; i++) { const pt = curve.getPointAt(0.65 + (i / 60) * 0.3); if (pt.y > apex.y) apex = pt; }
  const bail = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.026, 12, 28), polishGold); bail.position.set(apex.x, apex.y + 0.02, apex.z); bail.rotation.y = Math.PI * 0.42;
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.032, 16, 40), polishGold); loop.scale.set(0.84, 1.16, 1); loop.position.set(apex.x, apex.y + 0.26, apex.z);
  const innerLoop = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 10, 32), polishGold); innerLoop.scale.set(0.84, 1.16, 1); innerLoop.position.copy(loop.position);
  hero.add(new THREE.Mesh(buildSerpentBody(curve), goldScaleMat), head, bail, loop, innerLoop); hero.position.set(0, -0.02, 0.24); scene.add(hero);

  const makeCloth = (w: number, h: number, sx: number, sy: number, mat: THREE.MeshStandardMaterial) => {
    const geo = new THREE.PlaneGeometry(w, h, sx, sy);
    return { mesh: new THREE.Mesh(geo, mat), geo, base: new Float32Array((geo.attributes.position as THREE.BufferAttribute).array) };
  };
  // Max |z| displacement in updateCloth is 0.26+0.1+0.14+(0.075+0.14+0.08) = 0.795 per layer;
  // 1.7 separation (-1.9 vs -3.6) clears worst-case 2 * 0.795 = 1.59 so backCloth never clips sash.
  const backCloth = makeCloth(24, 18, 116, 86, silkBackMat); backCloth.mesh.position.set(0, 0, -3.6); scene.add(backCloth.mesh);
  const sashGroup = new THREE.Group(); sashGroup.position.set(0, -0.14, -1.9); sashGroup.rotation.z = -0.32;
  const sash = makeCloth(20, 2.55, 160, 24, silkFrontMat);
  const trimTop = makeCloth(20, 0.22, 160, 2, embMat), trimBot = makeCloth(20, 0.22, 160, 2, embMat);
  trimTop.mesh.position.set(0, 1.165, 0.022); trimBot.mesh.position.set(0, -1.165, 0.022);
  sashGroup.add(sash.mesh, trimTop.mesh, trimBot.mesh); scene.add(sashGroup);

  const key = new THREE.DirectionalLight(0xfff1d6, 3.4); key.position.set(3.2, 4.0, 5.0);
  const rim = new THREE.DirectionalLight(0xffcb80, 2.6); rim.position.set(-4.0, 2.4, -2.0);
  const topLight = new THREE.DirectionalLight(0xffffff, 1.3); topLight.position.set(0.0, 4.6, 1.4);
  const glint = new THREE.PointLight(0xfff2dc, 7, 12, 1.5); glint.position.set(1.4, 1.2, 2.5);
  const bounce = new THREE.PointLight(PALETTES.Crimson.bounce, 7.5, 11, 1.4); bounce.position.set(1.2, -2.1, 1.2);
  scene.add(new THREE.HemisphereLight(0xffe7c6, 0x3b0b18, 0.6), key, rim, topLight, glint, bounce);

  const updateCloth = (c: ReturnType<typeof makeCloth>, t: number, px: number, py: number, drag: number, amp: number, yOff = 0) => {
    const attr = c.geo.attributes.position as THREE.BufferAttribute, a = attr.array as Float32Array, b = c.base;
    for (let i = 0; i < a.length; i += 3) {
      const x = b[i], y = b[i + 1] + yOff, dx = x - px, dy = y - py, d2 = dx * dx + dy * dy;
      const fold = Math.sin(x * 1.45 + y * 0.95 + t * 0.52) * 0.26 + Math.sin(x * 2.9 - y * 1.3 + t * 0.36) * 0.1;
      const pleat = Math.cos(y * 3.1 + Math.sin(x * 0.8 + t * 0.3) * 1.2) * 0.14;
      a[i + 2] = (fold + pleat + (Math.sin(Math.sqrt(d2) * 5.2 - t * 3.8) * (0.075 + drag * 0.14) - drag * 0.08) * Math.exp(-d2 * 0.42)) * amp;
    }
    attr.needsUpdate = true; c.geo.computeVertexNormals();
  };

  let smX = 0, smY = 0, smD = 0;
  const api = {
    setMaterial(name: string) {
      const p = PALETTES[name] ?? Object.entries(PALETTES).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
      if (!p) return;
      silkFrontMat.color.setHex(p.base); silkFrontMat.emissive.setHex(p.emissive);
      silkBackMat.color.setHex(p.deep); silkBackMat.emissive.setHex(p.emissive); bounce.color.setHex(p.bounce);
    },
    update(t: number, x: number, y: number, drag: number) {
      smX += (THREE.MathUtils.clamp(x, -1, 1) - smX) * 0.08;
      smY += (THREE.MathUtils.clamp(y, -1, 1) - smY) * 0.08;
      smD += (THREE.MathUtils.clamp(drag, 0, 1) - smD) * 0.1;
      hero.rotation.set(Math.cos(t * 0.42) * 0.05 - smY * (0.2 + smD * 0.22), Math.sin(t * 0.55) * 0.16 + smX * (0.34 + smD * 0.35), Math.sin(t * 0.48) * 0.04);
      hero.position.y = -0.02 + Math.sin(t * 0.9) * 0.035;
      rubyMat.emissiveIntensity = 0.68 + Math.sin(t * 2.2) * 0.18 + Math.abs(smX) * 0.25;
      glint.position.set(smX * 2.4 + Math.cos(t * 0.7) * 1.4, smY * 1.8 + 1.2 + Math.sin(t * 0.6) * 0.6, 2.5);
      const ca = Math.cos(0.32), sa = Math.sin(0.32), wx = smX * 2.5, wy = smY * 2.1, dy = wy + 0.14, sx = wx * ca - dy * sa, sy = wx * sa + dy * ca;
      updateCloth(backCloth, t, wx, wy, smD, 1.0); updateCloth(sash, t * 1.05 + 0.8, sx, sy, smD, 0.95);
      updateCloth(trimTop, t * 1.05 + 0.8, sx, sy, smD, 0.95, 1.165); updateCloth(trimBot, t * 1.05 + 0.8, sx, sy, smD, 0.95, -1.165);
    },
  };
  api.update(0, 0, 0, 0); return api;
}
