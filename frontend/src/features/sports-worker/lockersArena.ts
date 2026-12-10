// 3D hall for layout_template "cards" (free visit, no seat choice): a row of numbered lockers 01..capacity,
// drawn as line art — white boxes with black outlines on a white grid with orange crosses. Red = taken,
// orange = yours, yellow = under the pointer. Lockers are a picture of "N of M taken": the number is not stored.
// Plain three.js, no React: Lockers3D.tsx owns it.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { colors } from '@/brand/tokens'

export type LockersState = { capacity: number; booked: number; mine: boolean; interactive: boolean }
export type LockersHandle = { update: (s: LockersState) => void; dispose: () => void; rotate: (dir: 1 | -1) => void; zoom: (dir: 1 | -1) => void; reset: () => void }
export type LockerKind = 'free' | 'taken' | 'mine'

const LW = 0.9
const LH = 2
const LD = 0.75
const GAP = 0.06
const ROW_GAP = 2.4
const PER_ROW = 12

/** State of each locker: yours first, then the other taken ones, then free. */
export function lockerKinds(capacity: number, booked: number, mine: boolean): LockerKind[] {
  const n = Math.max(0, capacity)
  const taken = Math.min(n, Math.max(0, booked))
  return Array.from({ length: n }, (_, i) => (mine && i === 0 && taken > 0 ? 'mine' : i < taken ? 'taken' : 'free'))
}

/** Rows of at most PER_ROW lockers, as even as possible (20 -> 10 + 10). */
export function lockerRows(capacity: number): number[] {
  if (capacity <= 0) return []
  const rows = Math.ceil(capacity / PER_ROW)
  const base = Math.floor(capacity / rows)
  return Array.from({ length: rows }, (_, i) => base + (i < capacity % rows ? 1 : 0))
}

export const lockerNumber = (i: number) => String(i + 1).padStart(2, '0')

