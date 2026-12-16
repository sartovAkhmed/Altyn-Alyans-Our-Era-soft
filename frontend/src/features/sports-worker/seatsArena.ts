// 3D hall for layout_template "seats": tiered rows facing a stage, one chair per seat code.
// Chair colour is the state — white free, red taken (someone in a primary hard hat sits there),
// accent yours, primary the one you picked. Plain three.js, no React: Seats3D.tsx owns it.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export type SeatsState = { seats: string[]; cols?: number; taken: string[]; mine: string | null; selected: string | null; rowLabel: (n: number) => string }
export type SeatsHandle = { update: (s: SeatsState) => void; dispose: () => void; rotate: (dir: 1 | -1) => void; zoom: (dir: 1 | -1) => void; reset: () => void }

/** "r2c5" -> row 2, col 5; other codes are laid out by index across `cols`. */
export function seatGrid(seats: string[], cols?: number): { code: string; row: number; col: number }[] {
  const width = cols && cols > 0 ? cols : Math.max(1, Math.ceil(Math.sqrt(seats.length * 2)))
  return seats.map((code, i) => {
    const m = /^r(\d+)c(\d+)$/.exec(code)
    return m ? { code, row: Number(m[1]), col: Number(m[2]) } : { code, row: Math.floor(i / width) + 1, col: (i % width) + 1 }
  })
}

const PX = 0.95
const PZ = 1.25
const STEP = 0.28

