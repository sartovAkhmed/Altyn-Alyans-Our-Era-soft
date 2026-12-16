// three.js scene of a building as an architectural cutaway model: rooms without ceilings, white walls with windows
// and doors, real beds (metal frame, mattress, pillow, blanket colored by bed state), nightstands and lockers.
// Brandbook: white field, modular grid with «+» marks, graphite slabs, warm gold accent for the selected room.
import { Suspense, createContext, forwardRef, memo, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { Billboard, CameraControls, CameraControlsImpl, ContactShadows, Line, Text } from '@react-three/drei'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { colors } from '@/brand/tokens'
import onestUrl from '@/brand/fonts/Onest-VariableFont_wght.ttf?url'
import type { MapBed } from '@/features/housing-shared'
import {
  BED_STATUS,
  MARKED_LOOKS,
  bedsInLook,
  lookInRoom,
  CORRIDOR,
  ROOM_D,
  ROOM_H,
  ROOM_W,
  SLAB,
  WALL,
  floorY,
  roomFurniture,
  shortCode,
  type BedLook,
  type BedSlot,
  type Building3D,
  type Floor3D,
  type Placed,
  type Room3D,
  type ViewMode,
} from './model'

const TagScale = createContext(1)
/** Floating markers over free and out-of-service beds (commandant views). */
const MarkCtx = createContext(false)
/** Bed picker: only these beds may be chosen; the rest are greyed out. Null = no picker. */
const PickCtx = createContext<ReadonlySet<number> | null>(null)
/** Overview of the whole building: the selected bed gets a pin seen from far away. */
const OverviewCtx = createContext(false)

/** Which way the camera looks at the building: walls on that side are lowered so rooms stay open to view. */
type Facing = { dx: 1 | -1; dz: 1 | -1; down: boolean }
const FacingCtx = createContext<Facing>({ dx: 1, dz: 1, down: true })

export type SceneHandle = {
  reset: () => void
  zoom: (dir: 1 | -1) => void
  /** Turn the building around by 45°. */
  rotate: (dir: 1 | -1) => void
  /** Plan view from above (true) or back to the usual angle (false). */
  top: (on: boolean) => void
}

type Props = {
  model: Building3D
  mode: ViewMode
  exploded: boolean
  focusFloor: number | null
  selectedRoom: number | null
  /** The camera flies close to this bed. */
  selectedBed?: number | null
  /** Worker view: the user's own bed gets a beacon. */
  myBedId?: number | null
  /** Floor caption; `free` is the number of free beds on it. */
  floorLabel: (n: number, female: boolean, free: number) => string
  /** Short tag shown above beds of the selected room, the selected bed and the user's bed. */
  bedTag?: (bed: MapBed) => string
  /** Bed tag size multiplier: the worker's phone view needs larger tags than the commandant's desktop. */
  tagScale?: number
  onSelectRoom: (room: Room3D | null) => void
  onSelectBed?: (bedId: number, room: Room3D) => void
  onHoverRoom: (room: Room3D | null) => void
  /** Beds in this state keep their color, the rest turn grey (legend filter). */
  highlight?: BedLook | null
  /** Click on a floor caption or on a faded floor isolates that floor. */
  onFocusFloor?: (floorId: number) => void
  /** Markers above free / repair / broken beds, seen from far away. */
  markers?: boolean
  /** Bed picker: beds that may be chosen stand out in «Норма» with a marker, every other bed turns grey. */
  allowedBeds?: ReadonlySet<number> | null
  /** Whole building in view: the selected bed and its room are marked, but the camera does not fly into the room. */
  overview?: boolean
}

// ---------- shared GPU resources (one geometry / material per kind for the whole scene) ----------

const BOX = new THREE.BoxGeometry(1, 1, 1)
const HEAD = new THREE.SphereGeometry(1, 16, 12)
const roundedCache = new Map<string, THREE.BufferGeometry>()
function rounded(w: number, h: number, d: number, r: number) {
  const key = [w, h, d, r].map((v) => v.toFixed(3)).join(':')
  let g = roundedCache.get(key)
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, 3, r)
    roundedCache.set(key, g)
  }
  return g
}
const pillCache = new Map<string, THREE.BufferGeometry>()
/** Flat stadium shape (rounded ends), centred at the origin. */
function pill(w: number, h: number) {
  const key = `${w.toFixed(3)}:${h.toFixed(3)}`
  let g = pillCache.get(key)
  if (!g) {
    const r = h / 2
    const sh = new THREE.Shape()
    sh.moveTo(-w / 2 + r, -r)
    sh.lineTo(w / 2 - r, -r)
    sh.absarc(w / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false)
    sh.lineTo(-w / 2 + r, r)
    sh.absarc(-w / 2 + r, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false)
    g = new THREE.ShapeGeometry(sh, 16)
    pillCache.set(key, g)
  }
  return g
}
const matCache = new Map<string, THREE.Material>()
function mat(color: string, o: { rough?: number; metal?: number; opacity?: number; emissive?: string; ei?: number } = {}) {
  const key = JSON.stringify([color, o])
  let m = matCache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: o.rough ?? 0.85,
      metalness: o.metal ?? 0,
      transparent: o.opacity != null && o.opacity < 1,
      opacity: o.opacity ?? 1,
      emissive: o.emissive ?? '#000000',
      emissiveIntensity: o.ei ?? 0,
    })
    matCache.set(key, m)
  }
  return m
}

const M = {
  wall: () => mat(colors.white, { rough: 0.92 }),
  wallHover: () => mat(colors.primarySoft, { rough: 0.9 }),
  wallGold: () => mat(colors.primary, { rough: 0.35, metal: 0.15, opacity: 0.72, emissive: colors.accent, ei: 0.35 }),
  floor: () => mat(colors.gray300, { rough: 0.95 }),
  floorRepair: () => mat(colors.alarm, { rough: 0.9 }),
  corridor: () => mat(colors.gray200, { rough: 0.95 }),
  slab: () => mat(colors.lightGray, { rough: 0.85 }),
  winFrame: () => mat(colors.lightGray, { rough: 0.6 }),
  metal: () => mat(colors.darkGray, { rough: 0.45, metal: 0.55 }),
  linen: () => mat(colors.white, { rough: 0.95 }),
  bareMattress: () => mat(colors.gray200, { rough: 0.95 }),
  frame: () => mat(colors.black, { rough: 0.5, metal: 0.3 }),
  glass: () => mat(colors.gray100, { rough: 0.1, metal: 0.1 }),
  door: () => mat(colors.gray100, { rough: 0.8 }),
  locker: () => mat(colors.gray400, { rough: 0.55, metal: 0.25 }),
  lockerLine: () => mat(colors.gray, { rough: 0.6 }),
  nightstand: () => mat(colors.gray, { rough: 0.7 }),
  rug: () => mat(colors.gray400, { rough: 1 }),
  skin: () => mat(tint(colors.accent, 0.3), { rough: 0.8 }),
  hair: () => mat(colors.darkGray, { rough: 0.9 }),
  shirt: () => mat(colors.white, { rough: 0.9 }),
}

