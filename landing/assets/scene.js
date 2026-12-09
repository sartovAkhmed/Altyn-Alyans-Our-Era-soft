// 3D scenes for the landing: the camp in the hero and the П1 dormitory model.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';

const YEL = 0xFCB018, ORA = 0xFF760D, TEAL = 0x00948D, RED = 0xE22D00;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = t => 1 - Math.pow(1 - t, 3);

function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  return r;
}

// renders only while the canvas is on screen
function loop(canvas, frame) {
  let on = false, raf = 0, last = performance.now();
  const tick = now => { const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; frame(dt, now / 1000); if (on) raf = requestAnimationFrame(tick); };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !on) { on = true; last = performance.now(); raf = requestAnimationFrame(tick); }
    else if (!e.isIntersecting) { on = false; cancelAnimationFrame(raf); }
  }, { rootMargin: '100px' }).observe(canvas);
}

function labelTexture(text, { size = 256, color = '#000', bg = null, weight = 500, font = 120 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, size); }
  g.fillStyle = color; g.font = `${weight} ${font}px Onest, system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, size / 2, size / 2 + font * .05);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/* ===================================================================
   HERO: the camp. Three dorm blocks and a gym. 137 windows light up.
   =================================================================== */
export function heroCamp(canvas, { onProgress } = {}) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x050505, 34, 80);
  const cam = new THREE.PerspectiveCamera(30, 1, .1, 200);

  scene.add(new THREE.HemisphereLight(0xffe7c4, 0x080808, .55));
  const sun = new THREE.DirectionalLight(0xffd9a8, 2.4);
  sun.position.set(-14, 22, 12); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 });
  sun.shadow.bias = -.0006; scene.add(sun);
  const glow = new THREE.PointLight(ORA, 90, 40, 1.6); glow.position.set(0, 3, 2); scene.add(glow);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const grid = new THREE.GridHelper(80, 40, 0x262626, 0x161616); grid.position.y = .01;
  grid.material.transparent = true; grid.material.opacity = .55; scene.add(grid);

  const body = new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: .75, metalness: .05 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: .6 });
  const trim = new THREE.MeshBasicMaterial({ color: YEL });
  const path = new THREE.MeshStandardMaterial({ color: 0x191919, roughness: 1 });

  // windows: one instanced mesh for everything
  const WIN = [];
  const blocks = [
    { name: 'П1', x: -6.2, z: -4.2 }, { name: 'П2', x: 6.2, z: -4.2 }, { name: 'П3', x: -6.2, z: 4.6 },
  ];
  const FL = 3, LEN = 8, FH = 1.15, BW = 8.8, BD = 2.8;
  blocks.forEach(b => {
    const g = new THREE.Group(); g.position.set(b.x, 0, b.z); scene.add(g);
    const m = new THREE.Mesh(new THREE.BoxGeometry(BW, FL * FH, BD), body);
    m.position.y = FL * FH / 2; m.castShadow = m.receiveShadow = true; g.add(m);
    const r = new THREE.Mesh(new THREE.BoxGeometry(BW + .3, .18, BD + .3), roof);
    r.position.y = FL * FH + .09; r.castShadow = true; g.add(r);
    const t = new THREE.Mesh(new THREE.BoxGeometry(BW + .32, .05, .05), trim);
    t.position.set(0, FL * FH + .2, BD / 2 + .15); g.add(t);
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: labelTexture(b.name, { color: '#FCB018', font: 130 }), transparent: true }));
    lab.rotation.x = -Math.PI / 2; lab.position.set(0, FL * FH + .2, 0); g.add(lab);
    for (let f = 0; f < FL; f++) for (let i = 0; i < LEN; i++) for (const s of [1, -1])
      WIN.push({ x: b.x - BW / 2 + .75 + i * ((BW - 1.5) / (LEN - 1)), y: .58 + f * FH, z: b.z + s * (BD / 2 + .011), ry: s > 0 ? 0 : Math.PI });
  });
  // gym: barrel roof, teal band
  const gym = new THREE.Group(); gym.position.set(6.4, 0, 4.8); scene.add(gym);
  const gb = new THREE.Mesh(new THREE.BoxGeometry(7.5, 1.4, 4.6), body); gb.position.y = .7; gb.castShadow = gb.receiveShadow = true; gym.add(gb);
  const gr = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 7.5, 32, 1, false, 0, Math.PI), roof);
  gr.rotation.z = Math.PI / 2; gr.rotation.y = Math.PI / 2; gr.position.y = 1.4; gr.scale.set(.5, 1, 1); gr.castShadow = true; gym.add(gr);
  const band = new THREE.Mesh(new THREE.BoxGeometry(7.56, .12, 4.66), new THREE.MeshBasicMaterial({ color: TEAL })); band.position.y = .95; gym.add(band);
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.1), new THREE.MeshBasicMaterial({ map: labelTexture('СПОРТ', { color: '#fff', font: 64, size: 256 }), transparent: true }));
  gl.position.set(0, .45, 2.31); gl.scale.set(1, 1, 1); gym.add(gl);
  const gymGlow = new THREE.PointLight(TEAL, 18, 12, 1.5); gymGlow.position.set(6.4, 1.2, 8); scene.add(gymGlow);
  // paths
  [[0, 0, 26, 1.4], [0, -9.5, 1.4, 10], [0, 9, 1.4, 9]].forEach(([x, z, w, d]) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), path); p.rotation.x = -Math.PI / 2; p.position.set(x, .02, z); p.receiveShadow = true; scene.add(p);
  });

  const wins = new THREE.InstancedMesh(new THREE.PlaneGeometry(.42, .5), new THREE.MeshBasicMaterial({ toneMapped: false }), WIN.length);
  const o = new THREE.Object3D(), dark = new THREE.Color(0x121212), c = new THREE.Color();
  WIN.forEach((w, i) => { o.position.set(w.x, w.y, w.z); o.rotation.set(0, w.ry, 0); o.updateMatrix(); wins.setMatrixAt(i, o.matrix); wins.setColorAt(i, dark); });
  scene.add(wins);
  // light order: random, 137 of 144 light up
  const order = WIN.map((_, i) => i).sort(() => Math.random() - .5).slice(0, 137);
  const litAt = new Float32Array(WIN.length).fill(-1);
  const palette = [new THREE.Color(YEL), new THREE.Color(ORA), new THREE.Color(0xffc861)];

  // people walking from the gate to the doors
  const walkers = [];
  const wm = new THREE.MeshBasicMaterial({ color: YEL, toneMapped: false });
  const doors = blocks.map(b => new THREE.Vector3(b.x, .25, b.z + (b.z < 0 ? BD / 2 + .4 : -BD / 2 - .4))).concat([new THREE.Vector3(6.4, .25, 2.2)]);
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(.13, 12, 12), wm); scene.add(m);
    const d = doors[i % doors.length];
    const start = new THREE.Vector3(-16 + Math.random() * 2, .25, (Math.random() - .5) * 1.2);
    const mid = new THREE.Vector3(d.x + (Math.random() - .5), .25, (Math.random() - .5) * 1.2);
    walkers.push({ m, curve: new THREE.CatmullRomCurve3([start, mid, d]), t: Math.random(), sp: .05 + Math.random() * .05 });
  }

  let W = 0, H = 0;
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (w === W && h === H) return; W = w; H = h;
    renderer.setSize(w, h, false); cam.aspect = w / h;
    // desktop: push the camp to the right of the headline; mobile: lift it above the text
    if (w > 900) cam.setViewOffset(w, h, -w * .2, h * .02, w, h);
    else cam.setViewOffset(w, h, 0, h * .24, w, h);
    cam.updateProjectionMatrix();
  }
  let px = 0, py = 0, tx = 0, ty = 0;
  addEventListener('pointermove', e => { tx = e.clientX / innerWidth - .5; ty = e.clientY / innerHeight - .5; }, { passive: true });

  const t0 = performance.now() / 1000 + .7, DUR = 2.4;
  let reported = -1;
  loop(canvas, (dt, t) => {
    size();
    // lights on
    const k = reduce ? 1 : Math.max(0, Math.min(1, (t - t0) / DUR));
    const n = Math.round(ease(k) * order.length);
    for (let i = 0; i < n; i++) { const id = order[i]; if (litAt[id] < 0) { litAt[id] = t; } }
    let dirty = false;
    for (let id = 0; id < WIN.length; id++) {
      if (litAt[id] < 0) continue;
      const a = Math.min(1, (t - litAt[id]) / .35);
      if (a < 1 || reduce) { c.copy(dark).lerp(palette[id % 3], a); wins.setColorAt(id, c); dirty = true; }
      else if (a === 1 && litAt[id] > -2) { wins.setColorAt(id, palette[id % 3]); litAt[id] = -2 - id; dirty = true; }
    }
    if (dirty) wins.instanceColor.needsUpdate = true;
    if (onProgress && n !== reported) { reported = n; onProgress(n); }
    // walkers
    const sdt = Number.isFinite(dt) ? Math.min(dt, .1) : 0;
    walkers.forEach(w => { w.t = ((w.t || 0) + sdt * w.sp * (reduce ? 0 : 1)) % 1; w.m.position.copy(w.curve.getPoint(w.t)); w.m.scale.setScalar(w.t > .92 ? (1 - w.t) / .08 : 1); });
    glow.intensity = 80 + Math.sin(t * 1.3) * 14;
    // camera: slow orbit + pointer parallax
    px += (tx - px) * .04; py += (ty - py) * .04;
    const a = (reduce ? .6 : .6 + t * .045) + px * .35;
    const R = W < 600 ? 66 : W < 900 ? 50 : 39;
    scene.fog.near = R * .85; scene.fog.far = R * 2.1;
    cam.position.set(Math.sin(a) * R, R * .42 + py * 4, Math.cos(a) * R);
    cam.lookAt(0, 1, 0);
    renderer.render(scene, cam);
  });
}

/* ===================================================================
   DORM: П1 as an architectural model. 3 floors, 2 rows of 6 rooms,
   a corridor between them, 2 beds per room. Orbit, explode, pick.
   =================================================================== */
const NAMES = ['Мырзаканов С.', 'Сыдыков А.', 'Кадыров А.', 'Бакиев К.', 'Иманова Ж.', 'Осмонов Т.', 'Токтогулов Б.', 'Сатыбалдиев Э.', 'Жээнбеков Н.', 'Абдыкадыров М.', 'Орозбеков Ж.', 'Касымов У.', 'Исаев Н.', 'Асанов Т.', 'Бекова А.', 'Турдубаев Р.'];

export function dormModel(canvas, { onPick, onHover } = {}) {
  const renderer = makeRenderer(canvas);
  renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(34, 1, .1, 200);
  const controls = new OrbitControls(cam, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, enableZoom: false, minDistance: 13, maxDistance: 34, maxPolarAngle: 1.32, minPolarAngle: .35, autoRotate: !reduce, autoRotateSpeed: .7, rotateSpeed: .7 });
  controls.target.set(0, 1.6, 0);
  cam.position.set(15.5, 16, 19);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x1a1208, 1.1));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.position.set(-10, 18, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; scene.add(sun);
  const rim = new THREE.DirectionalLight(ORA, 1.2); rim.position.set(12, 6, -10); scene.add(rim);

  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: .45 }));
  catcher.rotation.x = -Math.PI / 2; catcher.position.y = -.01; catcher.receiveShadow = true; scene.add(catcher);

  const M = {
    slab: new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: .9 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: .85 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: .5, metalness: .4 }),
    mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 }),
    pillow: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
    occ: new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: .95 }),
    pin: new THREE.MeshStandardMaterial({ color: YEL, roughness: .8 }),
    tape: new THREE.MeshStandardMaterial({ color: RED, roughness: .7 }),
    corridor: new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: .9 }),
  };
  const FLOOR_TINT = { free: 0xd9efed, half: 0xfbe3b0, occ: 0xdedbd5, rep: 0xf5c4b6 };

  const COLS = 6, RW = 2.3, RD = 2.7, COR = 1.5, WH = .62, WT = .09, FH = 1.2, FLOORS = 3;
  const LEN = COLS * RW, DEP = RD * 2 + COR;
  const floors = [], rooms = [], hits = [], markers = [];
  const BEAM_G = new THREE.CylinderGeometry(.06, .3, 1.8, 16, 1, true);
  const BEAM_M = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const RING_G = new THREE.RingGeometry(.32, .44, 32);
  const RING_M = new THREE.MeshBasicMaterial({ color: 0x3ff2e6, transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide });
  const ORB_G = new THREE.SphereGeometry(.13, 16, 12);
  const ORB_M = new THREE.MeshBasicMaterial({ color: 0x7ffff5 });
  let seed = 11; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const box = (w, h, d, mat, x, y, z, parent, cast = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z);
    m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
  };

  for (let f = 0; f < FLOORS; f++) {
    const fg = new THREE.Group(); scene.add(fg); floors.push({ g: fg, y: 0, ty: 0, s: 1, ts: 1 });
    box(LEN + .4, .22, DEP + .4, M.slab, 0, -.11, 0, fg);
    const cor = new THREE.Mesh(new THREE.PlaneGeometry(LEN, COR), M.corridor); cor.rotation.x = -Math.PI / 2; cor.position.y = .005; cor.receiveShadow = true; fg.add(cor);
    // long walls: outer (full) and corridor side (with door gaps)
    for (const s of [-1, 1]) {
      box(LEN + WT, WH, WT, M.wall, 0, WH / 2, s * (DEP / 2), fg);
      for (let c = 0; c < COLS; c++) {
        const x0 = -LEN / 2 + c * RW, door = .75;
        box(RW - door - .25, WH, WT, M.wall, x0 + (RW - door - .25) / 2, WH / 2, s * COR / 2, fg);
        box(.25, WH, WT, M.wall, x0 + RW - .125, WH / 2, s * COR / 2, fg);
      }
      for (let c = 0; c <= COLS; c++) box(WT, WH, RD, M.wall, -LEN / 2 + c * RW, WH / 2, s * (COR / 2 + RD / 2), fg);
    }
    for (let row = 0; row < 2; row++) for (let c = 0; c < COLS; c++) {
      const k = rnd(), st = k < .08 ? 'rep' : k < .5 ? 'occ' : k < .78 ? 'half' : 'free';
      const num = `${f + 1}${String(row * COLS + c + 1).padStart(2, '0')}`;
      const s = row === 0 ? -1 : 1;
      const cx = -LEN / 2 + c * RW + RW / 2, cz = s * (COR / 2 + RD / 2);
      const rg = new THREE.Group(); rg.position.set(cx, 0, cz); fg.add(rg);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(RW - WT, RD - WT), new THREE.MeshStandardMaterial({ color: FLOOR_TINT[st], roughness: .95 }));
      fl.rotation.x = -Math.PI / 2; fl.position.y = .006; fl.receiveShadow = true; rg.add(fl);
      // room number painted on the floor near the door, readable from the front
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(.8, .8), new THREE.MeshBasicMaterial({ map: labelTexture(num, { color: st === 'rep' ? '#E22D00' : '#6b6b6b', font: 96 }), transparent: true, depthWrite: false }));
      lab.rotation.x = -Math.PI / 2; lab.position.set(0, .012, -s * (RD / 2 - .45)); rg.add(lab);
      const room = { num: 'П1-' + num, f, st, beds: [], g: rg, floor: fl, free: [], tint: FLOOR_TINT[st] };
      if (st === 'rep') {
        const t1 = box(RW * 1.05, .03, .14, M.tape, 0, .3, 0, rg, false); t1.rotation.y = .75;
        const t2 = box(RW * 1.05, .03, .14, M.tape, 0, .31, 0, rg, false); t2.rotation.y = -.75;
        box(.5, .5, .5, M.frame, .5, .25, .4 * s, rg);
      } else {
        for (const bx of [-1, 1]) {
          const x = bx * (RW / 2 - .5), bi = bx < 0 ? 0 : 1;
          const occupied = st === 'occ' || (st === 'half' && bi === 0);
          const pinned = !occupied && st === 'free' && rnd() < .2;
          box(.78, .26, 1.7, M.frame, x, .13, 0, rg);
          const mat = box(.72, .12, 1.6, occupied || pinned ? M.mat : M.mat.clone(), x, .32, 0, rg);
          box(.52, .09, .32, M.pillow, x, .42, -s * .6, rg);
          if (occupied || pinned) {
            const b = box(.76, .08, 1.08, occupied ? M.occ : M.pin, x, .42, s * .22, rg);
            b.scale.y = 1;
          } else {
            room.free.push(mat);
            // light beam over a free bed, shown by "free beds"
            const mk = new THREE.Group(); mk.position.set(x, .45, 0); mk.visible = false; rg.add(mk);
            const beam = new THREE.Mesh(BEAM_G, BEAM_M); beam.position.y = .9; mk.add(beam);
            const ring = new THREE.Mesh(RING_G, RING_M); ring.rotation.x = -Math.PI / 2; ring.position.y = .02; mk.add(ring);
            const orb = new THREE.Mesh(ORB_G, ORB_M); orb.position.y = 1.85; mk.add(orb);
            markers.push({ g: mk, ph: rnd() * 6.28, k: 0 });
          }
          room.beds.push(occupied ? NAMES[(f * 13 + row * 7 + c * 3 + bi) % NAMES.length] : pinned ? 'pin' : null);
        }
      }
      const hit = new THREE.Mesh(new THREE.BoxGeometry(RW, 1.1, RD), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = .55; hit.userData.room = rooms.length; rg.add(hit); hits.push(hit);
      rooms.push(room);
    }
  }
  // selection outline
  const sel = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(RW + .08, 1.05, RD + .08)), new THREE.LineBasicMaterial({ color: ORA }));
  sel.visible = false; scene.add(sel);
  const selFill = new THREE.Mesh(new THREE.BoxGeometry(RW + .06, 1.03, RD + .06), new THREE.MeshBasicMaterial({ color: ORA, transparent: true, opacity: .16, depthWrite: false }));
  sel.add(selFill);
  const hov = new THREE.Mesh(new THREE.BoxGeometry(RW - .1, .02, RD - .1), new THREE.MeshBasicMaterial({ color: ORA, transparent: true, opacity: .35, depthWrite: false }));
  hov.visible = false; scene.add(hov);

  let exploded = false, only = 'all', showFree = false, selected = -1, dimK = 0, lastDim = 0;
  const DIM = new THREE.Color(0x3a3a3a), DIM_WALL = new THREE.Color(0x777777), FREE_C = new THREE.Color(0x9ff0e8);
  function layout() {
    floors.forEach((fl, f) => {
      fl.ty = f * (exploded ? 3.6 : FH) + (exploded ? -.4 : 0);
      fl.ts = only === 'all' || +only === f ? 1 : 0;
    });
    controls.target.y = exploded ? 3.4 : 1.6;
  }
  layout();

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const vis = hits.filter(h => floors[rooms[h.userData.room].f].ts > 0);
    const hit = ray.intersectObjects(vis, false)[0];
    return hit ? hit.object.userData.room : -1;
  }
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const k = pick(e); if (k >= 0) select(k);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const k = pick(e);
    canvas.style.cursor = k >= 0 ? 'pointer' : 'grab';
    hov.userData.k = k;
    onHover && onHover(k >= 0 ? rooms[k] : null, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => { hov.userData.k = -1; onHover && onHover(null); });

  function select(k) {
    selected = k; onPick && onPick(rooms[k]);
    sel.userData.t = 0;
  }
  const wp = new THREE.Vector3();

  let W = 0, H = 0;
  loop(canvas, (dt, t) => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w !== W || h !== H) { W = w; H = h; renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < 600 ? 50 : 36; cam.updateProjectionMatrix(); }
    floors.forEach(fl => {
      fl.y += (fl.ty - fl.y) * Math.min(1, dt * 6); fl.s += (fl.ts - fl.s) * Math.min(1, dt * 8);
      fl.g.position.y = fl.y; fl.g.scale.setScalar(Math.max(.001, fl.s)); fl.g.visible = fl.s > .02;
    });
    // free beds breathe teal when asked
    const glowK = showFree ? (.7 + Math.sin(t * 4) * .3) : 0;
    rooms.forEach(r => r.free.forEach(m => { m.material.emissive.setHex(TEAL); m.material.emissiveIntensity = glowK; m.material.color.setHex(showFree ? 0x6fe3da : 0xffffff); }));
    markers.forEach(m => {
      m.k += ((showFree ? 1 : 0) - m.k) * Math.min(1, dt * 5);
      m.g.visible = m.k > .01;
      if (!m.g.visible) return;
      m.g.scale.set(1, Math.max(.001, m.k), 1);
      m.g.children[2].position.y = 1.85 + Math.sin(t * 2.4 + m.ph) * .12;
      const rs = 1 + ((t * .9) % 1) * .9; m.g.children[1].scale.set(rs, rs, rs);
    });
    RING_M.opacity = .9 * (1 - ((t * .9) % 1));
    dimK += ((showFree ? 1 : 0) - dimK) * Math.min(1, dt * 5);
    if (Math.abs(dimK - lastDim) > .002) {
      lastDim = dimK;
      rooms.forEach(r => { const c = r.floor.material.color.setHex(r.tint); if (!r.free.length) c.lerp(DIM, dimK * .85); else c.lerp(FREE_C, dimK * .6); });
      M.wall.color.setHex(0xf2f0ec).lerp(DIM_WALL, dimK * .6);
    }
    if (selected >= 0) {
      const r = rooms[selected]; r.g.getWorldPosition(wp);
      sel.visible = floors[r.f].g.visible; sel.position.set(wp.x, wp.y + .53, wp.z);
      sel.userData.t = Math.min(1, (sel.userData.t || 0) + dt * 3);
      sel.scale.setScalar(1 + (1 - ease(sel.userData.t)) * .25);
    }
    const hk = hov.userData.k ?? -1;
    if (hk >= 0 && hk !== selected) { rooms[hk].g.getWorldPosition(wp); hov.visible = true; hov.position.set(wp.x, wp.y + .02, wp.z); } else hov.visible = false;
    controls.update(dt);
    renderer.render(scene, cam);
  });

  canvas.addEventListener('pointerdown', () => { controls.autoRotate = false; });
  canvas.addEventListener('pointerup', () => { clearTimeout(canvas._t); canvas._t = setTimeout(() => controls.autoRotate = !reduce, 5000); });

  return {
    rooms,
    select,
    setExploded(v) { exploded = v; layout(); },
    setFloor(v) { only = v; layout(); },
    setFree(v) { showFree = v; return rooms.reduce((a, r) => a + r.free.length, 0); },
    freeCount: () => rooms.reduce((a, r) => a + r.free.length, 0),
    project(room) { room.g.getWorldPosition(wp); wp.y += 1.1; wp.project(cam); const r = canvas.getBoundingClientRect(); return { x: r.left + (wp.x + 1) / 2 * r.width, y: r.top + (1 - wp.y) / 2 * r.height }; },
  };
}
