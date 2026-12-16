// Whole camp in 3D: every building of the camp on one site plan, floors stacked, rooms tinted by occupancy and
// every bed as a small block in its state color. Light on the GPU (instanced meshes), so a big camp stays smooth.
// Click a building (or a room in it) to open that building's detailed maquette.
import { Suspense, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, type ThreeEvent } from '@react-three/fiber'
import { CameraControls, Line, Text } from '@react-three/drei'
import * as THREE from 'three'
import { colors } from '@/brand/tokens'
import onestUrl from '@/brand/fonts/Onest-VariableFont_wght.ttf?url'
import { BED_STATUS, ROOM_D, ROOM_W, SLAB, lookInRoom, roomFurniture, roomLook, type Room3D, type ViewMode } from './model'
import type { CampLayout, PlacedBuilding } from './campLayout'
import type { SceneHandle } from './Scene'

const tint = (c: string, k: number) => '#' + new THREE.Color(colors.white).lerp(new THREE.Color(c), k).getHexString()
/** Room floor by occupancy: green-ish rooms have free beds, so the camp reads at a glance. */
const OCCUPANCY_TILE: Record<Room3D['state'], string> = {
  free: tint(colors.norm, 0.35),
  partial: tint(colors.primary, 0.45),
  full: colors.gray200,
  guest: tint(colors.accent, 0.35),
  repair: colors.alarm,
}

/** Floors of a building in the camp view: a little apart, so the beds of lower floors stay visible from the side. */
const STEP = 0.8
const WALL_H = 0.16
const WALL_T = 0.03

type Props = {
  camp: CampLayout
  mode: ViewMode
  /** Building highlighted from outside (e.g. hovered in the side list). */
  hot?: number | null
  /** Short line under the building code, e.g. "54 / 60". */
  caption: (b: PlacedBuilding) => string
  onOpen: (buildingId: number, roomId?: number) => void
  onHover?: (buildingId: number | null) => void
}

const BOX = new THREE.BoxGeometry(1, 1, 1)

export const CampScene = forwardRef<SceneHandle, Props>(function CampScene({ camp, mode, hot = null, caption, onOpen, onHover }, ref) {
  const controls = useRef<CameraControls>(null)
  const [hover, setHover] = useState<number | null>(null)
  const top = useMemo(() => Math.max(1, ...camp.buildings.map((b) => b.model.floors.length)) * STEP, [camp])

  const frame = (smooth: boolean, polar = 0.95) => {
    const c = controls.current
    if (!c) return
    const r = Math.hypot(camp.width, camp.depth) / 2 + 1
    void c.fitToSphere(new THREE.Sphere(new THREE.Vector3(0, top / 3, 0), r * 0.62), smooth)
    void c.rotateTo(0.65, polar, smooth)
  }
  useImperativeHandle(ref, () => ({
    reset: () => frame(true),
    zoom: (dir) => void controls.current?.dolly(dir * Math.max(2, camp.width * 0.12), true),
    rotate: (dir) => void controls.current?.rotate(dir * (Math.PI / 6), 0, true),
    top: (on) => (on ? void controls.current?.rotateTo(0.65, 0.05, true) : frame(true)),
  }))

  const setHot = (id: number | null) => {
    setHover(id)
    onHover?.(id)
    document.body.style.cursor = id == null ? '' : 'pointer'
  }
  useEffect(() => () => void (document.body.style.cursor = ''), [])

  const size = Math.ceil(Math.max(camp.width, camp.depth) + 10)
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [14, 12, 16], fov: 30, near: 0.3, far: 400 }}>
      <color attach="background" args={[colors.white]} />
      <hemisphereLight args={[colors.white, colors.gray200, 1.3]} />
      <directionalLight position={[-camp.width * 0.3, 14, camp.depth]} intensity={1.3} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-size} shadow-camera-right={size} shadow-camera-top={size} shadow-camera-bottom={-size} shadow-bias={-0.0005} shadow-normalBias={0.03} />
      <SiteGrid size={size} />
      {camp.buildings.map((b) => (
        <BuildingBlock key={b.id} b={b} mode={mode} hot={hover === b.id || hot === b.id} caption={caption(b)}
          onHover={(on) => setHot(on ? b.id : null)} onOpen={onOpen} />
      ))}
      <CameraControls ref={controls} makeDefault minDistance={2} maxDistance={Math.max(40, camp.width * 3)} maxPolarAngle={Math.PI * 0.47} smoothTime={0.35} />
      <FirstFrame run={() => frame(false)} />
    </Canvas>
  )
})