/** Room floor tinted by the room state: the whole building reads at a glance before any zoom. */
const tint = (c: string, k: number) => '#' + new THREE.Color(colors.white).lerp(new THREE.Color(c), k).getHexString()
const ROOM_FLOOR: Record<Room3D['state'], () => THREE.Material> = {
  free: () => mat(tint(colors.norm, 0.42), { rough: 0.95 }),
  partial: () => mat(tint(colors.primary, 0.5), { rough: 0.95 }),
  full: () => mat(colors.gray300, { rough: 0.95 }),
  guest: () => mat(tint(colors.accent, 0.45), { rough: 0.95 }),
  repair: () => mat(colors.alarm, { rough: 0.9 }),
}

/** Text label that never blocks the scene: the building shows at once, labels appear when the font is loaded. */
function Label(props: ComponentProps<typeof Text>) {
  return (
    <Suspense fallback={null}>
      <Text {...props} />
    </Suspense>
  )
}

/** A box from the shared unit geometry. */
function Block({ p, s, m, shadow = false }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material; shadow?: boolean }) {
  return <mesh geometry={BOX} material={m} position={p} scale={s} castShadow={shadow} receiveShadow />
}

// ---------- scene ----------

export const DormScene = forwardRef<SceneHandle, Props>(function DormScene(props, ref) {
  const controls = useRef<CameraControls>(null)
  const { model, exploded, focusFloor } = props
  const floorIndex = focusFloor == null ? -1 : model.floors.findIndex((f) => f.id === focusFloor)
  // The room the camera is zoomed into: the selected bed's room, else the selected room.
  const focus = useMemo(
    () => (props.overview ? null : findRoom(model, props.selectedBed ?? null, props.selectedRoom)),
    [model, props.selectedBed, props.selectedRoom, props.overview],
  )
  const ghostIndex = focus ? focus.floorIndex : floorIndex

  // Camera framing: the whole building at an architectural angle, or almost top-down at one floor.
  const frame = useMemo(() => {
    const hw = model.width / 2 + 0.3
    const hd = model.depth / 2 + 0.4
    if (floorIndex >= 0) {
      const y = floorY(floorIndex, exploded)
      return { box: new THREE.Box3(new THREE.Vector3(-hw, y, -hd), new THREE.Vector3(hw, y + ROOM_H, hd)), azimuth: 0.5, polar: 0.82, zoom: 0.8 }
    }
    const top = floorY(Math.max(0, model.floors.length - 1), exploded) + ROOM_H
    return { box: new THREE.Box3(new THREE.Vector3(-hw, 0, -hd), new THREE.Vector3(hw, top, hd)), azimuth: 0.62, polar: 0.95, zoom: 0.82 }
  }, [model.width, model.depth, model.floors.length, exploded, floorIndex])

  const apply = (smooth: boolean) => {
    const c = controls.current
    if (!c) return
    // fitToBox snaps to an axis; fitting a sphere keeps our angle.
    const sphere = frame.box.getBoundingSphere(new THREE.Sphere())
    sphere.radius *= frame.zoom
    void c.fitToSphere(sphere, smooth)
    void c.rotateTo(frame.azimuth, frame.polar, smooth)
  }

  useImperativeHandle(ref, () => ({
    reset: () => apply(true),
    zoom: (dir) => void controls.current?.dolly(dir * Math.max(1, model.width * 0.12), true),
    rotate: (dir) => void controls.current?.rotate(dir * (Math.PI / 4), 0, true),
    top: (on) => void controls.current?.rotatePolarTo(on ? 0.08 : frame.polar, true),
  }))

  const hw = model.width / 2 + 0.06
  const hd = model.depth / 2 + 0.06
  const topY = floorY(model.floors.length - 1, true)
  const [box, visible] = useVisible()
  const [facing, setFacing] = useState<Facing>({ dx: 1, dz: 1, down: true })
  // Pins only when there are few beds to find; a hundred pins would hide the building.
  const pins = useMemo(() => (props.highlight ? bedsInLook(model, props.highlight, false).length <= 24 : false), [model, props.highlight])

  return (
    <div ref={box} style={{ width: '100%', height: '100%' }}>
    <Canvas frameloop={visible ? 'always' : 'never'} shadows dpr={[1, 1.5]} camera={{ position: [8, 6, 9], fov: 30, near: 0.25, far: 200 }} onPointerMissed={() => props.onSelectRoom(null)}>
      <TagScale.Provider value={props.tagScale ?? 1}>
      <MarkCtx.Provider value={!!props.markers}>
      <PickCtx.Provider value={props.allowedBeds ?? null}>
      <OverviewCtx.Provider value={!!props.overview}>
      <FacingCtx.Provider value={facing}>
      <color attach="background" args={[colors.white]} />
      <hemisphereLight args={[colors.white, colors.gray200, 1.25]} />
      <directionalLight
        position={[-model.width * 0.25, 9, model.width * 0.35]}
        intensity={1.35}
        castShadow
        shadow-mapSize={[1536, 1536]}
        shadow-camera-left={-model.width * 0.8}
        shadow-camera-right={model.width * 0.8}
        shadow-camera-top={model.width * 0.8}
        shadow-camera-bottom={-model.width * 0.8}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
      <directionalLight position={[6, 3, -6]} intensity={0.3} color={colors.primarySoft} />

      <ContactShadows position={[0, -0.004, 0]} frames={1} opacity={0.3} scale={model.width * 1.6} blur={2.6} far={5} />

      {/* Double click on the ground, a slab or the corridor: fly closer to that point (a room opens on a single click). */}
      <group
        onDoubleClick={(e) => {
          e.stopPropagation()
          const c = controls.current
          if (!c) return
          void c.setTarget(e.point.x, e.point.y, e.point.z, true)
          void c.dolly(c.distance * 0.45, true)
        }}
      >
      <BrandGrid size={Math.ceil(model.width * 1.5 + 6)} />
      {model.floors.map((f, i) => (
        <FloorGroup key={f.id} pins={pins} floor={f} targetY={floorY(i, exploded)} ghost={ghostIndex >= 0 && ghostIndex !== i} focusRoom={focus?.room.room.id ?? null} {...props} />
      ))}
      </group>

      {/* Exploded view: thin dashed guides between slab corners, like the brand maquette. */}
      {exploded &&
        floorIndex < 0 &&
        model.floors.length > 1 &&
        [
          [-hw, -hd],
          [hw, -hd],
          [hw, hd],
          [-hw, hd],
        ].map(([x, z]) => (
          <Line key={`${x}:${z}`} points={[[x, -SLAB, z], [x, topY - SLAB, z]]} color={colors.lightGray} lineWidth={1} dashed dashSize={0.06} gapSize={0.06} />
        ))}

      <CameraControls ref={controls} makeDefault minDistance={0.5} maxDistance={Math.max(40, model.width * 4)} maxPolarAngle={Math.PI * 0.47} smoothTime={0.35} />
      <ShiftPan controls={controls} />
      <Framer apply={apply} frame={frame} />
      <RoomFlyer controls={controls} focus={focus} exploded={exploded} onLeave={() => apply(true)} />
      <LookFlyer controls={controls} model={model} look={props.highlight ?? null} exploded={exploded} busy={focus != null} onLeave={() => apply(true)} />
      <FacingWatcher controls={controls} facing={facing} onChange={setFacing} />
      </FacingCtx.Provider>
      </OverviewCtx.Provider>
      </PickCtx.Provider>
      </MarkCtx.Provider>
      </TagScale.Provider>
    </Canvas>
    </div>
  )
})

