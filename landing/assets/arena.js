// Sports complex: a football field with four team locker rooms, drawn as a white
// architectural model on a grid. Lockers turn red when a player books, orange
// for "you", grey when the admin closes them; a teal mark shows attendance.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';

const ORA = 0xFF760D, RED = 0xE22D00, TEAL = 0x00948D;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const SLOTS = 8;                       // lockers built per room
const RW = 5.4, RD = 2.3, WH = .78, WT = .1;   // room size
const LW = (RW - .5) / SLOTS, LD = .44, LH = 1.02;
const FW = 13, FD = 8.4;                       // field size
export const ROOM_POS = [[-3.6, -6.35], [3.6, -6.35], [-3.6, 6.35], [3.6, 6.35]];

function shirtTexture(num, fill) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 140;
  const g = c.getContext('2d');
  g.fillStyle = fill; g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(40, 10); g.quadraticCurveTo(64, 26, 88, 10); g.lineTo(122, 30); g.lineTo(108, 58); g.lineTo(98, 52);
  g.lineTo(98, 132); g.lineTo(30, 132); g.lineTo(30, 52); g.lineTo(20, 58); g.lineTo(6, 30); g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.font = '600 52px Onest, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(num, 64, 84);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function fieldTexture() {
  const W = 1300, H = 840, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#eef1ec'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#e9ede7' : '#eef1ec'; g.fillRect(i * W / 10, 0, W / 10, H); }
  g.strokeStyle = '#3d3d3d'; g.lineWidth = 4;
  const m = 34; g.strokeRect(m, m, W - 2 * m, H - 2 * m);
  g.beginPath(); g.moveTo(W / 2, m); g.lineTo(W / 2, H - m); g.stroke();
  g.beginPath(); g.arc(W / 2, H / 2, 100, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#3d3d3d'; g.beginPath(); g.arc(W / 2, H / 2, 6, 0, Math.PI * 2); g.fill();
  for (const s of [0, 1]) {
    const x = s ? W - m : m, d = s ? -1 : 1;
    g.strokeRect(Math.min(x, x + d * 190), H / 2 - 210, 190, 420);
    g.strokeRect(Math.min(x, x + d * 70), H / 2 - 100, 70, 200);
    g.beginPath(); g.arc(x + d * 140, H / 2, 6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + d * 140, H / 2, 100, s ? Math.PI * .69 : -Math.PI * .31, s ? Math.PI * 1.31 : Math.PI * .31); g.stroke();
  }
  for (const [x, y, a] of [[m, m, 0], [W - m, m, .5], [W - m, H - m, 1], [m, H - m, 1.5]]) { g.beginPath(); g.arc(x, y, 18, a * Math.PI, (a + .5) * Math.PI); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function courtTexture() {
  const W = 1300, H = 840, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#f1f1ef'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#2f2f2f'; g.lineWidth = 4;
  const cw = 900, ch = 450, x0 = (W - cw) / 2, y0 = (H - ch) / 2;
  g.strokeRect(x0, y0, cw, ch);
  g.beginPath(); g.moveTo(W / 2, y0 - 60); g.lineTo(W / 2, y0 + ch + 60); g.stroke();
  for (const d of [-1, 1]) {
    const x = W / 2 + d * 150;
    g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + ch); g.stroke();
    g.setLineDash([16, 14]); g.beginPath(); g.moveTo(x, y0 - 70); g.lineTo(x, y0); g.moveTo(x, y0 + ch); g.lineTo(x, y0 + ch + 70); g.stroke(); g.setLineDash([]);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function netTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(20,20,20,.75)'; g.lineWidth = 1.5;
  for (let x = 0; x <= 512; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
  for (let y = 0; y <= 64; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 7); g.strokeStyle = '#111'; g.strokeRect(0, 0, 512, 7);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function labelCanvas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { c, t };
}
function drawLabel(L, name, a, b, state) {
  const g = L.c.getContext('2d'); g.clearRect(0, 0, 1024, 160);
  g.font = '700 64px Onest, system-ui, sans-serif'; g.textBaseline = 'middle';
  const head = (window.T ? window.T(name) : name).toUpperCase(), cnt = `${a}/${b}`;
  const w1 = g.measureText(head).width; g.font = '400 64px Onest, system-ui, sans-serif';
  const w2 = g.measureText(cnt).width, x0 = (1024 - w1 - 34 - w2) / 2;
  if (state === 'sel') { g.fillStyle = '#FF760D'; g.beginPath(); g.roundRect(x0 - 28, 22, w1 + w2 + 90, 116, 58); g.fill(); }
  g.font = '700 64px Onest, system-ui, sans-serif'; g.fillStyle = state === 'off' ? '#E22D00' : state === 'sel' ? '#fff' : '#111'; g.fillText(head, x0, 82);
  g.font = '400 64px Onest, system-ui, sans-serif'; g.fillStyle = state === 'sel' ? 'rgba(255,255,255,.8)' : '#8a8a8a'; g.fillText(cnt, x0 + w1 + 34, 82);
  L.t.needsUpdate = true;
}

export function sportArena(canvas, { onPick, onHover, onGoal } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xfafafa, 34, 70);
  const cam = new THREE.PerspectiveCamera(28, 1, .1, 200);
  const controls = new OrbitControls(cam, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, enableZoom: false, maxPolarAngle: 1.2, minPolarAngle: .45, rotateSpeed: .6 });
  const DIR = new THREE.Vector3(.62, 1.02, 1).normalize();

  scene.add(new THREE.HemisphereLight(0xffffff, 0xdedede, 1.75));
  const sun = new THREE.DirectionalLight(0xffffff, 1.25);
  sun.position.set(9, 18, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 50 });
  sun.shadow.bias = -.0005; sun.shadow.normalBias = .02; scene.add(sun);

  // ground: white sheet, light grid, orange crosses every 4 cells
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshBasicMaterial({ color: 0xfafafa }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.ShadowMaterial({ opacity: .16 }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = .001; shade.receiveShadow = true; scene.add(shade);
  const gp = [], cp = [], N = 32, S = 1.6;
  for (let i = -N; i <= N; i++) { gp.push(i * S, .002, -N * S, i * S, .002, N * S, -N * S, .002, i * S, N * S, .002, i * S); }
  for (let i = -N; i <= N; i += 3) for (let j = -N; j <= N; j += 3) {
    const x = i * S, z = j * S, k = .2; cp.push(x - k, .004, z, x + k, .004, z, x, .004, z - k, x, .004, z + k);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xdedede })));
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
  scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: ORA })));

  const EDGE = new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: .55 });
  const WHITE = new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: .85 });
  const BLACK = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: .9 });
  const box = (w, h, d, mat, x, y, z, parent, edge = true) => {
    const geo = new THREE.BoxGeometry(w, h, d), m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m);
    if (edge) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), EDGE); m.add(e); }
    return m;
  };

  // field
  const field = new THREE.Group(); scene.add(field);
  box(FW + .4, .12, FD + .4, WHITE, 0, .06, 0, field);
  const TEX = { football: fieldTexture(), volleyball: courtTexture() };
  const turfM = new THREE.MeshStandardMaterial({ map: TEX.football, roughness: 1 });
  const goals = new THREE.Group(), net = new THREE.Group(); field.add(goals, net); net.visible = false;
  const turf = new THREE.Mesh(new THREE.PlaneGeometry(FW, FD), turfM); turf.rotation.x = -Math.PI / 2; turf.position.y = .122; turf.receiveShadow = true; field.add(turf);
  for (const s of [-1, 1]) {
    const gx = s * (FW / 2 - .26), gh = .62, gw = 1.5, back = s * .5;
    for (const z of [-gw / 2, gw / 2]) { box(.05, gh, .05, WHITE, gx, .12 + gh / 2, z, goals); box(.05, .05, .5, WHITE, gx + back / 2, .14, z, goals); box(.05, Math.hypot(gh, .5), .05, WHITE, gx + back / 2, .12 + gh / 2, z, goals).rotation.z = s * Math.atan2(.5, gh); }
    box(.05, .05, gw, WHITE, gx, .12 + gh, 0, goals);
  }
  { // volleyball net across the middle
    const nz = 3.55, top = 1.25;
    for (const z of [-nz, nz]) box(.07, top, .07, WHITE, 0, .12 + top / 2, z, net);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(nz * 2, .5), new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    mesh.rotation.y = Math.PI / 2; mesh.position.set(0, .12 + top - .25, 0); net.add(mesh);
  }
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(.13, 1), WHITE); ball.position.set(0, .26, 0); ball.castShadow = true;
  ball.add(new THREE.LineSegments(new THREE.EdgesGeometry(ball.geometry), EDGE)); field.add(ball);

  // players: two sides, red (left rooms) and black (right rooms)
  const SKIN = new THREE.MeshStandardMaterial({ color: 0xe0b48f, roughness: .8 });
  const SHIRT = [new THREE.MeshStandardMaterial({ color: RED, roughness: .7 }), new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: .8 })];
  const SHORTS = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: .8 });
  const LEGG = new THREE.BoxGeometry(.07, .26, .07), BODYG = new THREE.CapsuleGeometry(.11, .2, 4, 10), HEADG = new THREE.SphereGeometry(.085, 14, 10);
  const HAT = new THREE.MeshStandardMaterial({ color: 0xFCB018, roughness: .45 });
  const HATG = new THREE.SphereGeometry(.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), BRIMG = new THREE.CylinderGeometry(.125, .125, .016, 18), RIDGEG = new THREE.BoxGeometry(.022, .03, .19);
  const people = [];
  function person(side) {
    const g = new THREE.Group(), legs = [];
    for (const lx of [-.055, .055]) { const pv = new THREE.Group(); pv.position.set(lx, .28, 0); const l = new THREE.Mesh(LEGG, SHORTS); l.position.y = -.13; l.castShadow = true; pv.add(l); g.add(pv); legs.push(pv); }
    const b = new THREE.Mesh(BODYG, SHIRT[side]); b.position.y = .44; b.castShadow = true; g.add(b);
    const h = new THREE.Mesh(HEADG, SKIN); h.position.y = .68; h.castShadow = true; g.add(h);
    const hat = new THREE.Mesh(HATG, HAT); hat.position.y = .71; hat.castShadow = true; g.add(hat);
    const brim = new THREE.Mesh(BRIMG, HAT); brim.position.set(0, .715, .02); g.add(brim);
    const ridge = new THREE.Mesh(RIDGEG, HAT); ridge.position.y = .805; g.add(ridge);
    g.position.y = .12; g.scale.setScalar(1.5); field.add(g);
    return { g, legs, side, x: 0, z: 0, hx: 0, hz: 0, ph: Math.random() * 6, jump: 0, sp: 0 };
  }
  let pSport = 'football', pOff = false;
  const B = { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, dur: 1, h: .4, holder: null, hold: 0 };
  function homes() {
    const bySide = [people.filter(p => p.side === 0), people.filter(p => p.side === 1)];
    bySide.forEach((arr, side) => arr.forEach((p, i) => {
      const n = arr.length, d = side ? 1 : -1;
      if (pSport === 'volleyball') { const cols = Math.ceil(n / 2), c = Math.floor(i / 2), r = i % 2; p.hx = d * (1.2 + (cols > 1 ? c * 2.6 / (cols - 1) : 1.3)); p.hz = (r ? 1 : -1) * 1.3 * (n === 1 ? 0 : 1); }
      else { const lanes = [0, -2.2, 2.2, -1.1, 1.1, -3, 3][i % 7]; p.hx = d * (1.2 + (i % 3) * 1.6); p.hz = lanes; }
      if (!p.x && !p.z) { p.x = p.hx; p.z = p.hz; }
    }));
  }
  function setPlayers(nL, nR, off, sport) {
    pOff = off; pSport = sport;
    const want = [Math.min(nL, 7), Math.min(nR, 7)];
    for (const side of [0, 1]) {
      let have = people.filter(p => p.side === side);
      while (have.length < want[side]) { const p = person(side); p.x = (side ? 1 : -1) * (FW / 2 + 1); p.z = 4.6; people.push(p); have.push(p); }
      while (have.length > want[side]) { const p = have.pop(); field.remove(p.g); people.splice(people.indexOf(p), 1); if (B.holder === p) B.holder = null; }
    }
    homes();
    if (reduce) people.forEach(p => { p.x = p.hx; p.z = p.hz; p.g.position.set(p.x, .12, p.z); p.g.visible = !off; });
  }
  function passTo(target, now) {
    B.from.copy(ball.position); B.holder = null;
    B.to.set(target.x, .26, target.z);
    const d = B.from.distanceTo(B.to); B.dur = pSport === 'volleyball' ? 1.3 : Math.max(.5, d / 7); B.h = pSport === 'volleyball' ? 2.2 : Math.min(.9, d * .08); B.t = 0; B.target = target;
  }
  function simPeople(dt, t) {
    const vis = !pOff && people.length > 0;
    people.forEach(p => p.g.visible = !pOff);
    if (!vis) { ball.position.set(0, .26, 0); return; }
    // ball
    if (B.t < 1) {
      B.t = Math.min(1, B.t + dt / B.dur);
      ball.position.lerpVectors(B.from, B.to, B.t); ball.position.y = .26 + Math.sin(B.t * Math.PI) * B.h;
      if (B.target) { B.to.x += (B.target.x - B.to.x) * .1; B.to.z += (B.target.z - B.to.z) * .1; }
      if (B.t >= 1 && B.goal) { B.wait = 1.8; B.target = null; people.forEach(p => { if (p.side === B.goal.side) p.cheer = 1.6; }); onGoal && onGoal(B.goal.side); B.goal = null; }
      else if (B.t >= 1) { B.holder = B.target; B.hold = pSport === 'volleyball' ? .05 : .5 + Math.random() * .7; if (pSport === 'volleyball' && B.holder) B.holder.jump = 1; }
    } else if (B.wait > 0) {
      B.wait -= dt;
      if (B.wait <= 0) { ball.position.set(0, .26, 0); const conc = people.filter(p => p.side !== B.last); const p = (conc.length ? conc : people)[Math.floor(Math.random() * (conc.length || people.length))]; passTo(p, t); }
    } else if (B.holder) {
      const h = B.holder; B.hold -= dt;
      const dir = h.side ? -1 : 1;
      const gx = dir * (FW / 2 - .26);
      if (pSport === 'football' && B.hold <= 0 && Math.abs(gx - h.x) < 6.6 && Math.random() < (Math.abs(gx - h.x) < 4.5 ? .5 : .22)) {
        B.from.copy(ball.position); B.holder = null; B.target = null; B.last = h.side;
        B.to.set(gx + dir * .3, .26, (Math.random() - .5) * 1.1); B.dur = .55; B.h = .35; B.t = 0; B.goal = { side: h.side };
        return movePeople(dt, t);
      }
      ball.position.set(h.x + dir * .2, .26, h.z); ball.rotation.z -= dt * 6;
      if (B.hold <= 0) {
        const pool = pSport === 'volleyball' ? people.filter(p => p.side !== h.side) : people.filter(p => p !== h && (p.side === h.side ? Math.random() < .7 : Math.random() < .35));
        const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : people.find(p => p !== h);
        if (pick) passTo(pick, t); else B.hold = 1;
      }
    } else { const p = people[Math.floor(Math.random() * people.length)]; passTo(p, t); }
    movePeople(dt, t);
  }
  function movePeople(dt, t) {
    people.forEach(p => {
      let tx = p.hx + Math.sin(t * .7 + p.ph) * .5, tz = p.hz + Math.cos(t * .6 + p.ph) * .5;
      if (pSport === 'football') {
        if (B.holder === p) { tx = p.x + (p.side ? -1 : 1) * 1.2; tz = p.z + Math.sin(t + p.ph) * .6; }
        else if (B.target === p && B.t < 1) { tx = B.to.x; tz = B.to.z; }
        else { tx = lerpN(tx, ball.position.x, .25); tz = lerpN(tz, ball.position.z, .25); }
        tx = Math.max(-FW / 2 + .5, Math.min(FW / 2 - .5, tx)); tz = Math.max(-FD / 2 + .5, Math.min(FD / 2 - .5, tz));
      } else { tx = p.hx + Math.sin(t * .9 + p.ph) * .25; tz = p.hz + Math.cos(t * .8 + p.ph) * .25; if (B.target === p && B.t < 1) { tx = B.to.x; tz = B.to.z; } }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), sp = Math.min(d * 2.2, pSport === 'football' ? 2.4 : 1.6);
      if (d > .01) { p.x += dx / d * sp * dt; p.z += dz / d * sp * dt; p.g.rotation.y += ((Math.atan2(dx, dz) - p.g.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 8); }
      p.sp += (sp - p.sp) * Math.min(1, dt * 6); p.ph += dt * (4 + p.sp * 5);
      const sw = Math.sin(p.ph) * Math.min(.8, p.sp * .45);
      p.legs[0].rotation.x = sw; p.legs[1].rotation.x = -sw;
      if (p.cheer > 0) { p.cheer -= dt; if (p.jump <= 0) p.jump = 1; }
      p.jump = Math.max(0, p.jump - dt * 2.2);
      p.g.position.set(p.x, .12 + Math.sin(p.jump * Math.PI) * .45 + Math.abs(Math.sin(p.ph)) * .03 * p.sp, p.z);
    });
  }
  const lerpN = (a, b, k) => a + (b - a) * k;

  // locker rooms
  const rooms = [], hits = [];
  ROOM_POS.forEach(([x, z], t) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    box(RW + .2, .1, RD + .2, BLACK, 0, .05, 0, g, false);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), new THREE.MeshStandardMaterial({ color: 0x262626, roughness: .95 }));
    fl.rotation.x = -Math.PI / 2; fl.position.y = .102; fl.receiveShadow = true; g.add(fl);
    const y = .1 + WH / 2;
    box(RW + WT, WH, WT, WHITE, 0, y, -RD / 2, g);
    box(RW + WT, WH * .55, WT, WHITE, 0, .1 + WH * .275, RD / 2, g);
    // left wall with a door opening, right wall solid
    const dw = .62, seg = (RD - dw) / 2;
    box(WT, WH, seg, WHITE, -RW / 2, y, -RD / 2 + seg / 2, g); box(WT, WH, seg, WHITE, -RW / 2, y, RD / 2 - seg / 2, g);
    box(WT, .1, dw, WHITE, -RW / 2, .1 + WH - .05, 0, g);
    box(WT, WH, RD, WHITE, RW / 2, y, 0, g);
    // bench
    box(RW * .52, .07, .3, WHITE, .1, .36, .42, g);
    for (const bx of [-1, 0, 1]) box(.05, .25, .22, BLACK, .1 + bx * RW * .22, .22, .42, g, false);

    const lockers = [];
    const z0 = -RD / 2 + WT / 2;
    for (let i = 0; i < SLOTS; i++) {
      const lx = -RW / 2 + .3 + LW * (i + .5);
      const lg = new THREE.Group(); lg.position.set(lx, .1, z0 + LD / 2); g.add(lg);
      const body = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 });
      const inner = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: .8 });
      box(.03, LH, LD, body, -LW / 2 + .02, LH / 2, 0, lg); box(.03, LH, LD, body, LW / 2 - .02, LH / 2, 0, lg);
      box(LW - .01, .12, LD, body, 0, LH - .06, 0, lg);
      box(LW - .05, .2, LD - .02, body, 0, .1, .01, lg);
      box(LW - .05, LH - .32, .02, inner, 0, .2 + (LH - .32) / 2, -LD / 2 + .015, lg, false);
      const jersey = new THREE.Mesh(new THREE.PlaneGeometry(.36, .4), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      jersey.position.set(0, .6, -LD / 2 + .06); jersey.scale.setScalar(.001); lg.add(jersey);
      const pickBox = new THREE.Mesh(new THREE.BoxGeometry(LW, LH, LD), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      pickBox.position.y = LH / 2; pickBox.userData = { team: t, locker: i }; lg.add(pickBox); hits.push(pickBox);
      const mark = new THREE.Mesh(new THREE.CircleGeometry(.12, 24), new THREE.MeshBasicMaterial({ color: TEAL }));
      mark.position.set(0, LH + .2, 0); mark.scale.setScalar(.001);
      const tick = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.05, 0, .01), new THREE.Vector3(-.01, -.04, .01), new THREE.Vector3(.06, .05, .01)]), new THREE.LineBasicMaterial({ color: 0xffffff }));
      mark.add(tick); lg.add(mark);
      lockers.push({ g: lg, body, inner, jersey, mark, col: new THREE.Color(0xffffff), tex: null, key: '', s: 0, ts: 0, ms: 0, tms: 0, lift: 0, v: 1, tv: 1, pk: 0, pkv: 0 });
    }
    const pick = new THREE.Mesh(new THREE.BoxGeometry(RW + .3, 1.3, RD + .3), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    pick.position.y = .65; pick.userData = { team: t, locker: -1 }; g.add(pick); hits.push(pick);
    // selection frame on the ground
    const fr = new THREE.Mesh(new THREE.RingGeometry(1, 1.04, 4, 1, Math.PI / 4), new THREE.MeshBasicMaterial({ color: ORA, transparent: true, opacity: 0, depthWrite: false }));
    fr.rotation.x = -Math.PI / 2; fr.position.y = .01; fr.scale.set((RW + .9) / Math.SQRT2, (RD + .9) / Math.SQRT2, 1); g.add(fr);
    const L = labelCanvas();
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: L.t, transparent: true, depthWrite: false }));
    label.scale.set(6.4, 1, 1); label.position.set(0, 2.05, -RD / 2); label.renderOrder = 5; g.add(label);
    rooms.push({ g, lockers, fr, L, label, frO: 0, lab: '' });
  });

  // sizing: fit the whole complex, closer when a room is in focus
  let W = 0, H = 0, focus = -1, dist = 34, goalDist = 34;
  const goalT = new THREE.Vector3(0, 0, 0);
  const wide = () => W / Math.max(1, H) > 1.2;
  const fitDist = () => { const a = W / Math.max(1, H); if (a > 1.2) return 34; return 30 * Math.max(1, Math.pow(1.6 / a, .72)); };
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (w === W && h === H) return; W = w; H = h;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    goalDist = focus < 0 ? fitDist() : fitDist() * .6;
  }
  size(); dist = goalDist;
  cam.position.copy(DIR).multiplyScalar(dist); controls.target.set(wide() ? 3.2 : 0, 0, wide() ? -.4 : -1.2); controls.update();
  new ResizeObserver(size).observe(canvas);

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hitAt(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const all = ray.intersectObjects(hits, false);
    const vis = all.filter(h => h.object.userData.locker < 0 || rooms[h.object.userData.team].lockers[h.object.userData.locker].tv > 0);
    return vis.find(h => h.object.userData.locker >= 0 && h.object.userData.team === vis[0]?.object.userData.team) || vis[0];
  }
  let down = null, hoverT = -1;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const h = hitAt(e); onPick && onPick(h ? h.object.userData.team : -1, h ? h.object.userData.locker : -1);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const h = hitAt(e), t = h ? h.object.userData.team : -1;
    canvas.style.cursor = t >= 0 ? 'pointer' : 'grab';
    if (t !== hoverT) hoverT = t;
    onHover && onHover(t, h ? h.object.userData.locker : -1, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => { hoverT = -1; onHover && onHover(-1, -1); });

  const shirtCache = {};
  const shirt = (num, mine) => shirtCache[num + mine] || (shirtCache[num + mine] = shirtTexture(num, mine ? '#d95e00' : '#b52400'));
  const C = { free: new THREE.Color(0xffffff), busy: new THREE.Color(RED), mine: new THREE.Color(ORA), closed: new THREE.Color(0xb9b9b9), pick: new THREE.Color(0xffd9b3), off: new THREE.Color(0xf3f3f3) };
  const tmp = new THREE.Color();

  // state from the page: [{name, cap, players:[{num, mine, came}], off}]
  function update(teams, sel, lk = -1) {
    const off = teams.some(x => x.off);
    setPlayers((teams[0]?.players.length || 0) + (teams[2]?.players.length || 0), (teams[1]?.players.length || 0) + (teams[3]?.players.length || 0), off, pSport);
    teams.forEach((tm, t) => {
      const R = rooms[t];
      R.lockers.forEach((L, i) => {
        const p = tm.players.find(x => x.slot === i);
        L.pk = t === sel && i === lk && !p ? 1 : 0;
        L.tv = i < tm.cap ? 1 : 0;
        const st = i >= tm.cap ? 'free' : tm.off ? 'off' : p ? (p.mine ? 'mine' : 'busy') : 'free';
        L.col.copy(L.pk ? C.pick : C[st]);
        L.ts = p && !tm.off && i < tm.cap ? 1 : 0;
        L.tms = p && p.came && !tm.off ? 1 : 0;
        if (p && L.key !== p.num + p.mine) { L.key = p.num + p.mine; L.jersey.material.map = shirt(p.num, p.mine); L.jersey.material.needsUpdate = true; }
      });
      const state = tm.off ? 'off' : sel === t ? 'sel' : '';
      const lab = `${window.getLang ? window.getLang() : ""}|${tm.name}|${tm.players.length}|${tm.cap}|${state}`;
      if (lab !== R.lab) { R.lab = lab; drawLabel(R.L, tm.name, Math.min(tm.players.length, tm.cap), tm.cap, state); }
    });
  }
  function pulse(t, i) { const L = rooms[t].lockers[i]; if (L) L.lift = 1; }
  function setFocus(t) {
    focus = t;
    rooms.forEach((R, k) => R.frT = k === t ? 1 : 0);
    if (t < 0) { goalT.set(wide() ? 3.2 : 0, 0, wide() ? -.4 : -1.2); goalDist = fitDist(); }
    else { const [x, z] = ROOM_POS[t]; goalT.set(x + (wide() ? 2.2 : 0), .5, z + (wide() ? .6 : 0)); goalDist = fitDist() * .6; }
  }
  setFocus(-1);

  const off = new THREE.Vector3();
  function frame(dt, t) {
    size();
    const k = 1 - Math.pow(.002, dt);
    controls.target.lerp(goalT, k * .9);
    off.copy(cam.position).sub(controls.target); dist += (goalDist - dist) * k * .9; off.setLength(dist); cam.position.copy(controls.target).add(off);
    controls.update();
    scene.fog.near = dist * 1.05; scene.fog.far = dist * 2.1;
    rooms.forEach(R => {
      R.frO += ((R.frT || 0) - R.frO) * k; R.fr.material.opacity = R.frO * (.75 + .25 * Math.sin(t * 4));
      R.lockers.forEach(L => {
        L.body.color.lerp(L.col, k); tmp.copy(L.body.color).multiplyScalar(.86); L.inner.color.copy(tmp);
        L.s += (L.ts - L.s) * k; L.jersey.scale.setScalar(Math.max(.001, L.s));
        L.ms += (L.tms - L.ms) * k * 1.2; L.mark.scale.setScalar(Math.max(.001, L.ms)); L.mark.quaternion.copy(cam.quaternion);
        L.pkv += (L.pk - L.pkv) * k; L.body.emissive.setRGB(L.pkv * (.32 + .12 * Math.sin(t * 5)), L.pkv * .12, 0);
        L.lift = Math.max(0, L.lift - dt * 1.6); L.g.position.y = .1 + Math.sin(L.lift * Math.PI) * .22 + L.pkv * .12;
        L.v += (L.tv - L.v) * Math.min(1, k * 1.3); L.g.visible = L.v > .01;
        L.g.scale.set(.6 + .4 * L.v, Math.max(.001, L.v), 1);
      });
    });
    if (!reduce) simPeople(dt, t);
    renderer.render(scene, cam);
  }
  let on = false, raf = 0, last = performance.now();
  const tick = now => { const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; frame(dt, now / 1000); if (on) raf = requestAnimationFrame(tick); };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !on) { on = true; last = performance.now(); raf = requestAnimationFrame(tick); }
    else if (!e.isIntersecting) { on = false; cancelAnimationFrame(raf); }
  }, { rootMargin: '100px' }).observe(canvas);
  frame(1, 0);

  function setSport(k) { pSport = k; homes(); B.t = 1; B.holder = null; B.goal = null; B.wait = 0; turfM.map = TEX[k]; turfM.needsUpdate = true; goals.visible = k === 'football'; net.visible = k === 'volleyball'; ball.position.x = k === 'volleyball' ? -2.2 : 0; }
  return { update, pulse, setFocus, setSport };
}