export function createLockersArena(canvas: HTMLCanvasElement, { onPick, reduceMotion = false }: { onPick: (index: number) => void; reduceMotion?: boolean }): LockersHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 300)
  const controls = new OrbitControls(cam, canvas)
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, enableZoom: false, maxPolarAngle: 1.35, minPolarAngle: 0.5, rotateSpeed: 0.6 })
  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x)
  const C = {
    white: new THREE.Color(colors.white),
    black: new THREE.Color(colors.black),
    taken: new THREE.Color(colors.alarm),
    mine: new THREE.Color(colors.orange),
    hover: new THREE.Color(colors.yellow),
    grid: new THREE.Color(colors.gray200),
    cross: new THREE.Color(colors.orange),
  }

  // ground: white sheet, light grid, orange crosses (the brand's construction-drawing look)
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(160, 160)), keep(new THREE.MeshBasicMaterial({ color: C.white })))
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  const gp: number[] = [], cp: number[] = [], N = 34, S = 1.2
  for (let i = -N; i <= N; i++) gp.push(i * S, 0.002, -N * S, i * S, 0.002, N * S, -N * S, 0.002, i * S, N * S, 0.002, i * S)
  for (let i = -N; i <= N; i += 3) for (let j = -N; j <= N; j += 3) { const x = i * S, z = j * S, k = 0.16; cp.push(x - k, 0.004, z, x + k, 0.004, z, x, 0.004, z - k, x, 0.004, z + k) }
  const lg = keep(new THREE.BufferGeometry()); lg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3))
  scene.add(new THREE.LineSegments(lg, keep(new THREE.LineBasicMaterial({ color: C.grid }))))
  const cg = keep(new THREE.BufferGeometry()); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3))
  scene.add(new THREE.LineSegments(cg, keep(new THREE.LineBasicMaterial({ color: C.cross }))))

  // shared geometry: the body, the door outline, vents and handle as black lines
  const EDGE = keep(new THREE.LineBasicMaterial({ color: C.black }))
  const bodyGeo = keep(new THREE.BoxGeometry(LW, LH, LD))
  const bodyEdges = keep(new THREE.EdgesGeometry(bodyGeo))
  const detail: number[] = []
  const fz = LD / 2 + 0.002, dx = LW / 2 - 0.08, top = LH / 2 - 0.08, bot = -LH / 2 + 0.08
  const seg = (x1: number, y1: number, x2: number, y2: number) => detail.push(x1, y1, fz, x2, y2, fz)
  seg(-dx, top, dx, top); seg(dx, top, dx, bot); seg(dx, bot, -dx, bot); seg(-dx, bot, -dx, top)
  for (let v = 0; v < 4; v++) { const y = top - 0.55 - v * 0.09; seg(-0.22, y, 0.22, y) }
  for (let v = 0; v < 3; v++) { const y = bot + 0.22 + v * 0.09; seg(-0.22, y, 0.22, y) }
  seg(dx - 0.12, 0.08, dx - 0.12, -0.18)
  const detailGeo = keep(new THREE.BufferGeometry()); detailGeo.setAttribute('position', new THREE.Float32BufferAttribute(detail, 3))
  const plateGeo = keep(new THREE.PlaneGeometry(0.46, 0.26))
  const hitGeo = keep(new THREE.BoxGeometry(LW + GAP, LH, LD))
  const hitMat = keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))

  type Locker = { g: THREE.Group; mat: THREE.MeshBasicMaterial; col: THREE.Color; kind: LockerKind; hv: number; hvv: number; lift: number }
  const lockers: Locker[] = []
  const hits: THREE.Mesh[] = []
  let group: THREE.Group | null = null
  let built = -1
  let spanW = 6, spanD = 2

  function numberPlate(i: number) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 72
    const g = c.getContext('2d')!
    g.fillStyle = colors.white; g.fillRect(0, 0, 128, 72)
    g.strokeStyle = colors.black; g.lineWidth = 4; g.strokeRect(2, 2, 124, 68)
    g.fillStyle = colors.black; g.font = '500 44px Onest, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(lockerNumber(i), 64, 39)
    const tex = keep(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    const m = new THREE.Mesh(plateGeo, keep(new THREE.MeshBasicMaterial({ map: tex })))
    m.position.set(0, top - 0.24, fz + 0.001)
    return m
  }

  function build(capacity: number) {
    if (group) scene.remove(group)
    lockers.length = 0; hits.length = 0
    const grp = new THREE.Group(); group = grp; scene.add(grp)
    const rows = lockerRows(capacity)
    let i = 0
    rows.forEach((n, r) => {
      const width = n * (LW + GAP) - GAP
      for (let k = 0; k < n; k++, i++) {
        const g = new THREE.Group()
        g.position.set(-width / 2 + LW / 2 + k * (LW + GAP), LH / 2, -r * ROW_GAP)
        const mat = keep(new THREE.MeshBasicMaterial({ color: C.white }))
        const body = new THREE.Mesh(bodyGeo, mat); g.add(body)
        g.add(new THREE.LineSegments(bodyEdges, EDGE))
        g.add(new THREE.LineSegments(detailGeo, EDGE))
        g.add(numberPlate(i))
        const hit = new THREE.Mesh(hitGeo, hitMat); hit.userData = { index: i }; g.add(hit); hits.push(hit)
        grp.add(g)
        lockers.push({ g, mat, col: C.white.clone(), kind: 'free', hv: 0, hvv: 0, lift: 0 })
      }
    })
    spanW = Math.max(4, ...rows.map((n) => n * (LW + GAP)))
    spanD = Math.max(1, rows.length) * ROW_GAP
    built = capacity
    fit()
  }

  // camera: front, a little from above; fits the whole row
  let W = 0, H = 0, dist = 14, goalDist = 14
  const DIR = new THREE.Vector3(0.15, 0.7, 1).normalize()
  const target = new THREE.Vector3(0, LH / 2, 0)
  function fit() {
    const a = W / Math.max(1, H)
    const fov = (cam.fov * Math.PI) / 180
    const needW = (spanW / 2 + 0.9) / Math.tan(fov / 2) / Math.max(0.4, a)
    const needH = (LH / 2 + spanD * 0.3 + 0.4) / Math.tan(fov / 2)
    goalDist = Math.max(5, needW, needH)
    target.set(0, LH / 2, -(spanD - ROW_GAP) / 2)
  }
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h || (w === W && h === H)) return
    W = w; H = h
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix()
    fit()
  }
  size(); dist = goalDist
  cam.position.copy(DIR).multiplyScalar(dist).add(target); controls.target.copy(target); controls.update()
  const ro = new ResizeObserver(size); ro.observe(canvas)

  const UP = new THREE.Vector3(0, 1, 0), off = new THREE.Vector3()
  let spin = 0, zoomK = 1
  const view = {
    rotate: (dir: 1 | -1) => { spin += dir * (Math.PI / 8) },
    zoom: (dir: 1 | -1) => { zoomK = Math.min(1.6, Math.max(0.4, zoomK * (dir > 0 ? 0.8 : 1.25))) },
    reset: () => { spin = 0; zoomK = 1; off.copy(DIR).multiplyScalar(dist); cam.position.copy(controls.target).add(off) },
  }

  let state: LockersState = { capacity: 0, booked: 0, mine: false, interactive: true }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  function hitAt(e: PointerEvent): number | null {
    const r = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, cam)
    const h = ray.intersectObjects(hits, false)[0]
    return h ? (h.object.userData.index as number) : null
  }
  let down: { x: number; y: number } | null = null
  let hovered = -1
  const setHover = (i: number) => {
    if (hovered >= 0 && lockers[hovered]) lockers[hovered].hv = 0
    hovered = i
    if (i >= 0 && lockers[i]) lockers[i].hv = 1
  }
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY } }
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return
    const i = hitAt(e)
    if (i === null || !lockers[i]) return
    if (lockers[i].kind !== 'free' || !state.interactive) { lockers[i].lift = 1; return }
    setHover(i)
    onPick(i)
  }
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const i = hitAt(e)
    const free = i !== null && lockers[i]?.kind === 'free' && state.interactive
    canvas.style.cursor = free ? 'pointer' : 'grab'
    setHover(free ? i : -1)
  }
  const onLeave = () => setHover(-1)
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerleave', onLeave)

  function update(s: LockersState) {
    state = s
    if (s.capacity !== built) { hovered = -1; build(s.capacity) }
    const kinds = lockerKinds(s.capacity, s.booked, s.mine)
    lockers.forEach((L, i) => {
      L.kind = kinds[i]
      L.col.copy(L.kind === 'mine' ? C.mine : L.kind === 'taken' ? C.taken : C.white)
    })
  }

  const tmp = new THREE.Color()
  function frame(dt: number) {
    size()
    const k = reduceMotion ? 1 : 1 - Math.pow(0.002, dt)
    controls.target.lerp(target, k * 0.9)
    off.copy(cam.position).sub(controls.target); dist += (goalDist * zoomK - dist) * k * 0.9; off.setLength(dist)
    if (Math.abs(spin) > 1e-4) { const d = spin * k; spin -= d; off.applyAxisAngle(UP, d) }
    cam.position.copy(controls.target).add(off)
    controls.update()
    for (const L of lockers) {
      L.hvv += (L.hv - L.hvv) * k
      tmp.copy(L.col).lerp(C.hover, L.kind === 'free' ? L.hvv : 0)
      L.mat.color.lerp(tmp, k)
      L.lift = Math.max(0, L.lift - dt * 2.2)
      L.g.position.y = LH / 2 + Math.sin(L.lift * Math.PI) * 0.15 + L.hvv * 0.08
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