/** Tracks the camera side; React state changes only when the camera crosses to another side of the building. */
function FacingWatcher({ controls, facing, onChange }: { controls: RefObject<CameraControls | null>; facing: Facing; onChange: (f: Facing) => void }) {
  const t = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera }) => {
    const c = controls.current
    if (!c) return
    c.getTarget(t)
    const dx = camera.position.x >= t.x ? 1 : -1
    const dz = camera.position.z >= t.z ? 1 : -1
    // Almost straight from above nothing is in the way: keep the walls up.
    const down = c.polarAngle > 0.3
    if (dx !== facing.dx || dz !== facing.dz || down !== facing.down) onChange({ dx, dz, down })
  })
  return null
}

/** Shift + left drag moves the scene instead of turning it (same as the right button). */
function ShiftPan({ controls }: { controls: RefObject<CameraControls | null> }) {
  useEffect(() => {
    const set = (e: KeyboardEvent) => {
      const c = controls.current
      if (!c) return
      c.mouseButtons.left = e.shiftKey ? CameraControlsImpl.ACTION.TRUCK : CameraControlsImpl.ACTION.ROTATE
    }
    window.addEventListener('keydown', set)
    window.addEventListener('keyup', set)
    return () => {
      window.removeEventListener('keydown', set)
      window.removeEventListener('keyup', set)
    }
  }, [controls])
  return null
}

/** Draw only while the stage is on screen and the tab is open: hidden maquettes cost nothing. */
function useVisible() {
  const ref = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(true)
  const [tab, setTab] = useState(() => !document.hidden)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting))
    io.observe(el)
    const vis = () => setTab(!document.hidden)
    document.addEventListener('visibilitychange', vis)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', vis)
    }
  }, [])
  return [ref, inView && tab] as const
}

/** Runs inside the Canvas after CameraControls is mounted: first framing is instant, later ones animate. */
function Framer({ apply, frame }: { apply: (smooth: boolean) => void; frame: unknown }) {
  const first = useRef(true)
  useEffect(() => {
    apply(!first.current)
    first.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame])
  return null
}

type Focus = { room: Room3D; floorIndex: number }

function findRoom(model: Building3D, bedId: number | null, roomId: number | null): Focus | null {
  for (let i = 0; i < model.floors.length; i++) {
    for (const r of model.floors[i].rooms) {
      if (bedId != null ? r.room.beds.some((b) => b.id === bedId) : r.room.id === roomId) return { room: r, floorIndex: i }
    }
  }
  return null
}

/** Camera azimuth offset for the room close-up; the near side wall is cut away on that side. */
const ROOM_AZ = 0.72
/** Which side wall (x sign) faces the camera in the close-up of a room on this side of the corridor. */
const nearSideX = (side: Room3D['side']) => (side === 'bottom' ? -1 : 1)

