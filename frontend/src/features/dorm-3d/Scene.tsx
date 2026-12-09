// three.js scene of a building as an architectural cutaway model: rooms without ceilings, white walls with windows
// and doors, real beds (metal frame, mattress, pillow, blanket colored by bed state), nightstands and lockers.
// Brandbook: white field, modular grid with «+» marks, graphite slabs, warm gold accent for the selected room.
import { Suspense, forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentProps, type RefObject } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Billboard, CameraControls, ContactShadows, Line, Text } from '@react-three/drei'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { colors } from '@/brand/tokens'
import onestUrl from '@/brand/fonts/Onest-VariableFont_wght.ttf?url'
import type { MapBed } from '@/features/housing-shared'
import {
  BED_STATUS,
  CORRIDOR,
  ROOM_D,
  ROOM_H,
  ROOM_W,
  SLAB,
  WALL,
  floorY,
  locateBed,
  roomFurniture,
  shortCode,
  type BedSlot,
  type Building3D,
  type Floor3D,
  type Placed,
  type Room3D,
  type ViewMode,
} from './model'

export type SceneHandle = { reset: () => void; zoom: (dir: 1 | -1) => void }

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
  floorLabel: (n: number, female: boolean) => string
  /** Short tag shown above beds of the selected room, the selected bed and the user's bed. */
  bedTag?: (bed: MapBed) => string
  onSelectRoom: (room: Room3D | null) => void
  onSelectBed?: (bedId: number, room: Room3D) => void
  onHoverRoom: (room: Room3D | null) => void
}

// ---------- shared GPU resources (one geometry / material per kind for the whole scene) ----------

const BOX = new THREE.BoxGeometry(1, 1, 1)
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
  wallHover: () => mat(colors.yellowSoft, { rough: 0.9 }),
  wallGold: () => mat(colors.yellow, { rough: 0.35, metal: 0.15, opacity: 0.72, emissive: colors.orange, ei: 0.35 }),
  floor: () => mat(colors.gray300, { rough: 0.95 }),
  floorRepair: () => mat(colors.alarm, { rough: 0.9 }),
  corridor: () => mat(colors.gray200, { rough: 0.95 }),
  slab: () => mat(colors.darkGray, { rough: 0.8 }),
  metal: () => mat(colors.darkGray, { rough: 0.45, metal: 0.55 }),
  linen: () => mat(colors.white, { rough: 0.95 }),
  bareMattress: () => mat(colors.gray200, { rough: 0.95 }),
  frame: () => mat(colors.black, { rough: 0.5, metal: 0.3 }),
  glass: () => mat(colors.gray100, { rough: 0.1, metal: 0.1 }),
  door: () => mat(colors.gray100, { rough: 0.8 }),
  locker: () => mat(colors.gray400, { rough: 0.5, metal: 0.35 }),
  lockerLine: () => mat(colors.gray, { rough: 0.6 }),
  nightstand: () => mat(colors.gray, { rough: 0.7 }),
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

  // Camera framing: the whole building at an architectural angle, or almost top-down at one floor.
  const frame = useMemo(() => {
    const hw = model.width / 2 + 0.3
    const hd = model.depth / 2 + 0.4
    if (floorIndex >= 0) {
      const y = floorY(floorIndex, exploded)
      return { box: new THREE.Box3(new THREE.Vector3(-hw, y, -hd), new THREE.Vector3(hw, y + ROOM_H, hd)), azimuth: 0.5, polar: 0.82, zoom: 0.62 }
    }
    const top = floorY(Math.max(0, model.floors.length - 1), exploded) + ROOM_H
    return { box: new THREE.Box3(new THREE.Vector3(-hw, 0, -hd), new THREE.Vector3(hw, top, hd)), azimuth: 0.62, polar: 0.95, zoom: 0.72 }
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
  }))

  const hw = model.width / 2 + 0.06
  const hd = model.depth / 2 + 0.06
  const topY = floorY(model.floors.length - 1, true)

  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [8, 6, 9], fov: 30, near: 0.1, far: 400 }} onPointerMissed={() => props.onSelectRoom(null)}>
      <color attach="background" args={[colors.white]} />
      <hemisphereLight args={[colors.white, colors.gray200, 1.25]} />
      <directionalLight
        position={[-model.width * 0.25, 9, model.width * 0.35]}
        intensity={1.35}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-model.width * 0.8}
        shadow-camera-right={model.width * 0.8}
        shadow-camera-top={model.width * 0.8}
        shadow-camera-bottom={-model.width * 0.8}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
      <directionalLight position={[6, 3, -6]} intensity={0.3} color={colors.yellowSoft} />

      <BrandGrid size={Math.ceil(model.width * 1.5 + 6)} />
      <ContactShadows position={[0, -0.001, 0]} opacity={0.3} scale={model.width * 1.6} blur={2.6} far={5} />

      {model.floors.map((f, i) => (
        <FloorGroup key={f.id} floor={f} targetY={floorY(i, exploded)} ghost={floorIndex >= 0 && floorIndex !== i} {...props} />
      ))}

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

      <CameraControls ref={controls} makeDefault minDistance={1.5} maxDistance={Math.max(30, model.width * 3)} maxPolarAngle={Math.PI * 0.47} smoothTime={0.35} />
      <Framer apply={apply} frame={frame} />
      <BedFlyer controls={controls} model={model} bedId={props.selectedBed ?? null} exploded={exploded} />
    </Canvas>
  )
})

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

