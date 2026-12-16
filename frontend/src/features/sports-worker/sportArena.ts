// 3D sports complex for team sessions (layout_template "teams"): a field with one locker
// room per team. Each locker is one position of the team (seat code "<team>-<n>").
// White = free, red = taken, accent = yours, primary = the one you picked. Booked players
// run on the field in primary hard hats. Plain three.js, no React: Arena3D.tsx owns it.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import type { TeamSport } from './types'

export type ArenaSport = TeamSport
export type ArenaTeam = { code: string; label: string; size: number; taken: number[]; mine: number | null }
export type ArenaState = { teams: ArenaTeam[]; selected: string | null }
/** onTeam: a room (team) was tapped — the layout editor selects that team. */
export type ArenaOptions = { sport: ArenaSport; onPick: (seat: string | null) => void; onTeam?: (code: string) => void; reduceMotion?: boolean }
export type ArenaHandle = { update: (s: ArenaState) => void; dispose: () => void; rotate: (dir: 1 | -1) => void; zoom: (dir: 1 | -1) => void; reset: () => void }

const ORA = 0x0ea5e9
const RED = 0xe22d00
const MAX_SLOTS = 14
const RW = 5.4
const RD = 2.3
const WH = 0.78
const WT = 0.1
const LD = 0.44
const LH = 1.02
const FW = 13
const FD = 8.4
/** Basketball: court metres -> scene units (court 28 x 15 m fits the field), hoop height scale (rim 3.05 m). */
const BM = 0.42
const BH = 0.6
const COURT_L = 28
const COURT_W = 15
/** Rim centre on each end: 1.575 m in from the baseline, 3.05 m high. */
export const HOOP_X = (COURT_L / 2 - 1.575) * BM
export const RIM_Y = 0.12 + 3.05 * BH
const ROOM_X = 3.6
const ROOM_Z = 6.35
/** Distance between rows of rooms: room depth + room for the team label. */
export const ROOM_ROW_STEP = RD + 2.4

/** Room centres for any number of teams: two rooms above and two below the field, the next teams in new rows
 *  further from the field. A row that is not full is centred (1 room -> x 0; 3 rooms -> 2 above, 1 below). */
export function roomPositions(n: number): [number, number][] {
  const out: [number, number][] = []
  for (let ring = 0; ring * 4 < n; ring++) {
    const z = ROOM_Z + ring * ROOM_ROW_STEP
    const m = Math.min(4, n - ring * 4)
    const top = Math.ceil(m / 2), bottom = m - top
    const xs = (k: number) => (k === 2 ? [-ROOM_X, ROOM_X] : [0])
    for (const x of xs(top)) out.push([x, -z])
    if (bottom) for (const x of xs(bottom)) out.push([x, z])
  }
  return out
}

/** "A-3" -> {team: "A", pos: 3}; null for anything else. */
export function parseSeat(code: string): { team: string; pos: number } | null {
  const i = code.lastIndexOf('-')
  if (i <= 0) return null
  const pos = Number(code.slice(i + 1))
  return Number.isInteger(pos) && pos > 0 ? { team: code.slice(0, i), pos } : null
}

/** Builds per-team state from the server's seat list and taken seats. */
export function teamsFromSeats(seats: string[], taken: string[], mine: string | null, label: (code: string) => string): ArenaTeam[] {
  const teams = new Map<string, ArenaTeam>()
  for (const s of seats) {
    const p = parseSeat(s)
    if (!p) continue
    const t = teams.get(p.team) ?? { code: p.team, label: label(p.team), size: 0, taken: [], mine: null }
    t.size = Math.max(t.size, p.pos)
    teams.set(p.team, t)
  }
  for (const s of taken) {
    const p = parseSeat(s)
    const t = p && teams.get(p.team)
    if (t && p) t.taken.push(p.pos)
  }
  const m = mine ? parseSeat(mine) : null
  if (m && teams.get(m.team)) teams.get(m.team)!.mine = m.pos
  return [...teams.values()]
}

const canvasTex = (c: HTMLCanvasElement, aniso = 4) => {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = aniso
  return t
}

function canvas2d(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return { c, g: c.getContext('2d')! }
}

function shirtTexture(num: number, fill: string) {
  const { c, g } = canvas2d(128, 140)
  g.fillStyle = fill
  g.strokeStyle = 'rgba(0,0,0,.45)'
  g.lineWidth = 3
  g.lineJoin = 'round'
  g.beginPath()
  g.moveTo(40, 10); g.quadraticCurveTo(64, 26, 88, 10); g.lineTo(122, 30); g.lineTo(108, 58); g.lineTo(98, 52)
  g.lineTo(98, 132); g.lineTo(30, 132); g.lineTo(30, 52); g.lineTo(20, 58); g.lineTo(6, 30); g.closePath()
  g.fill(); g.stroke()
  g.fillStyle = '#fff'
  g.font = '600 52px Onest, system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(String(num), 64, 84)
  return canvasTex(c)
}