/** Flies the camera into a room: isometric close-up from the corridor side, like a dollhouse cutaway. */
function RoomFlyer({ controls, focus, exploded, onLeave }: { controls: RefObject<CameraControls | null>; focus: Focus | null; exploded: boolean; onLeave: () => void }) {
  const id = focus?.room.room.id ?? null
  const was = useRef<number | null>(null)
  useEffect(() => {
    const c = controls.current
    if (!c) return
    if (!focus) {
      if (was.current != null) onLeave()
      was.current = null
      return
    }
    was.current = id
    const y = floorY(focus.floorIndex, exploded) + ROOM_H * 0.35
    const sphere = new THREE.Sphere(new THREE.Vector3(focus.room.x, y, focus.room.z), Math.hypot(ROOM_W, ROOM_D) * 0.5)
    const az = (focus.room.side === 'bottom' ? Math.PI : 0) + ROOM_AZ
    void c.rotateTo(az, 0.92, true)
    void c.fitToSphere(sphere, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, exploded])
  return null
}

/** Legend filter: the camera frames all beds of the chosen state (one bed — close-up), and comes back when it is cleared. */
function LookFlyer({ controls, model, look, exploded, busy, onLeave }: { controls: RefObject<CameraControls | null>; model: Building3D; look: BedLook | null; exploded: boolean; busy: boolean; onLeave: () => void }) {
  const was = useRef<BedLook | null>(null)
  useEffect(() => {
    const c = controls.current
    if (!c) return
    if (!look) {
      if (was.current && !busy) onLeave()
      was.current = null
      return
    }
    was.current = look
    if (busy) return
    const beds = bedsInLook(model, look, exploded)
    if (!beds.length) return
    const box = new THREE.Box3()
    for (const b of beds) box.expandByPoint(new THREE.Vector3(...b.position))
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    sphere.radius = Math.max(sphere.radius * 1.2, 1.5)
    void c.fitToSphere(sphere, true)
    void c.rotatePolarTo(Math.min(c.polarAngle, 0.95), true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look, exploded, model])
  return null
}

/** Brand modular grid: thin light lines, accent «+» marks every 2 cells. */
function BrandGrid({ size }: { size: number }) {
  const half = Math.ceil(size / 2)
  const lines = useMemo(() => {
    const pts: number[] = []
    for (let i = -half; i <= half; i++) pts.push(i, 0, -half, i, 0, half, -half, 0, i, half, 0, i)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [half])
  const crosses = useMemo(() => {
    const pts: number[] = []
    const s = 0.1
    for (let x = -half; x <= half; x += 2) for (let z = -half; z <= half; z += 2) pts.push(x - s, 0, z, x + s, 0, z, x, 0, z - s, x, 0, z + s)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [half])
  return (
    <group position={[0, -0.02, 0]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow position={[0, -0.004, 0]}>
        <planeGeometry args={[half * 2, half * 2]} />
        <shadowMaterial opacity={0.1} />
      </mesh>
      <lineSegments geometry={lines}>
        <lineBasicMaterial color={colors.gray200} />
      </lineSegments>
      <lineSegments geometry={crosses} position={[0, 0.002, 0]}>
        <lineBasicMaterial color={colors.accent} />
      </lineSegments>
    </group>
  )
}

type FloorProps = Props & { pins: boolean; floor: Floor3D; targetY: number; ghost: boolean; focusRoom: number | null }

function FloorGroup({ floor, targetY, ghost, focusRoom, pins, ...p }: FloorProps) {
  const group = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    const g = group.current
    if (g) g.position.y = THREE.MathUtils.damp(g.position.y, targetY, 6, dt)
  })
  const w = floor.width + 0.12
  const d = floor.depth + 0.12
  const hw = w / 2
  const hd = d / 2

  const pickFloor = p.onFocusFloor
    ? {
        onClick: (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation()
          if (e.delta > 4) return
          p.onFocusFloor!(floor.id)
        },
        onPointerOver: (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation()
          document.body.style.cursor = 'pointer'
        },
        onPointerOut: () => {
          document.body.style.cursor = ''
        },
      }
    : {}
  const caption = p.floorLabel(floor.number, floor.isFemale, floor.freeBeds)
  const pick = p.onFocusFloor ? () => p.onFocusFloor!(floor.id) : undefined

  if (ghost) {
    return (
      <group ref={group} position={[0, targetY, 0]} {...pickFloor}>
        <Line points={[[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd], [-hw, 0, -hd]]} color={colors.lightGray} lineWidth={1} dashed dashSize={0.12} gapSize={0.08} />
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.006, 0]}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial color={colors.gray100} transparent opacity={0.35} depthWrite={false} />
        </mesh>
        <FloorTag text={caption} hw={hw} hd={hd} tone="ghost" onPick={pick} />
      </group>
    )
  }

  // Close-up of one room: it stands alone on its own slab, the rest of the floor is a dashed outline.
  const solo = focusRoom != null ? floor.rooms.find((r) => r.room.id === focusRoom) : undefined
  if (solo) {
    const others = floor.rooms.filter((r) => r !== solo)
    return (
      <group ref={group} position={[0, targetY, 0]}>
        <mesh geometry={rounded(ROOM_W + 0.08, SLAB, ROOM_D + 0.08, 0.02)} material={M.slab()} position={[solo.x, -SLAB / 2, solo.z]} castShadow receiveShadow />
        {others.map((r) => (
          <Line
            key={r.room.id}
            points={[[r.x - ROOM_W / 2, 0.001, r.z - ROOM_D / 2], [r.x + ROOM_W / 2, 0.001, r.z - ROOM_D / 2], [r.x + ROOM_W / 2, 0.001, r.z + ROOM_D / 2], [r.x - ROOM_W / 2, 0.001, r.z + ROOM_D / 2], [r.x - ROOM_W / 2, 0.001, r.z - ROOM_D / 2]]}
            color={colors.lightGray}
            lineWidth={1}
            dashed
            dashSize={0.05}
            gapSize={0.04}
          />
        ))}
        <RoomModel
          r={solo}
          mode={p.mode}
          selected
          cutaway
          selectedBed={p.selectedBed ?? null}
          myBedId={p.myBedId ?? null}
          bedTag={p.bedTag}
          highlight={p.highlight ?? null}
          pins={pins}
          onSelectRoom={p.onSelectRoom}
          onSelectBed={p.onSelectBed}
          onHoverRoom={p.onHoverRoom}
        />
      </group>
    )
  }

  return (
    <group ref={group} position={[0, targetY, 0]}>
      {/* Graphite slab and the corridor */}
      <mesh geometry={rounded(w, SLAB, d, 0.02)} material={M.slab()} position={[0, -SLAB / 2, 0]} castShadow receiveShadow />
      <Block p={[0, 0.003, 0]} s={[floor.width, 0.006, CORRIDOR]} m={M.corridor()} />
      {floor.isFemale && (
        <Line
          points={[[-hw + 0.03, 0.002, -hd + 0.03], [hw - 0.03, 0.002, -hd + 0.03], [hw - 0.03, 0.002, hd - 0.03], [-hw + 0.03, 0.002, hd - 0.03], [-hw + 0.03, 0.002, -hd + 0.03]]}
          color={colors.accent}
          lineWidth={1.5}
        />
      )}
      <FloorTag text={caption} hw={hw} hd={hd} tone={floor.isFemale ? 'female' : 'plain'} onPick={pick} />
      {floor.rooms.map((r) => (
        <RoomModel
          key={r.room.id}
          r={r}
          mode={p.mode}
          selected={p.selectedRoom === r.room.id || focusRoom === r.room.id}
          cutaway={focusRoom === r.room.id}
          selectedBed={p.selectedBed ?? null}
          myBedId={p.myBedId ?? null}
          bedTag={p.bedTag}
          highlight={p.highlight ?? null}
          pins={pins}
          onSelectRoom={p.onSelectRoom}
          onSelectBed={p.onSelectBed}
          onHoverRoom={p.onHoverRoom}
        />
      ))}
    </group>
  )
}

/**
 * Floor caption: a camera-facing pill standing on the floor's corner that is on the left of the screen and nearest to
 * the camera: it stays inside the view and points at its floor. It keeps the same size on screen at any zoom.
 */
function FloorTag({ text, hw, hd, tone, onPick }: { text: string; hw: number; hd: number; tone: 'plain' | 'female' | 'ghost'; onPick?: () => void }) {
  const facing = useContext(FacingCtx)
  const anchor = useRef<THREE.Group>(null)
  const g = useRef<THREE.Group>(null)
  const [hover, setHover] = useState(false)
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), w: new THREE.Vector3() }), [])
  useFrame(({ camera }) => {
    const o = anchor.current
    const s = g.current
    if (!o || !s || !o.parent) return
    const y = ROOM_H + 0.02
    const z = facing.dz * hd
    v.a.set(-hw, y, z)
    v.b.set(hw, y, z)
    o.parent.localToWorld(v.a).project(camera)
    o.parent.localToWorld(v.b).project(camera)
    o.position.set(v.a.x <= v.b.x ? -hw : hw, y, z)
    o.getWorldPosition(v.w)
    s.scale.setScalar(camera.position.distanceTo(v.w) * 0.028)
  })
  const size = 0.5
  const w = text.length * size * 0.56 + size * 1.8
  const h = size * 1.9
  const bg = hover && onPick ? colors.primary : tone === 'female' ? colors.accent : tone === 'ghost' ? colors.gray200 : colors.black
  const fg = hover && onPick ? colors.white : tone === 'ghost' ? colors.darkGray : colors.white
  return (
    <group ref={anchor}>
      <Billboard>
        <group ref={g}>
          <group position={[w / 2 - 0.2, h * 0.9, 0]}>
            <mesh
              geometry={pill(w, h)}
              renderOrder={8}
              onClick={(e) => {
                e.stopPropagation()
                if (e.delta <= 4) onPick?.()
              }}
              onPointerOver={(e) => {
                e.stopPropagation()
                if (!onPick) return
                setHover(true)
                document.body.style.cursor = 'pointer'
              }}
              onPointerOut={() => {
                setHover(false)
                document.body.style.cursor = ''
              }}
            >
              <meshBasicMaterial color={bg} depthTest={false} transparent />
            </mesh>
            <Label font={onestUrl} fontSize={size} color={fg} anchorX="center" anchorY="middle" position={[0, 0, 0.01]} renderOrder={9} material-depthTest={false}>
              {text}
            </Label>
          </group>
        </group>
      </Billboard>
    </group>
  )
}