/** Flies the camera to a bed: looks at it from the corridor side, close enough to see the linen. */
function BedFlyer({ controls, model, bedId, exploded }: { controls: RefObject<CameraControls | null>; model: Building3D; bedId: number | null; exploded: boolean }) {
  const aspect = useThree((st) => st.size.width / Math.max(1, st.size.height))
  useEffect(() => {
    const c = controls.current
    if (!c || bedId == null) return
    const loc = locateBed(model, bedId, exploded)
    if (!loc) return
    const [x, y, z] = loc.position
    const az = (loc.room.side === 'bottom' ? Math.PI : 0) + 0.35
    const polar = 0.5 // steep enough to look over the corridor wall
    // Portrait phone screens need more distance to keep the whole bed and its neighbours in view.
    const d = aspect < 1.2 ? 1.15 * Math.min(2.2, 1.35 / aspect) : 1.9
    void c.setLookAt(x + Math.sin(az) * Math.sin(polar) * d, y + Math.cos(polar) * d, z + Math.cos(az) * Math.sin(polar) * d, x, y, z, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bedId])
  return null
}

/** Brand modular grid: thin light lines, orange «+» marks every 2 cells. */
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
    <group position={[0, -0.002, 0]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow position={[0, -0.001, 0]}>
        <planeGeometry args={[half * 2, half * 2]} />
        <shadowMaterial opacity={0.1} />
      </mesh>
      <lineSegments geometry={lines}>
        <lineBasicMaterial color={colors.gray200} />
      </lineSegments>
      <lineSegments geometry={crosses} position={[0, 0.001, 0]}>
        <lineBasicMaterial color={colors.orange} />
      </lineSegments>
    </group>
  )
}

type FloorProps = Props & { floor: Floor3D; targetY: number; ghost: boolean }

function FloorGroup({ floor, targetY, ghost, ...p }: FloorProps) {
  const group = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    const g = group.current
    if (g) g.position.y = THREE.MathUtils.damp(g.position.y, targetY, 6, dt)
  })
  const w = floor.width + 0.12
  const d = floor.depth + 0.12
  const hw = w / 2
  const hd = d / 2

  if (ghost) {
    return (
      <group ref={group} position={[0, targetY, 0]}>
        <Line points={[[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd], [-hw, 0, -hd]]} color={colors.lightGray} lineWidth={1} dashed dashSize={0.12} gapSize={0.08} />
        <mesh rotation-x={-Math.PI / 2}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial color={colors.gray100} transparent opacity={0.35} depthWrite={false} />
        </mesh>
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
          color={colors.orange}
          lineWidth={1.5}
        />
      )}
      <Label font={onestUrl} position={[-hw - 0.08, -SLAB / 2, hd]} fontSize={0.12} anchorX="right" anchorY="middle" letterSpacing={0.08} color={floor.isFemale ? colors.orange : colors.gray}>
        {p.floorLabel(floor.number, floor.isFemale).toUpperCase()}
      </Label>
      {floor.rooms.map((r) => (
        <RoomModel
          key={r.room.id}
          r={r}
          mode={p.mode}
          selected={p.selectedRoom === r.room.id}
          selectedBed={p.selectedBed ?? null}
          myBedId={p.myBedId ?? null}
          bedTag={p.bedTag}
          onSelectRoom={p.onSelectRoom}
          onSelectBed={p.onSelectBed}
          onHoverRoom={p.onHoverRoom}
        />
      ))}
    </group>
  )
}