export function createSeatsArena(canvas: HTMLCanvasElement, { onPick, reduceMotion = false }: { onPick: (code: string) => void; reduceMotion?: boolean }): SeatsHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 300)
  const controls = new OrbitControls(cam, canvas)
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, enableZoom: false, maxPolarAngle: 1.2, minPolarAngle: 0.4, rotateSpeed: 0.6 })
  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x)

  scene.add(new THREE.HemisphereLight(0xffffff, 0xdedede, 1.7))
  const sun = new THREE.DirectionalLight(0xffffff, 1.2)
  sun.position.set(7, 18, 10)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 })
  sun.shadow.bias = -0.0005
  scene.add(sun)

  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(160, 160)), keep(new THREE.MeshBasicMaterial({ color: 0xfafafa })))
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  const gp: number[] = [], cp: number[] = [], N = 34, S = 1.6
  for (let i = -N; i <= N; i++) gp.push(i * S, 0.002, -N * S, i * S, 0.002, N * S, -N * S, 0.002, i * S, N * S, 0.002, i * S)
  for (let i = -N; i <= N; i += 3) for (let j = -N; j <= N; j += 3) { const x = i * S, z = j * S, k = 0.2; cp.push(x - k, 0.004, z, x + k, 0.004, z, x, 0.004, z - k, x, 0.004, z + k) }
  const lg = keep(new THREE.BufferGeometry()); lg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3))
  scene.add(new THREE.LineSegments(lg, keep(new THREE.LineBasicMaterial({ color: 0xe6e6e6 }))))
  const cg = keep(new THREE.BufferGeometry()); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3))
  scene.add(new THREE.LineSegments(cg, keep(new THREE.LineBasicMaterial({ color: 0x0ea5e9 }))))

  const std = (color: number, rough = 0.8, metal = 0) => keep(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }))
  const M = { tier: std(0x3a3a3a, 0.95), edge: std(0x2563eb, 0.6), stage: std(0xffffff, 0.9), screen: std(0x1a1a1a, 0.3), leg: std(0x646464, 0.4, 0.6), body: std(0x333333), hat: std(0x2563eb, 0.5) }
  const geo = { box: keep(new THREE.BoxGeometry(1, 1, 1)), cyl: keep(new THREE.CylinderGeometry(1, 1, 1, 16)), sph: keep(new THREE.SphereGeometry(1, 18, 12)) }
  const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const o = new THREE.Mesh(geo.box, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o
  }

  type Chair = { code: string; g: THREE.Group; seat: THREE.MeshStandardMaterial; col: THREE.Color; pk: number; pkv: number; lift: number; baseY: number; person: THREE.Group; ps: number; tps: number }
  const chairs: Chair[] = []
  const hits: THREE.Object3D[] = []
  let hall: THREE.Group | null = null
  let built = ''
  let hallW = 8, hallD = 8, hallH = 1

  function rowLabelSprite(text: string) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#111'; g.font = '600 56px Onest, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 68)
    const tex = keep(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace
    const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })))
    sp.scale.set(0.55, 0.55, 1)
    return sp
  }

  function build(s: SeatsState) {
    if (hall) scene.remove(hall)
    chairs.length = 0; hits.length = 0
    hall = new THREE.Group(); scene.add(hall)
    const grid = seatGrid(s.seats, s.cols)
    const rows = Math.max(1, ...grid.map((g) => g.row)), cols = Math.max(1, ...grid.map((g) => g.col))
    hallW = cols * PX + 2; hallD = rows * PZ + 3.2; hallH = rows * STEP
    const z0 = -hallD / 2 + 2.6
    // stage with a screen in front of row 1
    box(M.stage, hallW, 0.3, 1.6, 0, 0.15, -hallD / 2 + 0.8, hall)
    box(M.screen, Math.min(hallW - 1, 7), 1.8, 0.08, 0, 1.4, -hallD / 2 + 0.15, hall)
    for (let r = 1; r <= rows; r++) {
      const y = (r - 1) * STEP, z = z0 + (r - 1) * PZ
      box(M.tier, hallW, y + 0.12, PZ, 0, (y + 0.12) / 2, z, hall)
      box(M.edge, hallW, 0.02, 0.04, 0, y + 0.125, z - PZ / 2 + 0.02, hall)
      const lab = rowLabelSprite(s.rowLabel(r)); lab.position.set(-hallW / 2 + 0.45, y + 0.55, z); hall.add(lab)
    }
    for (const { code, row, col } of grid) {
      const baseY = (row - 1) * STEP + 0.12
      const g = new THREE.Group(); g.position.set((col - (cols + 1) / 2) * PX, baseY, z0 + (row - 1) * PZ); hall.add(g)
      const seat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }))
      box(M.leg, 0.06, 0.4, 0.06, 0, 0.2, 0, g)
      box(seat, 0.62, 0.1, 0.55, 0, 0.45, 0, g)
      box(seat, 0.62, 0.55, 0.08, 0, 0.75, 0.27, g)
      const person = new THREE.Group(); person.position.set(0, 0.5, 0.05)
      const b = new THREE.Mesh(geo.cyl, M.body); b.scale.set(0.2, 0.55, 0.18); b.position.y = 0.3; b.castShadow = true; person.add(b)
      const h = new THREE.Mesh(geo.sph, M.hat); h.scale.setScalar(0.16); h.position.y = 0.72; h.castShadow = true; person.add(h)
      person.scale.setScalar(0.001); g.add(person)
      const hit = new THREE.Mesh(geo.box, keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })))
      hit.scale.set(PX * 0.95, 1.2, PZ * 0.8); hit.position.y = 0.6; hit.userData = { i: chairs.length }; g.add(hit); hits.push(hit)
      chairs.push({ code, g, seat, col: new THREE.Color(0xffffff), pk: 0, pkv: 0, lift: 0, baseY, person, ps: 0, tps: 0 })
    }
    fit(true)
  }

  let W = 0, H = 0, dist = 20, goalDist = 20
  const DIR = new THREE.Vector3(0.45, 0.95, 1).normalize()
  const target = new THREE.Vector3()
  function fit(snap = false) {
    target.set(0, hallH / 2, 0)
    const a = W / Math.max(1, H), span = Math.max(hallW, hallD * 1.05)
    goalDist = span * 1.3 * Math.max(1, Math.pow(1.4 / Math.max(0.3, a), 0.8)) + 2.5
    controls.target.copy(target)
    if (snap) { dist = goalDist; cam.position.copy(DIR).multiplyScalar(dist).add(target); controls.update() }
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

  let state: SeatsState | null = null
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
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || !state) return
    const h = hitAt(e)
    const c = h && chairs[(h.object.userData as { i: number }).i]
    if (!c) return
    if (state.taken.includes(c.code) && state.mine !== c.code) { c.lift = 1; return }
    onPick(c.code)
  }
  const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse') canvas.style.cursor = hitAt(e) ? 'pointer' : 'grab' }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointermove', onMove)

  const C = { free: new THREE.Color(0xffffff), busy: new THREE.Color(0xe22d00), mine: new THREE.Color(0x0ea5e9), pick: new THREE.Color(0x2563eb) }
  function update(s: SeatsState) {
    state = s
    const key = `${s.cols}|${s.seats.join(',')}`
    if (key !== built) { built = key; build(s) }
    for (const c of chairs) {
      const busy = s.taken.includes(c.code), mine = s.mine === c.code, picked = s.selected === c.code && !busy
      c.col.copy(picked ? C.pick : mine ? C.mine : busy ? C.busy : C.free)
      c.pk = picked ? 1 : 0
      c.tps = busy ? 1 : 0
      if (picked) c.lift = 1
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
    for (const c of chairs) {
      c.seat.color.lerp(c.col, k)
      c.pkv += (c.pk - c.pkv) * k
      c.seat.emissive.setRGB(c.pkv * (0.3 + (reduceMotion ? 0 : 0.12 * Math.sin(t * 5))), c.pkv * 0.12, 0)
      c.lift = Math.max(0, c.lift - dt * 1.6)
      c.g.position.y = c.baseY + Math.sin(c.lift * Math.PI) * 0.16
      c.ps += (c.tps - c.ps) * k
      c.person.scale.setScalar(Math.max(0.001, c.ps))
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