// ---------- room ----------

type RoomProps = {
  r: Room3D
  mode: ViewMode
  selected: boolean
  /** Close-up: the corridor wall and the near side wall are cut down so the camera sees inside. */
  cutaway: boolean
  selectedBed: number | null
  myBedId: number | null
  bedTag?: Props['bedTag']
  highlight: BedLook | null
  pins: boolean
  onSelectRoom: Props['onSelectRoom']
  onSelectBed?: Props['onSelectBed']
  onHoverRoom: Props['onHoverRoom']
}

const RoomModel = memo(function RoomModel({ r, mode, selected, cutaway, selectedBed, myBedId, bedTag, highlight, pins, onSelectRoom, onSelectBed, onHoverRoom }: RoomProps) {
  const [hover, setHover] = useState(false)
  const f = useMemo(() => roomFurniture(r.room, r.side), [r.room, r.side])
  const o = f.outer
  const repair = r.state === 'repair'
  const picking = useContext(PickCtx) != null
  // Whole-building view of a room alone (no bed chosen): the pin stands over the room itself.
  const roomPin = useContext(OverviewCtx) && selected && !r.room.beds.some((b) => b.id === selectedBed)

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 4) return // was a drag
    if (!selected) onSelectRoom(r)
  }
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    setHover(true)
    onHoverRoom(r)
    document.body.style.cursor = 'pointer'
  }
  const out = () => {
    setHover(false)
    onHoverRoom(null)
    document.body.style.cursor = ''
  }

  const facing = useContext(FacingCtx)
  const wallM = hover && !selected ? M.wallHover() : M.wall()
  const H = ROOM_H
  const W = ROOM_W
  const D = ROOM_D
  const outerZ = o * (D / 2 - WALL / 2)
  const corrZ = -o * (D / 2 - WALL / 2)
  const doorX = -W / 2 + 0.24
  const winW = 0.3
  const winH = 0.13
  const sill = 0.13
  const side = W / 2 - winW / 2
  const cutH = 0.03 // height of a cut-away wall stub
  const nearX = nearSideX(r.side)
  // Walls towards the camera drop to a low edge (like a dollhouse), the ones beyond stay as a backdrop.
  const lowOuter = !cutaway && facing.down && facing.dz === o
  const lowCorr = cutaway || (facing.down && facing.dz === -o)
  const sideH = (sx: number) => (cutaway ? (sx === nearX ? cutH : H) : !facing.down ? H : sx === facing.dx ? cutH : H * 0.6) + 0.003
  const corrH = lowCorr ? cutH : H
  const doorW = 0.17
  const doorH = 0.26
  const leftW = doorX - doorW / 2 + W / 2
  const rightW = W / 2 - (doorX + doorW / 2)
  const capY = H + 0.002

  return (
    <group position={[r.x, 0, r.z]} onClick={click} onDoubleClick={(e) => e.stopPropagation()} onPointerOver={over} onPointerOut={out}>
      {roomPin && <Pin color={colors.accent} />}
      {/* Floor */}
      <Block p={[0, 0.006, 0]} s={[W, 0.012, D]} m={repair ? M.floorRepair() : highlight || picking ? M.floor() : ROOM_FLOOR[r.state]()} />

      {/* Side walls */}
      <Block p={[-W / 2 + WALL / 2, sideH(-1) / 2, 0]} s={[WALL, sideH(-1), D]} m={wallM} shadow />
      <Block p={[W / 2 - WALL / 2, sideH(1) / 2, 0]} s={[WALL, sideH(1), D]} m={wallM} shadow />

      {/* Outer wall with a window opening (a low edge when it faces the camera) */}
      {lowOuter ? (
        <Block p={[0, cutH / 2, outerZ]} s={[W, cutH, WALL]} m={wallM} />
      ) : (
        <>
          <Block p={[-(winW / 2 + side / 2), H / 2, outerZ]} s={[side, H, WALL]} m={wallM} shadow />
          <Block p={[winW / 2 + side / 2, H / 2, outerZ]} s={[side, H, WALL]} m={wallM} shadow />
          <Block p={[0, sill / 2, outerZ]} s={[winW, sill, WALL]} m={wallM} shadow />
          <Block p={[0, (sill + winH + H) / 2, outerZ]} s={[winW, H - sill - winH, WALL]} m={wallM} shadow />
          <Window z={outerZ} sill={sill} w={winW} h={winH} />
        </>
      )}

      {/* Corridor wall with a doorway and a door standing open into the room */}
      {lowCorr ? (
        <Block p={[0, corrH / 2, corrZ]} s={[W, corrH, WALL]} m={wallM} />
      ) : (
        <>
          <Block p={[-W / 2 + leftW / 2, H / 2, corrZ]} s={[leftW, H, WALL]} m={wallM} shadow />
          <Block p={[W / 2 - rightW / 2, H / 2, corrZ]} s={[rightW, H, WALL]} m={wallM} shadow />
          <Block p={[doorX, (doorH + H) / 2, corrZ]} s={[doorW, H - doorH, WALL]} m={wallM} shadow />
        </>
      )}
      {!lowCorr && <group position={[doorX - doorW / 2, 0, corrZ + o * (WALL / 2)]} rotation-y={-o * 1.15}>
        <Block p={[doorW / 2, doorH / 2 + 0.012, 0.003 * o]} s={[doorW, doorH, 0.006]} m={M.door()} shadow />
        <Block p={[doorW - 0.025, doorH * 0.5, 0.008 * o]} s={[0.006, 0.02, 0.006]} m={M.frame()} />
      </group>}

      {/* Selected room: brand primary line along the wall tops */}
      {selected && !cutaway && (
        <Line
          points={[[-W / 2, capY, -D / 2], [W / 2, capY, -D / 2], [W / 2, capY, D / 2], [-W / 2, capY, D / 2], [-W / 2, capY, -D / 2]]}
          color={colors.primary}
          lineWidth={3}
        />
      )}
      {/* Close-up: brand primary edge along the cut walls */}
      {cutaway && (
        <Line
          points={[[-W / 2, cutH + 0.005, corrZ], [W / 2, cutH + 0.005, corrZ]].map(([x, y, z]) => [x, y, z] as [number, number, number]).concat([[nearX * (W / 2 - WALL / 2), cutH + 0.005, corrZ], [nearX * (W / 2 - WALL / 2), cutH + 0.005, outerZ]])}
          segments
          color={colors.primary}
          lineWidth={3}
        />
      )}

      {/* Rug between the beds */}
      <Block p={[0, 0.0135, 0]} s={[W * 0.26, 0.003, D * 0.4]} m={M.rug()} />

      {/* Room number on the corridor floor, in front of the door */}
      <Label
        font={onestUrl}
        position={[doorX, 0.008, -o * (D / 2 + 0.09)]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.095}
        anchorX="center"
        anchorY="middle"
        color={selected ? colors.accent : hover ? colors.black : colors.darkGray}
      >
        {shortCode(r.room.code)}
      </Label>

      {f.nightstands.map((n, i) => (
        <Nightstand key={`n${i}`} n={n} />
      ))}
      {f.lockers.map((l, i) => (
        <Locker key={`l${i}`} l={l} facing={-o as 1 | -1} />
      ))}
      {f.beds.map((b) => {
        const isSelected = selectedBed === b.bed.id
        const mine = myBedId === b.bed.id || !!b.bed.mine
        const showTag = !!bedTag && (selected || isSelected || mine)
        return (
          <Bed
            key={b.bed.id}
            s={b}
            mode={mode}
            repair={repair}
            selected={isSelected}
            mine={mine}
            highlight={highlight}
            pin={pins}
            tag={showTag ? bedTag!(b.bed) : null}
            onClick={
              onSelectBed
                ? (e) => {
                    e.stopPropagation()
                    if (e.delta > 4) return
                    onSelectBed(b.bed.id, r)
                  }
                : undefined
            }
          />
        )
      })}
    </group>
  )
})

