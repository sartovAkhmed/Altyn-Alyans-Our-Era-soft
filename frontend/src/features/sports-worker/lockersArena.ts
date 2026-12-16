// 3D locker room for layout_template "cards" (free visit): a bank of solid, softly lit lockers seen from the front.
// The door colour is the state at a glance — white with a «Норма» handle free, primary picked (the door swings open),
// accent yours (the door stays ajar), red taken. Big numbers on white plates. The bank is laid out in tiers so the
// lockers are as big as possible on the current screen (phone: more tiers, fewer columns = bigger tap targets).
// The locker number is the booking's seat code ("1".."capacity"). Plain three.js, no React: Lockers3D.tsx owns it.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { colors } from '@/brand/tokens'

export type LockersState = { capacity: number; kinds: LockerKind[]; interactive: boolean }
export type LockersHandle = { update: (s: LockersState) => void; dispose: () => void; rotate: (dir: 1 | -1) => void; zoom: (dir: 1 | -1) => void; reset: () => void }
export type LockerKind = 'free' | 'taken' | 'mine' | 'picked'

const LW = 0.74 // locker width
const LH = 0.98 // locker (tier) height
const LD = 0.6
const GAP = 0.03
const BASE = 0.16 // plinth
const MAX_TIERS = 5
const OPEN_PICKED = 0.62 // rad: the picked locker's door swings open
const OPEN_MINE = 0.28 // rad: your locker stays ajar
/** Share of the scene height the bank may take x 2: the view buttons cover the bottom of the scene. */
const FIT_H = 1.55

/** Locker code as stored in the booking: "1".."capacity". */
export const lockerCode = (i: number) => String(i + 1)
/** Number shown on the door. */
export const lockerNumber = (i: number) => String(i + 1)

/** State of each locker from the booked locker codes. Bookings without a locker (older ones) take the first free
 *  lockers, so the picture still says "booked of capacity". `selected` is the free locker the person picked. */
export function lockerKinds(o: { capacity: number; booked: number; taken?: string[]; mine?: string | null; selected?: string | null }): LockerKind[] {
  const n = Math.max(0, o.capacity)
  const kinds: LockerKind[] = Array.from({ length: n }, () => 'free')
  const known = new Set((o.taken ?? []).filter((c) => /^\d+$/.test(c) && Number(c) >= 1 && Number(c) <= n))
  if (o.mine && /^\d+$/.test(o.mine) && Number(o.mine) <= n) known.add(o.mine)
  for (const c of known) kinds[Number(c) - 1] = c === o.mine ? 'mine' : 'taken'
  let anonymous = Math.max(0, o.booked - known.size)
  for (let i = 0; i < n && anonymous > 0; i++) if (kinds[i] === 'free') { kinds[i] = 'taken'; anonymous-- }
  if (o.selected && kinds[Number(o.selected) - 1] === 'free') kinds[Number(o.selected) - 1] = 'picked'
  return kinds
}

/** Columns x tiers of the bank that make the lockers biggest on a screen of this aspect (width / height). */
export function lockerGrid(capacity: number, aspect: number): { cols: number; tiers: number } {
  const n = Math.max(0, Math.floor(capacity))
  if (n === 0) return { cols: 0, tiers: 0 }
  let best = { cols: n, tiers: 1 }
  let bestScale = 0
  for (let t = 1; t <= Math.min(MAX_TIERS, n); t++) {
    const cols = Math.ceil(n / t)
    const tiers = Math.ceil(n / cols)
    const w = cols * (LW + GAP) + 0.6
    const h = (tiers * LH + BASE + 0.8) / (FIT_H / 2) // same framing as the camera (fit)
    const scale = Math.min(Math.max(0.3, aspect) / w, 1 / h)
    if (scale > bestScale + 1e-9) { bestScale = scale; best = { cols, tiers } }
  }
  return best
}

/** Locker i (0-based) in the bank: numbers go left to right, top tier first. */
export const lockerCell = (i: number, cols: number) => ({ col: i % cols, tier: Math.floor(i / cols) })

const hex = (c: string) => new THREE.Color(c)