function fieldTexture() {
  const W = 1300, H = 840, { c, g } = canvas2d(W, H)
  for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#e9ede7' : '#eef1ec'; g.fillRect((i * W) / 10, 0, W / 10, H) }
  g.strokeStyle = '#3d3d3d'; g.lineWidth = 4
  const m = 34
  g.strokeRect(m, m, W - 2 * m, H - 2 * m)
  g.beginPath(); g.moveTo(W / 2, m); g.lineTo(W / 2, H - m); g.stroke()
  g.beginPath(); g.arc(W / 2, H / 2, 100, 0, Math.PI * 2); g.stroke()
  g.fillStyle = '#3d3d3d'
  for (const s of [0, 1]) {
    const x = s ? W - m : m, d = s ? -1 : 1
    g.strokeRect(Math.min(x, x + d * 190), H / 2 - 210, 190, 420)
    g.strokeRect(Math.min(x, x + d * 70), H / 2 - 100, 70, 200)
    g.beginPath(); g.arc(x + d * 140, H / 2, 6, 0, Math.PI * 2); g.fill()
  }
  return canvasTex(c, 8)
}

function courtTexture() {
  const W = 1300, H = 840, { c, g } = canvas2d(W, H)
  g.fillStyle = '#f1f1ef'; g.fillRect(0, 0, W, H)
  g.strokeStyle = '#2f2f2f'; g.lineWidth = 4
  const cw = 900, ch = 450, x0 = (W - cw) / 2, y0 = (H - ch) / 2
  g.strokeRect(x0, y0, cw, ch)
  g.beginPath(); g.moveTo(W / 2, y0 - 60); g.lineTo(W / 2, y0 + ch + 60); g.stroke()
  for (const d of [-1, 1]) { const x = W / 2 + d * 150; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + ch); g.stroke() }
  return canvasTex(c, 8)
}

/** Basketball court: light floor with planks, primary keys and circles, dark lines (FIBA marks). */
function basketballTexture() {
  const W = 1300, H = 840, { c, g } = canvas2d(W, H), px = (BM / FW) * W // pixels per metre
  const L = COURT_L * px, Wd = COURT_W * px, x0 = (W - L) / 2, y0 = (H - Wd) / 2, cy = H / 2
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H)
  g.strokeStyle = 'rgba(167,167,167,.22)'; g.lineWidth = 1.5
  for (let y = 0; y < H; y += 18) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }
  for (let y = 0, k = 0; y < H; y += 18, k++) for (let x = (k * 137) % 260; x < W; x += 260) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 18); g.stroke() }
  g.fillStyle = 'rgba(37,99,235,.16)'; g.fillRect(x0, y0, L, Wd)
  const key = 4.9 * px, keyL = 5.8 * px, r = 1.8 * px
  g.fillStyle = 'rgba(37,99,235,.75)'
  g.beginPath(); g.arc(W / 2, cy, r, 0, Math.PI * 2); g.fill()
  for (const d of [-1, 1]) { const bx = d < 0 ? x0 : x0 + L; g.fillRect(Math.min(bx, bx - d * keyL), cy - key / 2, keyL, key) }
  g.strokeStyle = '#333333'; g.lineWidth = 4
  g.strokeRect(x0, y0, L, Wd)
  g.beginPath(); g.moveTo(W / 2, y0); g.lineTo(W / 2, y0 + Wd); g.stroke()
  g.beginPath(); g.arc(W / 2, cy, r, 0, Math.PI * 2); g.stroke()
  for (const d of [-1, 1]) {
    const bx = d < 0 ? x0 : x0 + L, hx = bx - d * 1.575 * px, ft = bx - d * keyL
    g.strokeRect(Math.min(bx, ft), cy - key / 2, keyL, key)
    g.beginPath(); g.arc(ft, cy, r, d < 0 ? -Math.PI / 2 : Math.PI / 2, d < 0 ? Math.PI / 2 : Math.PI * 1.5); g.stroke()
    g.setLineDash([14, 12]); g.beginPath(); g.arc(ft, cy, r, d < 0 ? Math.PI / 2 : -Math.PI / 2, d < 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke(); g.setLineDash([])
    // three-point line: straight 0.9 m from the sidelines, then an arc of 6.75 m around the hoop
    const side = 6.6 * px, R = 6.75 * px, a = Math.asin(side / R), ex = hx - d * Math.cos(a) * R
    g.beginPath(); g.moveTo(bx, cy - side); g.lineTo(ex, cy - side)
    if (d < 0) g.arc(hx, cy, R, -a, a); else g.arc(hx, cy, R, Math.PI + a, Math.PI - a, true)
    g.lineTo(bx, cy + side); g.stroke()
    g.beginPath(); g.arc(hx, cy, 1.25 * px, d < 0 ? -Math.PI / 2 : Math.PI / 2, d < 0 ? Math.PI / 2 : Math.PI * 1.5); g.stroke()
  }
  return canvasTex(c, 8)
}

/** Hoop net: grey diamond mesh on transparent, so it shows on the light floor. */
function hoopNetTexture() {
  const { c, g } = canvas2d(256, 128)
  g.strokeStyle = 'rgba(100,100,100,.9)'; g.lineWidth = 4
  for (let x = -128; x <= 256; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 128, 128); g.stroke(); g.beginPath(); g.moveTo(x + 128, 0); g.lineTo(x, 128); g.stroke() }
  return canvasTex(c)
}

/** Backboard face: white with a dark border and the shooter's square above the rim. */
function backboardTexture() {
  const { c, g } = canvas2d(360, 210)
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 360, 210)
  g.strokeStyle = '#333333'; g.lineWidth = 10; g.strokeRect(5, 5, 350, 200)
  g.lineWidth = 8; g.strokeRect(180 - 59, 210 - 30 - 90, 118, 90)
  return canvasTex(c, 8)
}