function Window({ z, sill, w, h }: { z: number; sill: number; w: number; h: number }) {
  const t = 0.008
  return (
    <group position={[0, sill + h / 2, z]}>
      <Block p={[0, 0, 0]} s={[w, h, 0.006]} m={M.glass()} />
      <Block p={[0, h / 2 - t / 2, 0]} s={[w, t, WALL + 0.004]} m={M.winFrame()} />
      <Block p={[0, -h / 2 + t / 2, 0]} s={[w, t, WALL + 0.004]} m={M.winFrame()} />
      <Block p={[-w / 2 + t / 2, 0, 0]} s={[t, h, WALL + 0.004]} m={M.winFrame()} />
      <Block p={[w / 2 - t / 2, 0, 0]} s={[t, h, WALL + 0.004]} m={M.winFrame()} />
      <Block p={[0, 0, 0]} s={[t * 0.7, h, WALL + 0.004]} m={M.winFrame()} />
    </group>
  )
}

function Nightstand({ n }: { n: Placed }) {
  return (
    <group position={[n.x, 0, n.z]}>
      <mesh geometry={rounded(n.w, 0.1, n.l * 0.9, 0.008)} material={M.nightstand()} position={[0, 0.062, 0]} castShadow receiveShadow />
      {/* Lamp */}
      <Block p={[n.w * 0.15, 0.125, 0]} s={[0.008, 0.03, 0.008]} m={M.frame()} />
      <mesh position={[n.w * 0.15, 0.145, 0]} castShadow>
        <coneGeometry args={[0.022, 0.026, 16, 1, true]} />
        <meshStandardMaterial color={colors.white} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

function Locker({ l, facing }: { l: Placed; facing: 1 | -1 }) {
  const h = 0.27
  const front = (facing * l.l) / 2
  return (
    <group position={[l.x, 0, l.z]}>
      <mesh geometry={rounded(l.w, h, l.l, 0.006)} material={M.locker()} position={[0, h / 2 + 0.012, 0]} castShadow receiveShadow />
      {/* Door seam, handle and vents on the front face */}
      <Block p={[0, h / 2 + 0.012, front]} s={[0.003, h * 0.92, 0.004]} m={M.lockerLine()} />
      <Block p={[0.02, h * 0.55, front + facing * 0.003]} s={[0.006, 0.03, 0.006]} m={M.frame()} />
      {[0.82, 0.86, 0.9].map((k) => (
        <Block key={k} p={[-l.w / 4, h * k, front]} s={[l.w * 0.3, 0.004, 0.003]} m={M.lockerLine()} />
      ))}
    </group>
  )
}

// ---------- bed ----------

function blanketColor(bed: MapBed, mode: ViewMode): string | null {
  if (bed.state === 'free' || bed.state === 'repair') return null
  if (bed.state === 'guest') return colors.accent
  if (mode === 'shift') {
    const shift = bed.stay?.person.shift ?? bed.partners[0]?.shift
    return shift === 'DAY' ? colors.primary : shift === 'NIGHT' ? colors.darkGray : colors.lightGray
  }
  if (bed.state === 'partner_away') return colors.primary
  // Occupied: every sleeper gets their own blanket from the brand palette, so a room reads as lived-in;
  // the state itself stays on the plate under the bed.
  return BLANKETS[bed.id % BLANKETS.length]
}

// No «Норма» green (free beds), accent (guests) or primary (owner away on shift): a blanket never mimics a state.
const BLANKETS = [colors.gray, colors.darkGray, colors.primarySoft, colors.lightGray]
/** How high a hovered bed rises. */
const LIFT = 0.035

type BedProps = { s: BedSlot; mode: ViewMode; repair: boolean; selected: boolean; mine: boolean; highlight: BedLook | null; pin: boolean; tag: string | null; onClick?: (e: ThreeEvent<MouseEvent>) => void }

function Bed({ s, mode, repair, selected, mine, highlight, pin, tag, onClick }: BedProps) {
  const { w, l, head } = s
  const [hover, setHover] = useState(false)
  const body = useRef<THREE.Group>(null)
  // Hovered bed lifts a little above its plate; it settles back smoothly.
  useFrame((_, dt) => {
    const g = body.current
    if (!g) return
    const to = hover ? LIFT : 0
    if (Math.abs(g.position.y - to) > 1e-4) g.position.y += (to - g.position.y) * Math.min(1, dt * 12)
  })
  const bare = repair || s.bed.state === 'repair'
  const look = lookInRoom(s.bed, { state: repair ? 'repair' : 'free' })
  const broken = look === 'broken'
  const markers = useContext(MarkCtx)
  const pick = useContext(PickCtx)
  const overview = useContext(OverviewCtx)
  const allowed = pick?.has(s.bed.id) ?? false
  // Legend filter: beds of other states turn grey so the chosen ones stand out.
  const dim = (pick != null && !allowed) || (highlight != null && highlight !== look)
  const blanket = dim && blanketColor(s.bed, mode) ? colors.gray300 : blanketColor(s.bed, mode)
  const guest = s.bed.state === 'guest'
  const leg = 0.012
  const railY = 0.06
  const mattH = 0.058
  const mattY = railY + 0.008 + mattH / 2
  const hz = (head * l) / 2 // headboard end
  const fz = (-head * l) / 2 // footboard end
  const hw = w / 2
  const y0 = 0.008 // outline just above the status plate

  const status = dim ? colors.gray200 : allowed ? colors.norm : BED_STATUS[look]
  // A person in the bed shows that it is taken; an empty made bed is booked; a bare mattress is free.
  const sleeper = !bare && (s.bed.state === 'occupied' || s.bed.state === 'guest')
  const made = !!blanket || look === 'booked' // booked: fresh linen and a pillow, nobody under the blanket yet
  const proposed = look === 'pending' && !dim
  const lit = highlight != null && !dim
  return (
    <group
      position={[s.x, 0.012, s.z]}
      onClick={onClick}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHover(true)
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        setHover(false)
        document.body.style.cursor = ''
      }}
    >
      {/* Status plate under the bed: the state is readable from any distance. */}
      <mesh geometry={rounded(w + 0.06, 0.006, l + 0.06, 0.003)} material={mat(status, { rough: 0.7 })} position={[0, 0.003, 0]} receiveShadow />
      {(selected || mine) && <Beacon w={w} l={l} mine={mine} color={mine ? colors.accent : colors.primary} />}
      {selected && overview && <Pin color={colors.accent} />}
      {lit && (
        <>
          <Line points={[[-hw - 0.04, 0.009, -l / 2 - 0.04], [hw + 0.04, 0.009, -l / 2 - 0.04], [hw + 0.04, 0.009, l / 2 + 0.04], [-hw - 0.04, 0.009, l / 2 + 0.04], [-hw - 0.04, 0.009, -l / 2 - 0.04]]} color={colors.black} lineWidth={2} />
          {pin && !selected && !mine && <Beacon w={w} l={l} color={look === 'pending' ? colors.accent : status} />}
          {pin && <Pin color={look === 'pending' ? colors.accent : status} />}
        </>
      )}
      {markers && !tag && !hover && !dim && !selected && !mine && !(lit && pin) && (pick ? allowed : MARKED_LOOKS.includes(look)) && <StatusMarker look={pick ? 'free' : look} />}
      {(tag || hover) && <BedTag text={tag ?? s.bed.code} dot={status} mine={mine} selected={selected || hover} />}
      {hover && (
        <Line
          points={[[-hw - 0.05, 0.01, -l / 2 - 0.05], [hw + 0.05, 0.01, -l / 2 - 0.05], [hw + 0.05, 0.01, l / 2 + 0.05], [-hw - 0.05, 0.01, l / 2 + 0.05], [-hw - 0.05, 0.01, -l / 2 - 0.05]]}
          color={colors.accent}
          lineWidth={3}
        />
      )}
      <group ref={body}>
      {/* Metal frame: legs, rails, head and foot boards */}
      {[
        [-hw + leg / 2, hz - (head * leg) / 2],
        [hw - leg / 2, hz - (head * leg) / 2],
        [-hw + leg / 2, fz + (head * leg) / 2],
        [hw - leg / 2, fz + (head * leg) / 2],
      ].map(([x, z], i) => (
        <Block key={i} p={[x, i < 2 ? 0.08 : 0.055, z]} s={[leg, i < 2 ? 0.16 : 0.11, leg]} m={M.metal()} shadow />
      ))}
      <Block p={[-hw + leg / 2, railY, 0]} s={[leg * 0.8, 0.018, l]} m={M.metal()} />
      <Block p={[hw - leg / 2, railY, 0]} s={[leg * 0.8, 0.018, l]} m={M.metal()} />
      <Block p={[0, 0.155, hz - (head * leg) / 2]} s={[w, 0.012, leg * 0.8]} m={M.metal()} shadow />
      <Block p={[0, 0.115, hz - (head * leg) / 2]} s={[w, 0.008, leg * 0.6]} m={M.metal()} />
      <Block p={[0, 0.105, fz + (head * leg) / 2]} s={[w, 0.01, leg * 0.8]} m={M.metal()} />

      {bare && broken ? (
        // Broken bed: a few slats are missing and one lies across the frame.
        <>
          {[0, 1, 4, 5].map((i) => <Block key={i} p={[0, railY + 0.004, -l / 2 + ((i + 0.5) * l) / 6]} s={[w - leg * 2, 0.006, l / 14]} m={M.metal()} />)}
          <group position={[0, railY + 0.012, 0]} rotation-y={0.7}>
            <Block p={[0, 0, 0]} s={[w * 1.1, 0.008, l / 14]} m={mat(colors.alarm, { rough: 0.6 })} />
          </group>
        </>
      ) : bare ? (
        // Bed under repair: bare slats, no mattress.
        Array.from({ length: 6 }, (_, i) => <Block key={i} p={[0, railY + 0.004, -l / 2 + ((i + 0.5) * l) / 6]} s={[w - leg * 2, 0.006, l / 14]} m={M.metal()} />)
      ) : (
        <>
          <mesh geometry={rounded(w - 0.012, mattH, l - 0.02, 0.014)} material={made ? M.linen() : M.bareMattress()} position={[0, mattY, 0]} castShadow receiveShadow />
          {made && (
            <mesh geometry={rounded(w * 0.7, 0.032, 0.085, 0.015)} material={M.linen()} position={[0, mattY + mattH / 2 + 0.012, hz - head * 0.075]} castShadow />
          )}
          {blanket && sleeper && (
            <>
              {/* Someone sleeps here: a blanket up to the shoulders, a body under it and a head on the pillow. */}
              <mesh
                geometry={rounded(w + 0.014, mattH + 0.012, l * 0.7, 0.008)}
                material={mat(blanket, { rough: 0.95 })}
                position={[0, mattY + 0.002, fz + head * l * 0.35]}
                castShadow
                receiveShadow
              />
              <mesh
                geometry={rounded(w * 0.62, 0.05, l * 0.56, 0.022)}
                material={mat(blanket, { rough: 0.95 })}
                position={[0, mattY + mattH / 2 + 0.02, fz + head * l * 0.38]}
                castShadow
              />
              {/* Shoulders peeking out of the blanket, then the head with dark hair towards the pillow. */}
              <mesh geometry={rounded(w * 0.6, 0.04, 0.07, 0.018)} material={M.shirt()} position={[0, mattY + mattH / 2 + 0.02, fz + head * (l * 0.7 + 0.02)]} castShadow />
              <mesh geometry={HEAD} material={M.skin()} position={[0, mattY + mattH / 2 + 0.05, hz - head * 0.125]} scale={0.05} castShadow />
              <mesh geometry={HEAD} material={M.hair()} position={[0, mattY + mattH / 2 + 0.06, hz - head * 0.105]} scale={[0.049, 0.042, 0.04]} castShadow />
            </>
          )}
          {blanket && !sleeper && (
            // The owner is away on shift: the blanket lies folded at the foot, the bed is kept for them.
            <mesh
              geometry={rounded(w * 0.88, 0.032, l * 0.17, 0.01)}
              material={mat(blanket, { rough: 0.95 })}
              position={[0, mattY + mattH / 2 + 0.016, fz + head * l * 0.13]}
              castShadow
            />
          )}
        </>
      )}

      {/* Guests: accent outline around the bed. Proposed stay: dashed accent outline. */}
      {proposed && !guest && (
        <Line
          points={[
            [-hw - 0.02, y0, -l / 2 - 0.02],
            [hw + 0.02, y0, -l / 2 - 0.02],
            [hw + 0.02, y0, l / 2 + 0.02],
            [-hw - 0.02, y0, l / 2 + 0.02],
            [-hw - 0.02, y0, -l / 2 - 0.02],
          ]}
          color={colors.accent}
          lineWidth={2}
          dashed
          dashSize={0.03}
          gapSize={0.02}
        />
      )}
      </group>
    </group>
  )
}