// ---------- room ----------

type RoomProps = {
  r: Room3D
  mode: ViewMode
  selected: boolean
  selectedBed: number | null
  myBedId: number | null
  bedTag?: Props['bedTag']
  onSelectRoom: Props['onSelectRoom']
  onSelectBed?: Props['onSelectBed']
  onHoverRoom: Props['onHoverRoom']
}

const RoomModel = memo(function RoomModel({ r, mode, selected, selectedBed, myBedId, bedTag, onSelectRoom, onSelectBed, onHoverRoom }: RoomProps) {
  const [hover, setHover] = useState(false)
  const f = useMemo(() => roomFurniture(r.room, r.side), [r.room, r.side])
  const o = f.outer
  const repair = r.state === 'repair'

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 4) return // was a drag
    onSelectRoom(selected ? null : r)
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

  const wallM = selected ? M.wallGold() : hover ? M.wallHover() : M.wall()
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

  return (
    <group position={[r.x, 0, r.z]} onClick={click} onPointerOver={over} onPointerOut={out}>
      {/* Floor */}
      <Block p={[0, 0.006, 0]} s={[W, 0.012, D]} m={repair ? M.floorRepair() : M.floor()} />

      {/* Side walls */}
      <Block p={[-W / 2 + WALL / 2, H / 2, 0]} s={[WALL, H, D]} m={wallM} shadow />
      <Block p={[W / 2 - WALL / 2, H / 2, 0]} s={[WALL, H, D]} m={wallM} shadow />

      {/* Outer wall with a window opening */}
      <Block p={[-(winW / 2 + side / 2), H / 2, outerZ]} s={[side, H, WALL]} m={wallM} shadow />
      <Block p={[winW / 2 + side / 2, H / 2, outerZ]} s={[side, H, WALL]} m={wallM} shadow />
      <Block p={[0, sill / 2, outerZ]} s={[winW, sill, WALL]} m={wallM} shadow />
      <Block p={[0, (sill + winH + H) / 2, outerZ]} s={[winW, H - sill - winH, WALL]} m={wallM} shadow />
      <Window z={outerZ} sill={sill} w={winW} h={winH} />

      {/* Corridor wall with a door (panel on both faces) */}
      <Block p={[0, H / 2, corrZ]} s={[W, H, WALL]} m={wallM} shadow />
      <Block p={[doorX, 0.13, corrZ - o * (WALL / 2 + 0.003)]} s={[0.17, 0.26, 0.004]} m={M.door()} />
      <Block p={[doorX + 0.06, 0.13, corrZ - o * (WALL / 2 + 0.007)]} s={[0.02, 0.006, 0.006]} m={M.frame()} />
      <Block p={[doorX, 0.13, corrZ + o * (WALL / 2 + 0.003)]} s={[0.17, 0.26, 0.004]} m={M.door()} />

      {/* Room number on the corridor floor, in front of the door */}
      <Label
        font={onestUrl}
        position={[doorX, 0.008, -o * (D / 2 + 0.09)]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.075}
        anchorX="center"
        anchorY="middle"
        color={selected ? colors.orange : colors.gray}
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
      <Block p={[0, h / 2 - t / 2, 0]} s={[w, t, WALL + 0.004]} m={M.frame()} />
      <Block p={[0, -h / 2 + t / 2, 0]} s={[w, t, WALL + 0.004]} m={M.frame()} />
      <Block p={[-w / 2 + t / 2, 0, 0]} s={[t, h, WALL + 0.004]} m={M.frame()} />
      <Block p={[w / 2 - t / 2, 0, 0]} s={[t, h, WALL + 0.004]} m={M.frame()} />
      <Block p={[0, 0, 0]} s={[t * 0.7, h, WALL + 0.004]} m={M.frame()} />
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
  if (bed.state === 'guest') return colors.white
  if (mode === 'shift') {
    const shift = bed.stay?.person.shift ?? bed.partners[0]?.shift
    return shift === 'DAY' ? colors.yellow : shift === 'NIGHT' ? colors.darkGray : colors.lightGray
  }
  return bed.state === 'partner_away' ? colors.yellow : colors.darkGray
}

type BedProps = { s: BedSlot; mode: ViewMode; repair: boolean; selected: boolean; mine: boolean; tag: string | null; onClick?: (e: ThreeEvent<MouseEvent>) => void }

function Bed({ s, mode, repair, selected, mine, tag, onClick }: BedProps) {
  const { w, l, head } = s
  const bare = repair || s.bed.state === 'repair'
  const blanket = blanketColor(s.bed, mode)
  const guest = s.bed.state === 'guest'
  const proposed = s.bed.stay?.status === 'proposed'
  const leg = 0.012
  const railY = 0.06
  const mattH = 0.058
  const mattY = railY + 0.008 + mattH / 2
  const hz = (head * l) / 2 // headboard end
  const fz = (-head * l) / 2 // footboard end
  const hw = w / 2
  const y0 = -0.004 // outline on the room floor (group sits at floor top)

  const status = bare ? BED_STATUS.repair : BED_STATUS[s.bed.state]
  return (
    <group position={[s.x, 0.012, s.z]} onClick={onClick}>
      {/* Status plate under the bed: the state is readable from any distance. */}
      <mesh geometry={rounded(w + 0.06, 0.006, l + 0.06, 0.003)} material={mat(status, { rough: 0.7 })} position={[0, -0.003, 0]} receiveShadow />
      {(selected || mine) && <Beacon w={w} l={l} mine={mine} />}
      {tag && <BedTag text={tag} dot={status} mine={mine} selected={selected} />}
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

      {bare ? (
        // Bed under repair: bare slats, no mattress.
        Array.from({ length: 6 }, (_, i) => <Block key={i} p={[0, railY + 0.004, -l / 2 + ((i + 0.5) * l) / 6]} s={[w - leg * 2, 0.006, l / 14]} m={M.metal()} />)
      ) : (
        <>
          <mesh geometry={rounded(w - 0.012, mattH, l - 0.02, 0.014)} material={blanket ? M.linen() : M.bareMattress()} position={[0, mattY, 0]} castShadow receiveShadow />
          {blanket && (
            <>
              {/* Pillow at the head */}
              <mesh geometry={rounded(w * 0.7, 0.032, 0.085, 0.015)} material={M.linen()} position={[0, mattY + mattH / 2 + 0.012, hz - head * 0.075]} castShadow />
              {/* Blanket over the lower two thirds, folded at the top edge */}
              <mesh
                geometry={rounded(w + 0.004, mattH * 0.42, l * 0.5, 0.01)}
                material={mat(blanket, { rough: 0.95 })}
                position={[0, mattY + mattH * 0.32, fz + head * (l * 0.25 - 0.004)]}
                castShadow
                receiveShadow
              />
              <mesh geometry={rounded(w + 0.006, mattH * 0.55, 0.04, 0.014)} material={mat(blanket, { rough: 0.95 })} position={[0, mattY + mattH * 0.36, fz + head * (l * 0.5 - 0.016)]} castShadow />
            </>
          )}
        </>
      )}

      {/* Guests: orange outline around the bed. Proposed stay: dashed orange outline. */}
      {proposed && !guest && (
        <Line
          points={[
            [-hw - 0.02, y0, -l / 2 - 0.02],
            [hw + 0.02, y0, -l / 2 - 0.02],
            [hw + 0.02, y0, l / 2 + 0.02],
            [-hw - 0.02, y0, l / 2 + 0.02],
            [-hw - 0.02, y0, -l / 2 - 0.02],
          ]}
          color={colors.orange}
          lineWidth={2}
          dashed
          dashSize={0.03}
          gapSize={0.02}
        />
      )}
    </group>
  )
}

/** Pulsing ring around the user's own (or the selected) bed. */
function Beacon({ w, l, mine }: { w: number; l: number; mine: boolean }) {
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
      <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.002, 0]}>
        <ringGeometry args={[r, r + 0.025, 48]} />
        <meshBasicMaterial color={mine ? colors.orange : colors.yellow} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      {mine && (
        <mesh position={[0, 0.42, 0]} rotation-x={Math.PI}>
          <coneGeometry args={[0.035, 0.07, 24]} />
          <meshStandardMaterial color={colors.orange} emissive={colors.orange} emissiveIntensity={0.4} />
        </mesh>
      )}
    </group>
  )
}

/** Camera-facing pill label above a bed (mesh, not DOM: works the same on phones). */
function BedTag({ text, dot, mine, selected }: { text: string; dot: string; mine: boolean; selected: boolean }) {
  const size = mine ? 0.05 : 0.04
  const w = text.length * size * 0.56 + size * 2.4
  const h = size * 1.9
  const bg = mine ? colors.orange : selected ? colors.black : colors.white
  const fg = mine || selected ? colors.white : colors.black
  return (
    <Billboard position={[0, 0.27, 0]}>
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