export function createLockersArena(canvas: HTMLCanvasElement, { onPick, reduceMotion = false }: { onPick: (index: number) => void; reduceMotion?: boolean }): LockersHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 200)
  const controls = new OrbitControls(cam, canvas)
  // calm: only a little turn around the front, no pan, zoom through the buttons
  Object.assign(controls, {
    enableDamping: true, dampingFactor: 0.12, enablePan: false, enableZoom: false, rotateSpeed: 0.45,
    minPolarAngle: 1.12, maxPolarAngle: 1.52, minAzimuthAngle: -0.55, maxAzimuthAngle: 0.55,
  })
  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x)

  const C = {
    free: hex(colors.white), picked: hex(colors.primary), mine: hex(colors.accent), taken: hex(colors.alarm),
    cabinet: hex(colors.gray200), inside: hex(colors.darkGray), plinth: hex(colors.darkGray), wall: hex(colors.gray100),
    norm: hex(colors.norm), handle: hex(colors.darkGray),
  }

  // soft light from the front-top, a warm-neutral fill from the sky, soft shadows on the floor and the wall
  scene.add(new THREE.HemisphereLight(0xffffff, hex(colors.gray300), 1.55))
  const sun = new THREE.DirectionalLight(0xffffff, 1.35)
  sun.position.set(2.5, 6, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.radius = 6
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)

  // clean white room: flat white floor and wall, only the soft shadows are drawn on them
  const flat = keep(new THREE.MeshBasicMaterial({ color: C.wall }))
  const shade = keep(new THREE.ShadowMaterial({ opacity: 0.14 }))
  const plane = (w: number, h: number, place: (m: THREE.Mesh) => void) => {
    for (const m of [flat, shade]) {
      const o = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), m); place(o)
      if (m === shade) { o.receiveShadow = true; o.translateZ(0.002) } // just above the white plane
      scene.add(o)
    }
  }
  plane(60, 30, (o) => { o.rotation.x = -Math.PI / 2 })
  plane(60, 20, (o) => { o.position.set(0, 10, -LD / 2 - 0.02) })

  const cabinetMat = keep(new THREE.MeshStandardMaterial({ color: C.cabinet, roughness: 0.55, metalness: 0.15 }))
  const insideMat = keep(new THREE.MeshStandardMaterial({ color: C.inside, roughness: 0.9 }))
  const plinthMat = keep(new THREE.MeshStandardMaterial({ color: C.plinth, roughness: 0.8 }))
  const ventMat = keep(new THREE.MeshStandardMaterial({ color: C.inside, roughness: 0.8 }))
  const DW = LW - 0.05, DH = LH - 0.06
  const cabinetGeo = keep(new THREE.BoxGeometry(LW + GAP, LH, LD))
  const insideGeo = keep(new THREE.PlaneGeometry(DW - 0.02, DH - 0.02))
  const doorGeo = keep(new THREE.BoxGeometry(DW, DH, 0.035))
  const ventGeo = keep(new THREE.BoxGeometry(DW * 0.5, 0.025, 0.01))
  const handleGeo = keep(new THREE.BoxGeometry(0.045, 0.2, 0.04))
  const plateGeo = keep(new THREE.PlaneGeometry(DW * 0.74, DW * 0.46))
  const hitGeo = keep(new THREE.BoxGeometry(LW + GAP, LH, LD + 0.3))
  const hitMat = keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))

  const plates = new Map<number, THREE.CanvasTexture>()
  function plateTex(i: number) {
    let tex = plates.get(i)
    if (tex) return tex
    const c = document.createElement('canvas'); c.width = 256; c.height = 160
    const g = c.getContext('2d')!
    g.fillStyle = colors.white; g.beginPath(); g.roundRect(4, 4, 248, 152, 26); g.fill()
    g.strokeStyle = colors.darkGray; g.lineWidth = 6; g.stroke()
    g.fillStyle = colors.black; g.font = '600 112px Onest, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(lockerNumber(i), 128, 88)
    tex = keep(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    plates.set(i, tex)
    return tex
  }

  type Locker = {
    door: THREE.Group; doorMat: THREE.MeshStandardMaterial; handleMat: THREE.MeshStandardMaterial
    kind: LockerKind; col: THREE.Color; open: number; openT: number; hv: number; hvv: number; flash: number
  }
  const lockers: Locker[] = []
  const hits: THREE.Mesh[] = []
  let bank: THREE.Group | null = null
  let built = { capacity: -1, cols: 0, tiers: 0 }
  let bankW = 4, bankH = 2

  function build(capacity: number, cols: number, tiers: number) {
    if (bank) scene.remove(bank)
    lockers.length = 0; hits.length = 0
    const grp = new THREE.Group(); bank = grp; scene.add(grp)
    bankW = cols * (LW + GAP); bankH = tiers * LH + BASE
    const plinth = new THREE.Mesh(keep(new THREE.BoxGeometry(bankW + 0.08, BASE, LD - 0.06)), plinthMat)
    plinth.position.set(0, BASE / 2, -0.03); plinth.castShadow = true; plinth.receiveShadow = true; grp.add(plinth)
    const cap = new THREE.Mesh(keep(new THREE.BoxGeometry(bankW + 0.1, 0.05, LD + 0.04)), cabinetMat)
    cap.position.set(0, bankH + 0.025, 0); cap.castShadow = true; grp.add(cap)
    for (let i = 0; i < capacity; i++) {
      const { col, tier } = lockerCell(i, cols)
      const g = new THREE.Group()
      g.position.set(-bankW / 2 + (LW + GAP) * (col + 0.5), BASE + (tiers - tier - 0.5) * LH, 0)
      const cab = new THREE.Mesh(cabinetGeo, cabinetMat); cab.castShadow = true; cab.receiveShadow = true; g.add(cab)
      const inside = new THREE.Mesh(insideGeo, insideMat); inside.position.z = LD / 2 + 0.002; g.add(inside)
      // the door turns on its left hinge
      const door = new THREE.Group(); door.position.set(-DW / 2, 0, LD / 2 + 0.02); g.add(door)
      const doorMat = keep(new THREE.MeshStandardMaterial({ color: C.free, roughness: 0.42, metalness: 0.08 }))
      const panel = new THREE.Mesh(doorGeo, doorMat); panel.position.x = DW / 2; panel.castShadow = true; panel.receiveShadow = true; door.add(panel)
      const plate = new THREE.Mesh(plateGeo, keep(new THREE.MeshBasicMaterial({ map: plateTex(i), transparent: true })))
      plate.position.set(DW / 2, DH / 2 - DW * 0.3, 0.019); door.add(plate)
      for (let v = 0; v < 3; v++) { const vent = new THREE.Mesh(ventGeo, ventMat); vent.position.set(DW / 2, -DH / 2 + 0.12 + v * 0.06, 0.02); door.add(vent) }
      const handleMat = keep(new THREE.MeshStandardMaterial({ color: C.norm, roughness: 0.4, metalness: 0.3 }))
      const handle = new THREE.Mesh(handleGeo, handleMat); handle.position.set(DW - 0.08, -0.02, 0.035); handle.castShadow = true; door.add(handle)
      const hit = new THREE.Mesh(hitGeo, hitMat); hit.position.z = 0.15; hit.userData = { index: i }; g.add(hit); hits.push(hit)
      grp.add(g)
      lockers.push({ door, doorMat, handleMat, kind: 'free', col: C.free.clone(), open: 0, openT: 0, hv: 0, hvv: 0, flash: 0 })
    }
    const s = Math.max(bankW, bankH) / 2 + 1.5
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.5, far: 30 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.target.position.set(0, bankH / 2, 0)
    built = { capacity, cols, tiers }
    fit()
  }

  // camera: from the front, a little from above, the whole bank in view
  let W = 0, H = 0, dist = 8, goalDist = 8
  const DIR = new THREE.Vector3(0, 0.2, 1).normalize()
  const target = new THREE.Vector3(0, 1, 0)
  function fit() {
    const a = W / Math.max(1, H)
    const tan = Math.tan((cam.fov * Math.PI) / 360)
    // the view buttons cover the bottom ~18% of the scene: fit the bank into the part above them
    const halfH = (bankH + 0.8) / FIT_H
    const halfW = (bankW / 2 + 0.3) / Math.max(0.3, a)
    const half = Math.max(halfH, halfW)
    goalDist = Math.max(2.5, half / tan) + LD / 2
    target.set(0, bankH / 2 - 0.18 * half, 0)
  }
  let state: LockersState = { capacity: 0, kinds: [], interactive: true }
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h || (w === W && h === H)) return
    W = w; H = h
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix()
    const g = lockerGrid(state.capacity, w / h)
    if (state.capacity > 0 && (g.cols !== built.cols || g.tiers !== built.tiers)) { build(state.capacity, g.cols, g.tiers); apply() }
    fit()
  }
  size(); dist = goalDist
  cam.position.copy(DIR).multiplyScalar(dist).add(target); controls.target.copy(target); controls.update()
  const ro = new ResizeObserver(size); ro.observe(canvas)

  const UP = new THREE.Vector3(0, 1, 0), off = new THREE.Vector3()
  let spin = 0, zoomK = 1
  const view = {
    rotate: (dir: 1 | -1) => { spin += dir * (Math.PI / 12) },
    zoom: (dir: 1 | -1) => { zoomK = Math.min(1.5, Math.max(0.45, zoomK * (dir > 0 ? 0.8 : 1.25))) },
    reset: () => { spin = 0; zoomK = 1; off.copy(DIR).multiplyScalar(dist); cam.position.copy(controls.target).add(off) },
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  function hitAt(e: PointerEvent): number | null {
    const r = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, cam)
    const h = ray.intersectObjects(hits, false)[0]
    return h ? (h.object.userData.index as number) : null
  }
  const canPick = (i: number | null): i is number => i !== null && !!lockers[i] && state.interactive && (lockers[i].kind === 'free' || lockers[i].kind === 'picked')
  let down: { x: number; y: number } | null = null
  let hovered = -1
  const setHover = (i: number) => {
    if (hovered >= 0 && lockers[hovered]) lockers[hovered].hv = 0
    hovered = i
    if (i >= 0 && lockers[i]) lockers[i].hv = 1
  }
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY } }
  const onUp = (e: PointerEvent) => {
    // a drag turns the view; a tap (finger moved less than ~10 px) picks
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > (e.pointerType === 'mouse' ? 6 : 12)) return
    const i = hitAt(e)
    if (i === null || !lockers[i]) return
    if (!canPick(i)) { lockers[i].flash = 1; return }
    onPick(i)
  }
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const i = hitAt(e)
    const ok = canPick(i)
    canvas.style.cursor = ok ? 'pointer' : 'grab'
    setHover(ok ? i : -1)
  }
  const onLeave = () => setHover(-1)
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerleave', onLeave)

  function apply() {
    lockers.forEach((L, i) => {
      L.kind = state.kinds[i] ?? 'free'
      L.col.copy(C[L.kind])
      L.openT = L.kind === 'picked' ? OPEN_PICKED : L.kind === 'mine' ? OPEN_MINE : 0
      L.handleMat.color.copy(L.kind === 'free' ? C.norm : C.handle)
    })
  }

  function update(s: LockersState) {
    state = s
    const g = lockerGrid(s.capacity, W / Math.max(1, H))
    if (s.capacity !== built.capacity || g.cols !== built.cols || g.tiers !== built.tiers) { hovered = -1; build(s.capacity, g.cols, g.tiers) }
    apply()
  }

  const tmp = new THREE.Color()
  function frame(dt: number) {
    size()
    const k = reduceMotion ? 1 : 1 - Math.exp(-dt * 11)
    controls.target.lerp(target, k)
    off.copy(cam.position).sub(controls.target); dist += (goalDist * zoomK - dist) * k; off.setLength(dist)
    if (Math.abs(spin) > 1e-4) { const d = spin * k; spin -= d; off.applyAxisAngle(UP, d) }
    cam.position.copy(controls.target).add(off)
    controls.update()
    for (const L of lockers) {
      L.hvv += (L.hv - L.hvv) * k
      L.open += (L.openT - L.open) * (reduceMotion ? 1 : 1 - Math.exp(-dt * 7))
      L.flash = Math.max(0, L.flash - dt * 2.5)
      // hover: the door lightens towards primary and opens a crack
      tmp.copy(L.col).lerp(C.picked, L.kind === 'free' ? L.hvv * 0.35 : 0)
      L.doorMat.color.lerp(tmp, k)
      // a little self-light keeps the state colours clean (white stays white) under the soft light
      L.doorMat.emissive.copy(L.doorMat.color).multiplyScalar(0.22).add(tmp.setRGB(L.flash * 0.4, L.flash * 0.05, 0))
      L.door.rotation.y = -(L.open + L.hvv * 0.12)
    }
    renderer.render(scene, cam)
  }
  let on = false, raf = 0, last = performance.now()
  const tick = (now: number) => { const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; frame(dt); if (on) raf = requestAnimationFrame(tick) }
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !on) { on = true; last = performance.now(); raf = requestAnimationFrame(tick) }
    else if (!e.isIntersecting) { on = false; cancelAnimationFrame(raf) }
  })
  io.observe(canvas)
  frame(1)

  return {
    update,
    ...view,
    dispose() {
      on = false; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect()
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerleave', onLeave)
      controls.dispose(); disposables.forEach((d) => d.dispose()); renderer.dispose()
    },
  }
}