function netTexture() {
  const { c, g } = canvas2d(512, 64)
  g.strokeStyle = 'rgba(20,20,20,.75)'; g.lineWidth = 1.5
  for (let x = 0; x <= 512; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke() }
  for (let y = 0; y <= 64; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke() }
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 7)
  return canvasTex(c)
}

type Locker = {
  g: THREE.Group; body: THREE.MeshStandardMaterial; inner: THREE.MeshStandardMaterial; jersey: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  col: THREE.Color; key: string; s: number; ts: number; v: number; tv: number; pk: number; pkv: number; lift: number; hv: number; hvv: number
}
type Room = { g: THREE.Group; lockers: Locker[]; fr: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; frO: number; frT: number; labC: HTMLCanvasElement; labT: THREE.CanvasTexture; lab: string; code: string }
type Player = { g: THREE.Group; legs: THREE.Group[]; side: number; x: number; z: number; hx: number; hz: number; ph: number; jump: number; sp: number; cheer: number }

export function createSportArena(canvas: HTMLCanvasElement, { sport, onPick, onTeam, reduceMotion = false }: ArenaOptions): ArenaHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.NoToneMapping
  const scene = new THREE.Scene()
  const fog = new THREE.Fog(0xfafafa, 34, 70)
  scene.fog = fog
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 200)
  const controls = new OrbitControls(cam, canvas)
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, enableZoom: false, maxPolarAngle: 1.2, minPolarAngle: 0.45, rotateSpeed: 0.6 })
  const DIR = new THREE.Vector3(0.62, 1.02, 1).normalize()
  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x)

  scene.add(new THREE.HemisphereLight(0xffffff, 0xdedede, 1.75))
  const sun = new THREE.DirectionalLight(0xffffff, 1.25)
  sun.position.set(9, 18, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 50 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.02
  scene.add(sun)

  // ground: white sheet, light grid, accent crosses
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(140, 140)), keep(new THREE.MeshBasicMaterial({ color: 0xfafafa })))
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  const shade = new THREE.Mesh(keep(new THREE.PlaneGeometry(140, 140)), keep(new THREE.ShadowMaterial({ opacity: 0.16 })))
  shade.rotation.x = -Math.PI / 2
  shade.position.y = 0.001
  shade.receiveShadow = true
  scene.add(shade)
  const gp: number[] = [], cp: number[] = [], N = 32, S = 1.6
  for (let i = -N; i <= N; i++) gp.push(i * S, 0.002, -N * S, i * S, 0.002, N * S, -N * S, 0.002, i * S, N * S, 0.002, i * S)
  for (let i = -N; i <= N; i += 3) for (let j = -N; j <= N; j += 3) { const x = i * S, z = j * S, k = 0.2; cp.push(x - k, 0.004, z, x + k, 0.004, z, x, 0.004, z - k, x, 0.004, z + k) }
  const lg = keep(new THREE.BufferGeometry()); lg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3))
  scene.add(new THREE.LineSegments(lg, keep(new THREE.LineBasicMaterial({ color: 0xdedede }))))
  const cg = keep(new THREE.BufferGeometry()); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3))
  scene.add(new THREE.LineSegments(cg, keep(new THREE.LineBasicMaterial({ color: ORA }))))

  const EDGE = keep(new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.55 }))
  const WHITE = keep(new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.85 }))
  const BLACK = keep(new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.9 }))
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, edge = true) => {
    const geo = keep(new THREE.BoxGeometry(w, h, d)), m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m)
    if (edge) m.add(new THREE.LineSegments(keep(new THREE.EdgesGeometry(geo)), EDGE))
    return m
  }

  // field
  const field = new THREE.Group(); scene.add(field)
  box(FW + 0.4, 0.12, FD + 0.4, WHITE, 0, 0.06, 0, field)
  const turf = new THREE.Mesh(keep(new THREE.PlaneGeometry(FW, FD)), keep(new THREE.MeshStandardMaterial({ map: keep(sport === 'volleyball' ? courtTexture() : sport === 'basketball' ? basketballTexture() : fieldTexture()), roughness: 1 })))
  turf.rotation.x = -Math.PI / 2; turf.position.y = 0.122; turf.receiveShadow = true; field.add(turf)
  if (sport === 'football') {
    for (const s of [-1, 1]) {
      const gx = s * (FW / 2 - 0.26), gh = 0.62, gw = 1.5, back = s * 0.5
      for (const z of [-gw / 2, gw / 2]) {
        box(0.05, gh, 0.05, WHITE, gx, 0.12 + gh / 2, z, field)
        box(0.05, 0.05, 0.5, WHITE, gx + back / 2, 0.14, z, field)
        box(0.05, Math.hypot(gh, 0.5), 0.05, WHITE, gx + back / 2, 0.12 + gh / 2, z, field).rotation.z = s * Math.atan2(0.5, gh)
      }
      box(0.05, 0.05, gw, WHITE, gx, 0.12 + gh, 0, field)
    }
  } else if (sport === 'basketball') {
    const PAD = keep(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.6 }))
    const STEEL = keep(new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.45, metalness: 0.3 }))
    const RIM = keep(new THREE.MeshStandardMaterial({ color: ORA, roughness: 0.35, metalness: 0.4 }))
    const BOARD = keep(new THREE.MeshStandardMaterial({ map: keep(backboardTexture()), roughness: 0.3 }))
    const NET = keep(new THREE.MeshBasicMaterial({ map: keep(hoopNetTexture()), transparent: true, side: THREE.DoubleSide, depthWrite: false }))
    const rimR = 0.225 * BH, bw = 1.8 * BH, bh = 1.05 * BH, boardY = RIM_Y - 0.15 * BH + bh / 2
    const baseline = (COURT_L / 2) * BM
    for (const s of [-1, 1]) {
      const hoop = new THREE.Group(); hoop.scale.x = s; field.add(hoop)
      const rimX = HOOP_X, boardX = rimX + rimR + 0.06
      // padded stanchion behind the baseline, arm over to the board
      const postX = baseline + 0.75, postH = boardY + 0.05
      box(0.7, 0.3, 0.9, PAD, postX + 0.1, 0.12 + 0.15, 0, hoop)
      box(0.16, postH - 0.12, 0.16, PAD, postX, 0.12 + (postH - 0.12) / 2, 0, hoop)
      box(postX - boardX - 0.02, 0.08, 0.08, STEEL, (postX + boardX) / 2, postH - 0.04, 0, hoop)
      box(0.08, 0.3, 0.08, STEEL, boardX + 0.06, postH - 0.2, 0, hoop, false)
      // backboard (front face textured), rim with a bracket, and the net
      const board = box(0.03, bh, bw, WHITE, boardX, boardY, 0, hoop)
      const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(bw, bh)), BOARD)
      face.rotation.y = -Math.PI / 2; face.position.x = -0.016; board.add(face)
      box(0.08, 0.025, 0.09, RIM, boardX - 0.04, RIM_Y, 0, hoop, false)
      const rim = new THREE.Mesh(keep(new THREE.TorusGeometry(rimR, 0.012, 8, 28)), RIM)
      rim.rotation.x = Math.PI / 2; rim.position.set(rimX, RIM_Y, 0); rim.castShadow = true; hoop.add(rim)
      const net = new THREE.Mesh(keep(new THREE.CylinderGeometry(rimR * 0.98, rimR * 0.6, 0.4 * BH, 16, 1, true)), NET)
      net.position.set(rimX, RIM_Y - 0.2 * BH, 0); hoop.add(net)
    }
  } else {
    const nz = 3.55, top = 1.25
    for (const z of [-nz, nz]) box(0.07, top, 0.07, WHITE, 0, 0.12 + top / 2, z, field)
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(nz * 2, 0.5)), keep(new THREE.MeshBasicMaterial({ map: keep(netTexture()), transparent: true, side: THREE.DoubleSide, depthWrite: false })))
    mesh.rotation.y = Math.PI / 2; mesh.position.set(0, 0.12 + top - 0.25, 0); field.add(mesh)
  }
  const ballGeo = keep(new THREE.IcosahedronGeometry(0.13, 1))
  const ball = new THREE.Mesh(ballGeo, sport === 'basketball' ? keep(new THREE.MeshStandardMaterial({ color: ORA, roughness: 0.75 })) : WHITE)
  ball.position.set(0, 0.26, 0); ball.castShadow = true
  ball.add(new THREE.LineSegments(keep(new THREE.EdgesGeometry(ballGeo)), EDGE)); field.add(ball)

  // players
  const SKIN = keep(new THREE.MeshStandardMaterial({ color: 0xe0b48f, roughness: 0.8 }))
  const SHIRT = [keep(new THREE.MeshStandardMaterial({ color: RED, roughness: 0.7 })), keep(new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.8 }))]
  const SHORTS = keep(new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.8 }))
  const HAT = keep(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 }))
  const LEGG = keep(new THREE.BoxGeometry(0.07, 0.26, 0.07)), BODYG = keep(new THREE.CapsuleGeometry(0.11, 0.2, 4, 10)), HEADG = keep(new THREE.SphereGeometry(0.085, 14, 10))
  const HATG = keep(new THREE.SphereGeometry(0.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), BRIMG = keep(new THREE.CylinderGeometry(0.125, 0.125, 0.016, 18)), RIDGEG = keep(new THREE.BoxGeometry(0.022, 0.03, 0.19))
  const people: Player[] = []
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, parent: THREE.Object3D, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = shadow; parent.add(m); return m
  }
  function person(side: number): Player {
    const g = new THREE.Group(), legs: THREE.Group[] = []
    for (const lx of [-0.055, 0.055]) { const pv = new THREE.Group(); pv.position.set(lx, 0.28, 0); mesh(LEGG, SHORTS, -0.13, pv); g.add(pv); legs.push(pv) }
    mesh(BODYG, SHIRT[side], 0.44, g); mesh(HEADG, SKIN, 0.68, g); mesh(HATG, HAT, 0.71, g)
    mesh(BRIMG, HAT, 0.715, g, false).position.z = 0.02; mesh(RIDGEG, HAT, 0.805, g, false)
    g.position.y = 0.12; g.scale.setScalar(1.5); field.add(g)
    return { g, legs, side, x: (side ? 1 : -1) * (FW / 2 + 1), z: 4.6, hx: 0, hz: 0, ph: Math.random() * 6, jump: 0, sp: 0, cheer: 0 }
  }
  const B = { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, dur: 1, h: 0.4, holder: null as Player | null, target: null as Player | null, hold: 0, wait: 0, goal: -1, last: 0 }
  function homes() {
    for (const side of [0, 1]) {
      const arr = people.filter((p) => p.side === side), n = arr.length, d = side ? 1 : -1
      arr.forEach((p, i) => {
        if (sport === 'volleyball') { const cols = Math.ceil(n / 2), c = Math.floor(i / 2); p.hx = d * (1.2 + (cols > 1 ? (c * 2.6) / (cols - 1) : 1.3)); p.hz = (i % 2 ? 1 : -1) * 1.3 * (n === 1 ? 0 : 1) }
        else if (sport === 'basketball') { p.hx = d * (0.9 + (i % 3) * 1.5); p.hz = [0, -1.9, 1.9, -0.9, 0.9, -2.6, 2.6][i % 7] }
        else { p.hx = d * (1.2 + (i % 3) * 1.6); p.hz = [0, -2.2, 2.2, -1.1, 1.1, -3, 3][i % 7] }
      })
    }
  }
  function setPlayers(counts: [number, number]) {
    for (const side of [0, 1]) {
      const want = Math.min(counts[side], 7), have = people.filter((p) => p.side === side)
      while (have.length < want) { const p = person(side); people.push(p); have.push(p) }
      while (have.length > want) { const p = have.pop()!; field.remove(p.g); people.splice(people.indexOf(p), 1); if (B.holder === p) B.holder = null; if (B.target === p) B.target = null }
    }
    homes()
    if (reduceMotion) people.forEach((p) => { p.x = p.hx; p.z = p.hz; p.g.position.set(p.x, 0.12, p.z) })
  }
  function passTo(target: Player) {
    B.from.copy(ball.position); B.holder = null; B.target = target
    B.to.set(target.x, sport === 'basketball' ? 0.75 : 0.26, target.z)
    const d = B.from.distanceTo(B.to)
    B.dur = sport === 'volleyball' ? 1.3 : Math.max(0.5, d / 7); B.h = sport === 'volleyball' ? 2.2 : Math.min(0.9, d * 0.08); B.t = 0
  }
  const rnd = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
  function simPeople(dt: number, t: number) {
    if (!people.length) { ball.position.set(0, 0.26, 0); return }
    if (B.t < 1) {
      B.t = Math.min(1, B.t + dt / B.dur)
      ball.position.lerpVectors(B.from, B.to, B.t); ball.position.y = B.from.y + (B.to.y - B.from.y) * B.t + Math.sin(B.t * Math.PI) * B.h
      if (B.target) { B.to.x += (B.target.x - B.to.x) * 0.1; B.to.z += (B.target.z - B.to.z) * 0.1 }
      if (B.t >= 1 && B.goal >= 0) { B.wait = 1.8; B.target = null; people.forEach((p) => { if (p.side === B.goal) p.cheer = 1.6 }); B.goal = -1 }
      else if (B.t >= 1) { B.holder = B.target; B.hold = sport === 'volleyball' ? 0.05 : 0.5 + Math.random() * 0.7; if (sport === 'volleyball' && B.holder) B.holder.jump = 1 }
    } else if (B.wait > 0) {
      B.wait -= dt
      if (sport === 'basketball') ball.position.y = Math.max(0.26, ball.position.y - dt * 2.4)
      if (B.wait <= 0) { ball.position.set(0, 0.26, 0); const other = people.filter((p) => p.side !== B.last); passTo(rnd(other.length ? other : people)) }
    } else if (B.holder) {
      const h = B.holder, dir = h.side ? -1 : 1, gx = dir * (FW / 2 - 0.26), hx = dir * HOOP_X
      B.hold -= dt
      if (sport === 'basketball' && B.hold <= 0 && Math.hypot(hx - h.x, h.z) < 3.4 && Math.random() < 0.45) {
        // jump shot: a high arc into the rim, then the ball drops through the net
        B.from.copy(ball.position); B.holder = null; B.target = null; B.last = h.side; h.jump = 1
        B.to.set(hx, RIM_Y, 0); B.dur = 0.95; B.h = 1.1; B.t = 0; B.goal = h.side
      } else if (sport === 'football' && B.hold <= 0 && Math.abs(gx - h.x) < 6.6 && Math.random() < (Math.abs(gx - h.x) < 4.5 ? 0.5 : 0.22)) {
        B.from.copy(ball.position); B.holder = null; B.target = null; B.last = h.side
        B.to.set(gx + dir * 0.3, 0.26, (Math.random() - 0.5) * 1.1); B.dur = 0.55; B.h = 0.35; B.t = 0; B.goal = h.side
      } else {
        if (sport === 'basketball') ball.position.set(h.x + dir * 0.22, 0.26 + Math.abs(Math.sin(t * 7 + h.ph)) * 0.5, h.z + 0.12)
        else ball.position.set(h.x + dir * 0.2, 0.26, h.z)
        ball.rotation.z -= dt * 6
        if (B.hold <= 0) {
          const pool = sport === 'volleyball' ? people.filter((p) => p.side !== h.side) : people.filter((p) => p !== h && Math.random() < (p.side === h.side ? 0.7 : 0.35))
          const pick = pool.length ? rnd(pool) : people.find((p) => p !== h)
          if (pick) passTo(pick); else B.hold = 1
        }
      }
    } else passTo(rnd(people))
    for (const p of people) {
      let tx = p.hx + Math.sin(t * 0.7 + p.ph) * 0.5, tz = p.hz + Math.cos(t * 0.6 + p.ph) * 0.5
      if (sport !== 'volleyball') {
        if (B.holder === p) { tx = p.x + (p.side ? -1 : 1) * 1.2; tz = p.z + Math.sin(t + p.ph) * 0.6 }
        else if (B.target === p && B.t < 1) { tx = B.to.x; tz = B.to.z }
        else { tx += (ball.position.x - tx) * 0.25; tz += (ball.position.z - tz) * 0.25 }
        const lx = sport === 'basketball' ? HOOP_X - 0.2 : FW / 2 - 0.5, lz = sport === 'basketball' ? (COURT_W / 2) * BM - 0.3 : FD / 2 - 0.5
        tx = Math.max(-lx, Math.min(lx, tx)); tz = Math.max(-lz, Math.min(lz, tz))
      } else {
        tx = p.hx + Math.sin(t * 0.9 + p.ph) * 0.25; tz = p.hz + Math.cos(t * 0.8 + p.ph) * 0.25
        if (B.target === p && B.t < 1) { tx = B.to.x; tz = B.to.z }
      }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), sp = Math.min(d * 2.2, sport === 'volleyball' ? 1.6 : 2.4)
      if (d > 0.01) {
        p.x += (dx / d) * sp * dt; p.z += (dz / d) * sp * dt
        p.g.rotation.y += (((Math.atan2(dx, dz) - p.g.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 8)
      }
      p.sp += (sp - p.sp) * Math.min(1, dt * 6); p.ph += dt * (4 + p.sp * 5)
      const sw = Math.sin(p.ph) * Math.min(0.8, p.sp * 0.45)
      p.legs[0].rotation.x = sw; p.legs[1].rotation.x = -sw
      if (p.cheer > 0) { p.cheer -= dt; if (p.jump <= 0) p.jump = 1 }
      p.jump = Math.max(0, p.jump - dt * 2.2)
      p.g.position.set(p.x, 0.12 + Math.sin(p.jump * Math.PI) * 0.45 + Math.abs(Math.sin(p.ph)) * 0.03 * p.sp, p.z)
    }
  }

  // locker rooms, built for the biggest team; smaller teams hide the extra lockers
  const rooms: Room[] = []
  const hits: THREE.Mesh[] = []
  let slots = 0
  let roomPos: [number, number][] = []
  let extent = 1
  function buildRooms(n: number, nSlots: number) {
    slots = Math.max(1, Math.min(MAX_SLOTS, nSlots))
    roomPos = roomPositions(n)
    // more rows of rooms: the shadow and the start framing cover them all
    const reach = Math.max(14, ROOM_Z + Math.ceil(n / 4 - 1) * ROOM_ROW_STEP + RD + 2)
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach })
    sun.shadow.camera.updateProjectionMatrix()
    // start framing grows with the depth of the rows (one row = the original framing)
    extent = (ROOM_Z + RD / 2 + Math.ceil(Math.max(1, n) / 4 - 1) * ROOM_ROW_STEP) / (ROOM_Z + RD / 2)
    const LW = (RW - 0.5) / slots
    for (let t = 0; t < n; t++) {
      const [x, z] = roomPos[t]
      const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g)
      box(RW + 0.2, 0.1, RD + 0.2, BLACK, 0, 0.05, 0, g, false)
      const fl = new THREE.Mesh(keep(new THREE.PlaneGeometry(RW, RD)), keep(new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.95 })))
      fl.rotation.x = -Math.PI / 2; fl.position.y = 0.102; fl.receiveShadow = true; g.add(fl)
      const y = 0.1 + WH / 2, dw = 0.62, seg = (RD - dw) / 2
      const front = z < 0 ? RD / 2 : -RD / 2, backZ = -front
      box(RW + WT, WH, WT, WHITE, 0, y, backZ, g)
      box(RW + WT, WH * 0.55, WT, WHITE, 0, 0.1 + WH * 0.275, front, g)
      box(WT, WH, seg, WHITE, -RW / 2, y, -RD / 2 + seg / 2, g); box(WT, WH, seg, WHITE, -RW / 2, y, RD / 2 - seg / 2, g)
      box(WT, 0.1, dw, WHITE, -RW / 2, 0.1 + WH - 0.05, 0, g)
      box(WT, WH, RD, WHITE, RW / 2, y, 0, g)
      box(RW * 0.52, 0.07, 0.3, WHITE, 0.1, 0.36, front * 0.36, g)
      const lockers: Locker[] = []
      const zl = backZ + (backZ < 0 ? 1 : -1) * (WT / 2 + LD / 2)
      for (let i = 0; i < slots; i++) {
        const lg = new THREE.Group(); lg.position.set(-RW / 2 + 0.3 + LW * (i + 0.5), 0.1, zl); if (backZ > 0) lg.rotation.y = Math.PI; g.add(lg)
        const body = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })), inner = keep(new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.8 }))
        box(0.03, LH, LD, body, -LW / 2 + 0.02, LH / 2, 0, lg); box(0.03, LH, LD, body, LW / 2 - 0.02, LH / 2, 0, lg)
        box(LW - 0.01, 0.12, LD, body, 0, LH - 0.06, 0, lg); box(LW - 0.05, 0.2, LD - 0.02, body, 0, 0.1, 0.01, lg)
        box(LW - 0.05, LH - 0.32, 0.02, inner, 0, 0.2 + (LH - 0.32) / 2, -LD / 2 + 0.015, lg, false)
        const jw = Math.min(0.36, LW * 0.8)
        const jersey = new THREE.Mesh(keep(new THREE.PlaneGeometry(jw, jw * 1.1)), keep(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })))
        jersey.position.set(0, 0.6, -LD / 2 + 0.06); jersey.scale.setScalar(0.001); lg.add(jersey)
        const hit = new THREE.Mesh(keep(new THREE.BoxGeometry(LW, LH + 0.3, LD + 0.3)), keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })))
        hit.position.y = LH / 2; hit.userData = { team: t, locker: i }; lg.add(hit); hits.push(hit)
        lockers.push({ g: lg, body, inner, jersey, col: new THREE.Color(0xffffff), key: '', s: 0, ts: 0, v: 1, tv: 1, pk: 0, pkv: 0, lift: 0, hv: 0, hvv: 0 })
      }
      const pick = new THREE.Mesh(keep(new THREE.BoxGeometry(RW + 0.3, 1.3, RD + 0.3)), keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })))
      pick.position.y = 0.65; pick.userData = { team: t, locker: -1 }; g.add(pick); hits.push(pick)
      const fr = new THREE.Mesh(keep(new THREE.RingGeometry(1, 1.04, 4, 1, Math.PI / 4)), keep(new THREE.MeshBasicMaterial({ color: ORA, transparent: true, opacity: 0, depthWrite: false })))
      fr.rotation.x = -Math.PI / 2; fr.position.y = 0.01; fr.scale.set((RW + 0.9) / Math.SQRT2, (RD + 0.9) / Math.SQRT2, 1); g.add(fr)
      const { c: labC } = canvas2d(1024, 160), labT = keep(canvasTex(labC))
      const label = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: labT, transparent: true, depthWrite: false })))
      label.scale.set(6.4, 1, 1); label.position.set(0, 2.05, backZ); label.renderOrder = 5; g.add(label)
      rooms.push({ g, lockers, fr, frO: 0, frT: 0, labC, labT, lab: '', code: '' })
    }
  }
  function drawLabel(R: Room, name: string, a: number, b: number, sel: boolean) {
    const g = R.labC.getContext('2d')!
    g.clearRect(0, 0, 1024, 160)
    const head = name.toUpperCase(), cnt = `${a}/${b}`
    g.textBaseline = 'middle'
    g.font = '700 64px Onest, system-ui, sans-serif'; const w1 = g.measureText(head).width
    g.font = '400 64px Onest, system-ui, sans-serif'; const w2 = g.measureText(cnt).width
    const x0 = (1024 - w1 - 34 - w2) / 2
    if (sel) { g.fillStyle = '#0EA5E9'; g.beginPath(); g.roundRect(x0 - 28, 22, w1 + w2 + 90, 116, 58); g.fill() }
    g.font = '700 64px Onest, system-ui, sans-serif'; g.fillStyle = sel ? '#fff' : '#111'; g.fillText(head, x0, 82)
    g.font = '400 64px Onest, system-ui, sans-serif'; g.fillStyle = sel ? 'rgba(255,255,255,.8)' : '#8a8a8a'; g.fillText(cnt, x0 + w1 + 34, 82)
    R.labT.needsUpdate = true
  }

  // camera: fit everything, closer on the room in focus
  let W = 0, H = 0, focus = -1, dist = 34, goalDist = 34
  const goalT = new THREE.Vector3(0, 0, -1.9)

  const fitDist = () => { const a = W / Math.max(1, H); return 26.5 * extent * Math.max(1, Math.pow(1.25 / a, 0.85)) }
  function setFocus(t: number) {
    focus = t
    rooms.forEach((R, k) => (R.frT = k === t ? 1 : 0))
    if (t < 0) { goalT.set(0, 0, -1.9); goalDist = fitDist() }
    else { const [x, z] = roomPos[t] ?? [0, 0]; goalT.set(x, 0.5, z + 0.6); goalDist = Math.min(fitDist() * 0.62, 17) }
  }
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h || (w === W && h === H)) return
    W = w; H = h
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix()
    setFocus(focus)
  }
  size(); dist = goalDist
  cam.position.copy(DIR).multiplyScalar(dist); controls.target.copy(goalT); controls.update()
  const ro = new ResizeObserver(size); ro.observe(canvas)

  // view buttons: turn by 45°, zoom in steps, back to the start framing
  const UP = new THREE.Vector3(0, 1, 0)
  let spin = 0, zoomK = 1
  const view = {
    rotate: (dir: 1 | -1) => { spin += dir * (Math.PI / 4) },
    zoom: (dir: 1 | -1) => { zoomK = Math.min(1.6, Math.max(0.45, zoomK * (dir > 0 ? 0.8 : 1.25))) },
    reset: () => { spin = 0; zoomK = 1; setFocus(-1); off.copy(DIR).multiplyScalar(dist); cam.position.copy(controls.target).add(off) },
  }

  // picking
  let state: ArenaState = { teams: [], selected: null }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  function hitAt(e: PointerEvent) {
    const r = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, cam)
    const vis = ray.intersectObjects(hits, false).filter((h) => { const u = h.object.userData; return u.locker < 0 || rooms[u.team].lockers[u.locker].tv > 0 })
    return vis.find((h) => h.object.userData.locker >= 0 && h.object.userData.team === vis[0]?.object.userData.team) ?? vis[0]
  }
  let down: { x: number; y: number } | null = null
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY } }
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return
    const h = hitAt(e)
    if (!h) { setFocus(-1); return }
    const { team, locker } = h.object.userData as { team: number; locker: number }
    const tm = state.teams[team]
    if (tm) onTeam?.(tm.code)
    // a far-away tap on a room zooms in first: lockers are small on a phone
    if (locker < 0 || (focus !== team && slots > 8)) { setFocus(team); return }
    setFocus(team)
    const pos = locker + 1
    if (!tm || pos > tm.size || tm.taken.includes(pos)) { rooms[team].lockers[locker].lift = 1; return }
    onPick(`${tm.code}-${pos}`)
  }
  // hover: the locker under the mouse glows primary (free ones only), like the lockers of a hall
  let hovered: Locker | null = null
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    const h = hitAt(e)
    canvas.style.cursor = h ? 'pointer' : 'grab'
    const u = h?.object.userData as { team: number; locker: number } | undefined
    const tm = u ? state.teams[u.team] : undefined
    const L = u && u.locker >= 0 && tm && !tm.taken.includes(u.locker + 1) ? rooms[u.team].lockers[u.locker] : null
    if (hovered && hovered !== L) hovered.hv = 0
    hovered = L
    if (L) L.hv = 1
  }
  const onLeave = () => { if (hovered) hovered.hv = 0; hovered = null }
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointermove', onMove)

  const shirts = new Map<string, THREE.CanvasTexture>()
  const shirt = (num: number, mine: boolean) => {
    const k = `${num}|${mine}`
    if (!shirts.has(k)) shirts.set(k, keep(shirtTexture(num, mine ? '#d95e00' : '#b52400')))
    return shirts.get(k)!
  }
  const C = { free: new THREE.Color(0xffffff), busy: new THREE.Color(RED), mine: new THREE.Color(ORA), pick: new THREE.Color(0x2563eb) }

  function update(s: ArenaState) {
    state = s
    const need = Math.max(1, ...s.teams.map((t) => t.size))
    if (rooms.length !== s.teams.length || Math.min(MAX_SLOTS, need) !== slots) {
      rooms.forEach((R) => scene.remove(R.g)); rooms.length = 0; hits.length = 0
      buildRooms(s.teams.length, need)
      setFocus(focus < rooms.length ? focus : -1)
    }
    const sel = s.selected ? s.selected : null
    const counts: [number, number] = [0, 0]
    s.teams.forEach((tm, t) => {
      const R = rooms[t]
      counts[t % 2] += tm.taken.length
      R.lockers.forEach((L, i) => {
        const pos = i + 1, busy = tm.taken.includes(pos), mine = tm.mine === pos
        const picked = sel === `${tm.code}-${pos}` && !busy
        L.tv = pos <= tm.size ? 1 : 0
        L.pk = picked ? 1 : 0
        L.col.copy(picked ? C.pick : mine ? C.mine : busy ? C.busy : C.free)
        L.ts = busy ? 1 : 0
        const key = busy ? `${pos}|${mine}` : ''
        if (key && L.key !== key) { L.key = key; L.jersey.material.map = shirt(pos, mine); L.jersey.material.needsUpdate = true }
        if (picked) L.lift = 1
      })
      const isSel = !!sel && sel.startsWith(`${tm.code}-`)
      const lab = `${tm.label}|${tm.taken.length}|${tm.size}|${isSel}`
      if (lab !== R.lab) { R.lab = lab; drawLabel(R, tm.label, tm.taken.length, tm.size, isSel) }
    })
    setPlayers(counts)
  }

  const tmp = new THREE.Color(), off = new THREE.Vector3()
  function frame(dt: number, t: number) {
    size()
    const k = 1 - Math.pow(0.002, dt)
    controls.target.lerp(goalT, k * 0.9)
    off.copy(cam.position).sub(controls.target); dist += (goalDist * zoomK - dist) * k * 0.9; off.setLength(dist)
    if (Math.abs(spin) > 1e-4) { const d = spin * k; spin -= d; off.applyAxisAngle(UP, d) }
    cam.position.copy(controls.target).add(off)
    controls.update()
    fog.near = dist * 1.05; fog.far = dist * 2.1
    for (const R of rooms) {
      R.frO += (R.frT - R.frO) * k; R.fr.material.opacity = R.frO * (0.75 + 0.25 * Math.sin(t * 4))
      for (const L of R.lockers) {
        L.body.color.lerp(L.col, k); tmp.copy(L.body.color).multiplyScalar(0.86); L.inner.color.copy(tmp)
        L.s += (L.ts - L.s) * k; L.jersey.scale.setScalar(Math.max(0.001, L.s))
        L.pkv += (L.pk - L.pkv) * k; L.hvv += (L.hv - L.hvv) * k
        L.body.emissive.setRGB(L.pkv * (0.32 + 0.12 * Math.sin(t * 5)) + L.hvv * 0.3, L.pkv * 0.12 + L.hvv * 0.2, 0)
        L.lift = Math.max(0, L.lift - dt * 1.6); L.g.position.y = 0.1 + Math.sin(L.lift * Math.PI) * 0.22 + L.pkv * 0.12
        L.v += (L.tv - L.v) * Math.min(1, k * 1.3); L.g.visible = L.v > 0.01; L.g.scale.set(0.6 + 0.4 * L.v, Math.max(0.001, L.v), 1)
      }
    }
    if (!reduceMotion) simPeople(dt, t)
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
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerleave', onLeave)
      controls.dispose(); disposables.forEach((d) => d.dispose()); renderer.dispose()
    },
  }
}