/**
 * Round marker floating above a bed: «Норма» with a plus for a free bed, «Авария» with a cross (broken) or
 * a bar (repair). Same size on screen at any zoom and drawn over walls, so these beds are found from afar.
 */
function StatusMarker({ look }: { look: BedLook }) {
  const g = useRef<THREE.Group>(null)
  const at = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera }) => {
    const o = g.current
    if (!o) return
    o.getWorldPosition(at)
    // Constant size on screen; never bigger than a bed when the camera is right next to it.
    o.scale.setScalar(Math.min(0.12, camera.position.distanceTo(at) * 0.016))
  })
  const free = look === 'free'
  const color = BED_STATUS[look]
  const bar = (rot: number, key: string) => (
    <mesh key={key} rotation-z={rot} position={[0, 0, 0.002]} renderOrder={17}>
      <planeGeometry args={[1, 0.26]} />
      <meshBasicMaterial color={colors.white} depthTest={false} transparent />
    </mesh>
  )
  return (
    <Billboard position={[0, 0.3, 0]}>
      <group ref={g}>
        <mesh renderOrder={15}>
          <circleGeometry args={[0.95, 28]} />
          <meshBasicMaterial color={colors.white} depthTest={false} transparent />
        </mesh>
        <mesh renderOrder={16} position={[0, 0, 0.001]}>
          <circleGeometry args={[0.78, 28]} />
          <meshBasicMaterial color={color} depthTest={false} transparent />
        </mesh>
        {free ? [bar(0, 'h'), bar(Math.PI / 2, 'v')] : look === 'broken' ? [bar(Math.PI / 4, 'a'), bar(-Math.PI / 4, 'b')] : [bar(0, 'h')]}
      </group>
    </Billboard>
  )
}