function FirstFrame({ run }: { run: () => void }) {
  useEffect(() => {
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

/** Brand site plan: thin grid and accent «+» marks every 2 cells. */
function SiteGrid({ size }: { size: number }) {
  const half = Math.ceil(size / 2)
  const [lines, crosses] = useMemo(() => {
    const l: number[] = []
    const c: number[] = []
    for (let i = -half; i <= half; i++) l.push(i, 0, -half, i, 0, half, -half, 0, i, half, 0, i)
    for (let x = -half; x <= half; x += 2) for (let z = -half; z <= half; z += 2) c.push(x - 0.12, 0, z, x + 0.12, 0, z, x, 0, z - 0.12, x, 0, z + 0.12)
    const gl = new THREE.BufferGeometry()
    gl.setAttribute('position', new THREE.Float32BufferAttribute(l, 3))
    const gc = new THREE.BufferGeometry()
    gc.setAttribute('position', new THREE.Float32BufferAttribute(c, 3))
    return [gl, gc]
  }, [half])
  return (
    <group position={[0, -SLAB - 0.02, 0]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow position={[0, -0.004, 0]}>
        <planeGeometry args={[half * 2, half * 2]} />
        <shadowMaterial opacity={0.12} />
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

type Inst = { pos: [number, number, number]; scale: [number, number, number]; color: string; room: Room3D }

/** One building: slabs, rooms (floor tile + low walls) and beds, all instanced. */
function BuildingBlock({ b, mode, hot, caption, onHover, onOpen }: {
  b: PlacedBuilding; mode: ViewMode; hot: boolean; caption: string; onHover: (on: boolean) => void; onOpen: Props['onOpen']
}) {
  const { tiles, walls, beds } = useMemo(() => {
    const tiles: Inst[] = []
    const walls: Inst[] = []
    const beds: Inst[] = []
    b.model.floors.forEach((f, i) => {
      const y = i * STEP
      for (const r of f.rooms) {
        // Light floor so the colored beds read; shift mode tints the floor by the room's shift, repair is red.
        const tile = r.state === 'repair' ? colors.alarm : mode === 'shift' ? roomLook(r, mode).fill : OCCUPANCY_TILE[r.state]
        tiles.push({ pos: [r.x, y + 0.006, r.z], scale: [ROOM_W - 0.02, 0.012, ROOM_D - 0.02], color: tile, room: r })
        const outer = r.side === 'top' ? -1 : 1
        const wall = (x: number, z: number, sx: number, sz: number) =>
          walls.push({ pos: [r.x + x, y + WALL_H / 2, r.z + z], scale: [sx, WALL_H, sz], color: colors.white, room: r })
        wall(-ROOM_W / 2 + WALL_T / 2, 0, WALL_T, ROOM_D)
        wall(ROOM_W / 2 - WALL_T / 2, 0, WALL_T, ROOM_D)
        wall(0, outer * (ROOM_D / 2 - WALL_T / 2), ROOM_W, WALL_T)
        wall(0, -outer * (ROOM_D / 2 - WALL_T / 2), ROOM_W, WALL_T * 0.6)
        for (const s of roomFurniture(r.room, r.side).beds) {
          const look = lookInRoom(s.bed, r)
          // Free and out-of-service beds stand taller: they are what the commandant looks for from afar.
          const tall = look === 'free' || look === 'repair' || look === 'broken'
          beds.push({ pos: [r.x + s.x, y + (tall ? 0.08 : 0.05), r.z + s.z], scale: [s.w, tall ? 0.13 : 0.07, s.l], color: BED_STATUS[look], room: r })
        }
      }
    })
    return { tiles, walls, beds }
  }, [b.model, mode])

  const w = b.model.width + 0.14
  const d = b.model.depth + 0.14
  const floors = b.model.floors.length
  const topY = Math.max(0, floors - 1) * STEP + WALL_H
  const click = (list: Inst[]) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 4) return
    const r = e.instanceId != null ? list[e.instanceId]?.room : undefined
    onOpen(b.id, r?.room.id)
  }
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    onHover(true)
  }

  return (
    <group position={[b.x, 0, b.z]} onPointerOver={over} onPointerOut={() => onHover(false)}>
      {b.model.floors.map((f, i) => (
        <mesh key={f.id} geometry={BOX} position={[0, i * STEP - SLAB / 2, 0]} scale={[w, SLAB, d]} castShadow receiveShadow onClick={click([])}>
          <meshStandardMaterial color={colors.gray400} roughness={0.8} />
        </mesh>
      ))}
      <Instanced list={tiles} onClick={click(tiles)} />
      <Instanced list={walls} onClick={click(walls)} shadow />
      <Instanced list={beds} onClick={click(beds)} shadow />
      {hot && (
        <Line
          points={[[-w / 2, -SLAB - 0.005, -d / 2], [w / 2, -SLAB - 0.005, -d / 2], [w / 2, -SLAB - 0.005, d / 2], [-w / 2, -SLAB - 0.005, d / 2], [-w / 2, -SLAB - 0.005, -d / 2]]}
          color={colors.accent}
          lineWidth={3}
        />
      )}
      <Suspense fallback={null}>
        <group position={[0, topY + 0.45, -d / 2]}>
          <Text font={onestUrl} fontSize={0.55} anchorX="center" anchorY="bottom" color={hot ? colors.accent : colors.black} outlineWidth={0.03} outlineColor={colors.white}>
            {b.code}
          </Text>
          <Text font={onestUrl} fontSize={0.26} anchorX="center" anchorY="top" position={[0, -0.04, 0]} color={colors.gray} outlineWidth={0.02} outlineColor={colors.white}>
            {caption}
          </Text>
        </group>
      </Suspense>
    </group>
  )
}

function Instanced({ list, onClick, shadow = false }: { list: Inst[]; onClick: (e: ThreeEvent<MouseEvent>) => void; shadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new THREE.Object3D()
    const c = new THREE.Color()
    list.forEach((it, i) => {
      o.position.set(...it.pos)
      o.scale.set(...it.scale)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.set(it.color))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [list])
  if (!list.length) return null
  return (
    <instancedMesh key={list.length} ref={ref} args={[BOX, undefined, list.length]} castShadow={shadow} receiveShadow onClick={onClick}>
      <meshStandardMaterial roughness={0.85} />
    </instancedMesh>
  )
}
