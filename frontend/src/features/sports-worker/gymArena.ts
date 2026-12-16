// 3D gym for layout_template "gym": every machine stands on its own mat. The mat colour is the
// state — white free, red taken (someone in a primary hard hat is training), accent yours,
// primary the one you picked. The model comes from the machine kind chosen by the admin. Plain three.js, no React: Gym3D.tsx owns it.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { MachineKind } from './types'

export type GymMachine = { code: string; name: string; kind: MachineKind }
export type GymState = { machines: GymMachine[]; taken: string[]; mine: string | null; selected: string | null }
export type GymHandle = { update: (s: GymState) => void; dispose: () => void; rotate: (dir: 1 | -1) => void; zoom: (dir: 1 | -1) => void; reset: () => void }

const PER_ROW = 4
const SX = 3.1
const SZ = 3.5
const MAT_W = 2.4
const MAT_D = 2.8

export function createGymArena(canvas: HTMLCanvasElement, { onPick, reduceMotion = false }: { onPick: (code: string) => void; reduceMotion?: boolean }): GymHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200)
  const controls = new OrbitControls(cam, canvas)
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, enableZoom: false, maxPolarAngle: 1.15, minPolarAngle: 0.4, rotateSpeed: 0.6 })
  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x)

  scene.add(new THREE.HemisphereLight(0xffffff, 0xdedede, 1.7))
  const sun = new THREE.DirectionalLight(0xffffff, 1.2)
  sun.position.set(8, 16, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 })
  sun.shadow.bias = -0.0005
  scene.add(sun)

  // white sheet with a light grid and accent crosses, as in the team arena
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(140, 140)), keep(new THREE.MeshBasicMaterial({ color: 0xfafafa })))
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  const gp: number[] = [], cp: number[] = [], N = 30, S = 1.6
  for (let i = -N; i <= N; i++) gp.push(i * S, 0.002, -N * S, i * S, 0.002, N * S, -N * S, 0.002, i * S, N * S, 0.002, i * S)
  for (let i = -N; i <= N; i += 3) for (let j = -N; j <= N; j += 3) { const x = i * S, z = j * S, k = 0.2; cp.push(x - k, 0.004, z, x + k, 0.004, z, x, 0.004, z - k, x, 0.004, z + k) }
  const lg = keep(new THREE.BufferGeometry()); lg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3))
  scene.add(new THREE.LineSegments(lg, keep(new THREE.LineBasicMaterial({ color: 0xe6e6e6 }))))
  const cg = keep(new THREE.BufferGeometry()); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3))
  scene.add(new THREE.LineSegments(cg, keep(new THREE.LineBasicMaterial({ color: 0x0ea5e9 }))))

  const mat = (color: number, rough = 0.7, metal = 0) => keep(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }))
  const M = { frame: mat(0x333333, 0.5, 0.3), pad: mat(0x1a1a1a, 0.9), steel: mat(0xa7a7a7, 0.35, 0.8), plate: mat(0x111111, 0.6, 0.2), floor: mat(0x3a3a3a, 0.95), wall: mat(0xffffff, 0.9), mirror: mat(0xdfe3e6, 0.15, 0.6), body: mat(0x333333, 0.8), hat: mat(0x2563eb, 0.5) }
  const geo = { box: keep(new THREE.BoxGeometry(1, 1, 1)), cyl: keep(new THREE.CylinderGeometry(1, 1, 1, 20)), sph: keep(new THREE.SphereGeometry(1, 20, 14)) }
  const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const o = new THREE.Mesh(geo.box, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o
  }
  const cyl = (m: THREE.Material, r: number, h: number, x: number, y: number, z: number, parent: THREE.Object3D, rx = 0, rz = 0) => {
    const o = new THREE.Mesh(geo.cyl, m); o.scale.set(r, h, r); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; parent.add(o); return o
  }
  const plates = (x: number, y: number, z: number, half: number, g: THREE.Object3D) => {
    cyl(M.steel, 0.03, half * 2, x, y, z, g, 0, Math.PI / 2)
    for (const s of [-1, 1]) for (const k of [0, 1]) cyl(M.plate, 0.26 - k * 0.06, 0.06, x + s * (half - 0.12 - k * 0.08), y, z, g, 0, Math.PI / 2)
  }

  function model(kind: MachineKind, g: THREE.Object3D) {
    if (kind === 'treadmill') {
      box(M.frame, 0.9, 0.22, 1.9, 0, 0.2, 0.1, g); box(M.pad, 0.72, 0.03, 1.6, 0, 0.32, 0.15, g)
      for (const s of [-1, 1]) cyl(M.steel, 0.04, 1.05, s * 0.4, 0.8, -0.75, g)
      box(M.frame, 0.9, 0.32, 0.14, 0, 1.36, -0.78, g)
    } else if (kind === 'bike') {
      box(M.frame, 0.5, 0.1, 1.2, 0, 0.1, 0, g); cyl(M.frame, 0.26, 0.1, 0, 0.42, -0.38, g, 0, Math.PI / 2)
      cyl(M.steel, 0.04, 0.75, 0, 0.55, 0.3, g); box(M.pad, 0.3, 0.08, 0.36, 0, 0.95, 0.33, g)
      cyl(M.steel, 0.04, 0.9, 0, 0.6, -0.4, g, -0.25); box(M.frame, 0.55, 0.05, 0.08, 0, 1.06, -0.5, g)
    } else if (kind === 'bench') {
      for (const z of [-0.5, 0.5]) box(M.frame, 0.08, 0.42, 0.08, 0, 0.21, z, g)
      box(M.pad, 0.42, 0.12, 1.35, 0, 0.48, 0, g)
      for (const s of [-1, 1]) cyl(M.frame, 0.05, 1.2, s * 0.55, 0.6, -0.55, g)
      plates(0, 1.16, -0.55, 0.95, g)
    } else if (kind === 'rack') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(M.frame, 0.05, 2.2, sx * 0.62, 1.1, sz * 0.55, g)
      for (const sz of [-1, 1]) box(M.frame, 1.3, 0.08, 0.08, 0, 2.2, sz * 0.55, g)
      for (const sx of [-1, 1]) box(M.frame, 0.08, 0.08, 1.18, sx * 0.62, 2.2, 0, g)
      plates(0, 1.35, -0.3, 1.0, g)
    } else if (kind === 'rower') {
      box(M.steel, 0.16, 0.08, 2.2, 0, 0.3, 0.1, g); box(M.pad, 0.36, 0.1, 0.36, 0, 0.42, 0.35, g)
      cyl(M.frame, 0.32, 0.2, 0, 0.38, -0.95, g, 0, Math.PI / 2); for (const z of [-0.85, 1.05]) box(M.frame, 0.5, 0.26, 0.1, 0, 0.13, z, g)
    } else {
      box(M.frame, 0.7, 2.1, 0.32, 0, 1.05, -0.7, g); box(M.plate, 0.4, 0.9, 0.18, 0, 0.6, -0.5, g)
      box(M.pad, 0.45, 0.1, 0.45, 0, 0.5, 0.25, g); cyl(M.frame, 0.05, 0.45, 0, 0.23, 0.25, g)
      box(M.pad, 0.45, 0.55, 0.08, 0, 0.85, 0.02, g); cyl(M.steel, 0.012, 1.4, 0, 1.4, -0.38, g)
    }
  }

  function canvas2d(w: number, h: number) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    return { c, g: c.getContext('2d')! }
  }

  type Station = { code: string; g: THREE.Group; mat: THREE.MeshStandardMaterial; col: THREE.Color; pk: number; pkv: number; lift: number; person: THREE.Group; ps: number; tps: number; labC: HTMLCanvasElement; labT: THREE.CanvasTexture; lab: string; name: string }
  const stations: Station[] = []
  const hits: THREE.Object3D[] = []
  let room: THREE.Group | null = null
  let built = ''
  let roomW = 6, roomD = 6

  function build(machines: GymMachine[]) {
    if (room) scene.remove(room)
    stations.length = 0; hits.length = 0
    room = new THREE.Group(); scene.add(room)
    const n = Math.max(1, machines.length), cols = Math.min(PER_ROW, n), rows = Math.ceil(n / PER_ROW)
    roomW = cols * SX + 1.6; roomD = rows * SZ + 1.8
    const floor = box(M.floor, roomW, 0.08, roomD, 0, 0.04, 0, room); floor.castShadow = false
    box(M.wall, roomW, 2.6, 0.14, 0, 1.3, -roomD / 2 - 0.07, room)
    box(M.wall, 0.14, 2.6, roomD, -roomW / 2 - 0.07, 1.3, 0, room)
    box(M.mirror, roomW - 1, 1.5, 0.03, 0, 1.35, -roomD / 2 + 0.02, room)
    machines.forEach((m, i) => {
      const r = Math.floor(i / PER_ROW), c = i % PER_ROW, inRow = Math.min(PER_ROW, n - r * PER_ROW)
      const g = new THREE.Group(); g.position.set((c - (inRow - 1) / 2) * SX, 0.08, (r - (rows - 1) / 2) * SZ); room!.add(g)
      const mm = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }))
      const matMesh = new THREE.Mesh(geo.box, mm); matMesh.scale.set(MAT_W, 0.06, MAT_D); matMesh.position.y = 0.03; matMesh.receiveShadow = true; g.add(matMesh)
      const mg = new THREE.Group(); mg.position.y = 0.06; model(m.kind, mg); g.add(mg)
      const person = new THREE.Group(); person.position.set(0.85, 0.06, 0.75)
      const b = new THREE.Mesh(geo.cyl, M.body); b.scale.set(0.2, 1, 0.2); b.position.y = 0.5; b.castShadow = true; person.add(b)
      const h = new THREE.Mesh(geo.sph, M.hat); h.scale.setScalar(0.17); h.position.y = 1.15; h.castShadow = true; person.add(h)
      person.scale.setScalar(0.001); g.add(person)
      const { c: labC } = canvas2d(512, 112), labT = keep(new THREE.CanvasTexture(labC)); labT.colorSpace = THREE.SRGBColorSpace
      const label = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: labT, transparent: true, depthWrite: false })))
      label.scale.set(3.2, 0.7, 1); label.position.set(0, 2.9, 0); label.renderOrder = 5; g.add(label)
      const hit = new THREE.Mesh(geo.box, keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })))
      hit.scale.set(MAT_W, 2.4, MAT_D); hit.position.y = 1.2; hit.userData = { i }; g.add(hit); hits.push(hit)
      stations.push({ code: m.code, g, mat: mm, col: new THREE.Color(0xffffff), pk: 0, pkv: 0, lift: 0, person, ps: 0, tps: 0, labC, labT, lab: '', name: m.name || m.code })
    })
    fit(true)
  }

  function drawLabel(s: Station, sel: boolean, busy: boolean) {
    const g = s.labC.getContext('2d')!
    g.clearRect(0, 0, 512, 112)
    const text = s.name.length > 22 ? s.name.slice(0, 21) + '…' : s.name
    g.font = '600 40px Onest, system-ui, sans-serif'; g.textBaseline = 'middle'
    const w = Math.min(492, g.measureText(text).width + 48), x0 = (512 - w) / 2
    g.fillStyle = sel ? '#0EA5E9' : busy ? 'rgba(255,255,255,.75)' : '#ffffff'; g.beginPath(); g.roundRect(x0, 16, w, 80, 40); g.fill()
    if (!sel) { g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2; g.stroke() }
    g.fillStyle = sel ? '#fff' : busy ? '#8a8a8a' : '#111'; g.textAlign = 'center'; g.fillText(text, 256, 58)
    s.labT.needsUpdate = true
  }

  // camera
  let W = 0, H = 0, dist = 20, goalDist = 20
  const DIR = new THREE.Vector3(0.55, 1.05, 1).normalize()
  const target = new THREE.Vector3(0, 0.6, 0)
  function fit(snap = false) {
    const a = W / Math.max(1, H), span = Math.max(roomW, roomD * 1.1)
    goalDist = span * 1.3 * Math.max(1, Math.pow(1.4 / Math.max(0.3, a), 0.8)) + 2.5
    if (snap) { dist = goalDist; cam.position.copy(DIR).multiplyScalar(dist).add(target); controls.target.copy(target); controls.update() }
  }
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h || (w === W && h === H)) return
    W = w; H = h; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); fit()
  }
  size(); fit(true)

  // view buttons: turn by 45°, zoom in steps, back to the start framing
  const UP = new THREE.Vector3(0, 1, 0)
  let spin = 0, zoomK = 1
  const view = {
    rotate: (dir: 1 | -1) => { spin += dir * (Math.PI / 4) },
    zoom: (dir: 1 | -1) => { zoomK = Math.min(1.6, Math.max(0.45, zoomK * (dir > 0 ? 0.8 : 1.25))) },
    reset: () => { spin = 0; zoomK = 1; fit(true) },
  }
  const ro = new ResizeObserver(size); ro.observe(canvas)

  // picking
  let state: GymState = { machines: [], taken: [], mine: null, selected: null }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  const hitAt = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, cam)
    return ray.intersectObjects(hits, false)[0]
  }
  let down: { x: number; y: number } | null = null
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY } }
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return
    const h = hitAt(e)
    if (!h) return
    const s = stations[(h.object.userData as { i: number }).i]
    if (!s) return
    if (state.taken.includes(s.code) && state.mine !== s.code) { s.lift = 1; return }
    onPick(s.code)
  }
  const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse') canvas.style.cursor = hitAt(e) ? 'pointer' : 'grab' }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointermove', onMove)

  const C = { free: new THREE.Color(0xffffff), busy: new THREE.Color(0xe22d00), mine: new THREE.Color(0x0ea5e9), pick: new THREE.Color(0x2563eb) }
  function update(s: GymState) {
    state = s
    const key = s.machines.map((m) => `${m.code}:${m.name}:${m.kind}`).join('|')
    if (key !== built) { built = key; build(s.machines) }
    for (const st of stations) {
      const busy = s.taken.includes(st.code), mine = s.mine === st.code, picked = s.selected === st.code && !busy
      st.col.copy(picked ? C.pick : mine ? C.mine : busy ? C.busy : C.free)
      st.pk = picked ? 1 : 0
      st.tps = busy ? 1 : 0
      if (picked) st.lift = 1
      const lab = `${picked || mine}|${busy}`
      if (lab !== st.lab) { st.lab = lab; drawLabel(st, picked || mine, busy && !mine) }
    }
  }

  function frame(dt: number, t: number) {
    size()
    const k = 1 - Math.pow(0.002, dt)
    dist += (goalDist * zoomK - dist) * k
    const off = cam.position.clone().sub(controls.target).setLength(dist)
    if (Math.abs(spin) > 1e-4) { const d = spin * k; spin -= d; off.applyAxisAngle(UP, d) }
    cam.position.copy(controls.target).add(off)
    controls.update()
    for (const s of stations) {
      s.mat.color.lerp(s.col, k)
      s.pkv += (s.pk - s.pkv) * k
      s.mat.emissive.setRGB(s.pkv * (0.3 + (reduceMotion ? 0 : 0.12 * Math.sin(t * 5))), s.pkv * 0.12, 0)
      s.lift = Math.max(0, s.lift - dt * 1.6)
      s.g.position.y = 0.08 + Math.sin(s.lift * Math.PI) * 0.18
      s.ps += (s.tps - s.ps) * k
      s.person.scale.setScalar(Math.max(0.001, s.ps))
      if (!reduceMotion && s.tps) s.person.rotation.y = Math.sin(t * 1.5 + s.g.position.x) * 0.4
    }
    renderer.render(scene, cam)
  }
  let on = false, raf = 0, last = performance.now()
  const tick = (now: number) => { const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; frame(dt, now / 1000); if (on) raf = requestAnimationFrame(tick) }
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !on) { on = true; last = performance.now(); raf = requestAnimationFrame(tick) }
    else if (!e.isIntersecting) { on = false; cancelAnimationFrame(raf) }
  })
  io.observe(canvas)
  frame(1, 0)

  return {
    update,
    ...view,
    dispose() {
      on = false; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect()
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointermove', onMove)
      controls.dispose(); disposables.forEach((d) => d.dispose()); renderer.dispose()
    },
  }
}