/** Pulsing ring around the user's own (or the selected) bed. */
function Beacon({ w, l, mine = false, color }: { w: number; l: number; mine?: boolean; color: string }) {
  const ring = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const m = ring.current
    if (!m) return
    const t = (clock.elapsedTime % 1.6) / 1.6
    m.scale.setScalar(1 + t * 0.5)
    ;(m.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - t)
  })
  const r = Math.max(w, l) * 0.62
  return (
    <group>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.008, 0]}>
        <ringGeometry args={[r, r + 0.025, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      {mine && (
        <mesh position={[0, 0.42, 0]} rotation-x={Math.PI}>
          <coneGeometry args={[0.035, 0.07, 24]} />
          <meshStandardMaterial color={colors.accent} emissive={colors.accent} emissiveIntensity={0.4} />
        </mesh>
      )}
    </group>
  )
}

/** Map pin over a bed found through the legend: same size on screen at any zoom, drawn over walls. */
function Pin({ color }: { color: string }) {
  const g = useRef<THREE.Group>(null)
  const at = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, clock }) => {
    const o = g.current
    if (!o) return
    o.getWorldPosition(at)
    o.scale.setScalar(camera.position.distanceTo(at) * 0.022)
    o.position.y = 0.06 * Math.abs(Math.sin(clock.elapsedTime * 2.4))
  })
  const pinShape = useMemo(() => {
    const sh = new THREE.Shape()
    sh.absarc(0, 1.2, 0.62, -Math.PI * 0.2, Math.PI * 1.2, false)
    sh.lineTo(0, 0)
    sh.closePath()
    return new THREE.ShapeGeometry(sh, 24)
  }, [])
  return (
    <group position={[0, 0.4, 0]}>
      <Line points={[[0, -0.4, 0], [0, 0, 0]]} color={colors.black} lineWidth={1.5} depthTest={false} renderOrder={20} />
      <Billboard>
        <group ref={g}>
          <mesh geometry={pinShape} renderOrder={21} scale={1.18} position={[0, -0.04, 0]}>
            <meshBasicMaterial color={colors.black} depthTest={false} transparent />
          </mesh>
          <mesh geometry={pinShape} renderOrder={22}>
            <meshBasicMaterial color={color} depthTest={false} transparent />
          </mesh>
          <mesh position={[0, 1.2, 0.001]} renderOrder={23}>
            <circleGeometry args={[0.26, 24]} />
            <meshBasicMaterial color={colors.white} depthTest={false} transparent />
          </mesh>
        </group>
      </Billboard>
    </group>
  )
}

/** Camera-facing pill label above a bed (mesh, not DOM: works the same on phones). */
function BedTag({ text, dot, mine, selected }: { text: string; dot: string; mine: boolean; selected: boolean }) {
  const size = (mine ? 0.05 : 0.04) * useContext(TagScale)
  const w = text.length * size * 0.56 + size * 2.4
  const h = size * 1.9
  const bg = mine ? colors.accent : selected ? colors.black : colors.white
  const fg = mine || selected ? colors.white : colors.black
  return (
    <Billboard position={[0, 0.36, 0]}>
      <mesh geometry={rounded(w, h, 0.004, h / 2 - 0.001)} renderOrder={10}>
        <meshBasicMaterial color={bg} depthTest={false} transparent />
      </mesh>
      <mesh position={[-w / 2 + size * 0.95, 0, 0.003]} renderOrder={11}>
        <circleGeometry args={[size * 0.4, 20]} />
        <meshBasicMaterial color={colors.white} depthTest={false} transparent />
      </mesh>
      <mesh position={[-w / 2 + size * 0.95, 0, 0.004]} renderOrder={11}>
        <circleGeometry args={[size * 0.3, 20]} />
        <meshBasicMaterial color={dot} depthTest={false} transparent />
      </mesh>
      <Label font={onestUrl} fontSize={size} color={fg} anchorX="left" anchorY="middle" position={[-w / 2 + size * 1.5, 0, 0.005]} renderOrder={12} material-depthTest={false}>
        {text}
      </Label>
    </Billboard>
  )
}
