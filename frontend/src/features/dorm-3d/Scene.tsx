// three.js scene of a building: stacked floors, rooms as blocks, beds inside the focused floor / selected room.
// Visual language from the brandbook: white field, modular grid with «+» marks, graphite slabs, warm gold accent.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { CameraControls, ContactShadows, Edges, Line, RoundedBox, Text } from '@react-three/drei'
import * as THREE from 'three'
import { colors } from '@/brand/tokens'
import onestUrl from '@/brand/fonts/Onest-VariableFont_wght.ttf?url'
import {
  BED_FILL,
  ROOM_D,
  ROOM_H,
  ROOM_W,
  SLAB,
  bedSlots,
  floorY,
  roomLook,
  shortCode,
  type Building3D,
  type Floor3D,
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
  floorLabel: (n: number, female: boolean) => string
  onSelectRoom: (room: Room3D | null) => void
  onHoverRoom: (room: Room3D | null) => void
}

export const DormScene = forwardRef<SceneHandle, Props>(function DormScene(props, ref) {
  const controls = useRef<CameraControls>(null)
  const { model, exploded, focusFloor } = props
  const floorIndex = focusFloor == null ? -1 : model.floors.findIndex((f) => f.id === focusFloor)

  // Camera framing: fit the whole building, or look almost top-down at one floor.
  const frame = useMemo(() => {
    const hw = model.width / 2 + 0.3
    const hd = model.depth / 2 + 0.5
    if (floorIndex >= 0) {
      const y = floorY(floorIndex, exploded)
      return { box: new THREE.Box3(new THREE.Vector3(-hw, y, -hd), new THREE.Vector3(hw, y + ROOM_H, hd)), azimuth: 0.06, polar: 0.62, zoom: 0.7 }
    }
    const top = floorY(Math.max(0, model.floors.length - 1), exploded) + ROOM_H
    return { box: new THREE.Box3(new THREE.Vector3(-hw, 0, -hd), new THREE.Vector3(hw, top, hd)), azimuth: 0.45, polar: 0.98, zoom: 0.78 }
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

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [8, 6, 9], fov: 32, near: 0.1, far: 400 }}
      onPointerMissed={() => props.onSelectRoom(null)}
    >
      <color attach="background" args={[colors.white]} />
      <hemisphereLight args={[colors.white, colors.gray100, 1.1]} />
      <directionalLight
        position={[model.width * 0.4, 12, model.width * 0.3]}
        intensity={1.5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-model.width}
        shadow-camera-right={model.width}
        shadow-camera-top={model.width}
        shadow-camera-bottom={-model.width}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-6, 4, -8]} intensity={0.35} color={colors.yellowSoft} />

      <BrandGrid size={Math.ceil(model.width * 1.6 + 6)} />
      <ContactShadows position={[0, -0.001, 0]} opacity={0.22} scale={model.width * 1.6} blur={2.4} far={6} />

      {model.floors.map((f, i) => (
        <FloorGroup
          key={f.id}
          floor={f}
          targetY={floorY(i, exploded)}
          ghost={floorIndex >= 0 && floorIndex !== i}
          detailed={floorIndex === i}
          {...props}
        />
      ))}

      <CameraControls
        ref={controls}
        makeDefault
        minDistance={2}
        maxDistance={Math.max(30, model.width * 3)}
        maxPolarAngle={Math.PI * 0.47}
        smoothTime={0.35}
      />
      <Framer apply={apply} frame={frame} />
    </Canvas>
  )
})

/** Runs inside the Canvas, after CameraControls is mounted: first framing is instant, later ones animate. */
function Framer({ apply, frame }: { apply: (smooth: boolean) => void; frame: unknown }) {
  const first = useRef(true)
  useEffect(() => {
    apply(!first.current)
    first.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame])
  return null
}

/** Brand modular grid: thin light lines, orange «+» marks every 4 cells. */
function BrandGrid({ size }: { size: number }) {
  const half = Math.ceil(size / 2)
  const lines = useMemo(() => {
    const pts: number[] = []
    for (let i = -half; i <= half; i++) {
      pts.push(i, 0, -half, i, 0, half, -half, 0, i, half, 0, i)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [half])
  const crosses = useMemo(() => {
    const pts: number[] = []
    const s = 0.14
    for (let x = -half; x <= half; x += 4)
      for (let z = -half; z <= half; z += 4) pts.push(x - s, 0, z, x + s, 0, z, x, 0, z - s, x, 0, z + s)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [half])
  return (
    <group position={[0, -0.002, 0]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow position={[0, -0.001, 0]}>
        <planeGeometry args={[half * 2, half * 2]} />
        <shadowMaterial opacity={0.08} />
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

type FloorProps = Props & { floor: Floor3D; targetY: number; ghost: boolean; detailed: boolean }

function FloorGroup({ floor, targetY, ghost, detailed, ...p }: FloorProps) {
  const group = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    const g = group.current
    if (g) g.position.y = THREE.MathUtils.damp(g.position.y, targetY, 6, dt)
  })
  const w = floor.width
  const d = floor.depth

  if (ghost) {
    const hw = w / 2
    const hd = d / 2
    return (
      <group ref={group} position={[0, targetY, 0]}>
        <Line
          points={[[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd], [-hw, 0, -hd]]}
          color={colors.lightGray}
          lineWidth={1}
          dashed
          dashSize={0.12}
          gapSize={0.08}
        />
        <mesh rotation-x={-Math.PI / 2}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial color={colors.gray100} transparent opacity={0.35} depthWrite={false} />
        </mesh>
      </group>
    )
  }

  return (
    <group ref={group} position={[0, targetY, 0]}>
      {/* Graphite slab */}
      <mesh position={[0, -SLAB / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w + 0.12, SLAB, d + 0.12]} />
        <meshStandardMaterial color={colors.darkGray} roughness={0.85} />
      </mesh>
      {/* Corridor */}
      <mesh position={[0, 0.002, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[w - 0.1, 0.3]} />
        <meshStandardMaterial color={colors.gray300} roughness={1} />
      </mesh>
      <Text
        font={onestUrl}
        position={[-w / 2 - 0.12, 0.02, d / 2 + 0.22]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.2}
        anchorX="left"
        anchorY="middle"
        letterSpacing={0.06}
        color={floor.isFemale ? colors.orange : colors.gray}
      >
        {p.floorLabel(floor.number, floor.isFemale).toUpperCase()}
      </Text>
      {floor.rooms.map((r) => (
        <RoomMesh key={r.room.id} r={r} detailed={detailed || p.selectedRoom === r.room.id} {...p} />
      ))}
    </group>
  )
}

function RoomMesh({ r, detailed, mode, selectedRoom, onSelectRoom, onHoverRoom }: Props & { r: Room3D; detailed: boolean }) {
  const [hover, setHover] = useState(false)
  const selected = selectedRoom === r.room.id
  const look = roomLook(r, mode)
  const lift = useRef<THREE.Group>(null)
  const targetLift = selected ? 0.14 : hover ? 0.05 : 0
  useFrame((_, dt) => {
    if (lift.current) lift.current.position.y = THREE.MathUtils.damp(lift.current.position.y, targetLift, 10, dt)
  })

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

  const edge = selected ? colors.black : hover ? colors.orange : look.edge
  const label = shortCode(r.room.code)

  if (detailed) {
    // Open glass box with beds inside.
    const h = ROOM_H * 0.9
    return (
      <group position={[r.x, 0, r.z]}>
        <group ref={lift}>
          <mesh position={[0, 0.02, 0]} receiveShadow onClick={click} onPointerOver={over} onPointerOut={out}>
            <boxGeometry args={[ROOM_W, 0.04, ROOM_D]} />
            <meshStandardMaterial color={selected ? colors.yellowSoft : colors.gray100} roughness={0.9} />
          </mesh>
          <mesh position={[0, h / 2, 0]} onClick={click} onPointerOver={over} onPointerOut={out}>
            <boxGeometry args={[ROOM_W, h, ROOM_D]} />
            <meshPhysicalMaterial
              color={selected ? colors.orange : r.state === 'repair' ? colors.alarm : colors.white}
              transparent
              opacity={selected ? 0.16 : 0.1}
              roughness={0.15}
              depthWrite={false}
            />
            <Edges color={selected ? colors.orange : edge} lineWidth={selected ? 2 : 1} />
          </mesh>
          {bedSlots(r.room).map((s) => (
            <group key={s.bed.id} position={[s.x, 0.04, s.z]}>
              <RoundedBox args={[s.w, 0.1, s.d]} radius={0.02} smoothness={3} position={[0, 0.05, 0]} castShadow>
                <meshStandardMaterial color={BED_FILL[s.bed.state]} roughness={0.7} />
              </RoundedBox>
              {s.bed.state !== 'repair' && (
                <mesh position={[0, 0.115, -s.d / 2 + Math.min(0.08, s.d * 0.2)]} castShadow>
                  <boxGeometry args={[s.w * 0.7, 0.03, Math.min(0.1, s.d * 0.28)]} />
                  <meshStandardMaterial color={colors.white} roughness={0.8} />
                </mesh>
              )}
              {s.bed.stay?.status === 'proposed' && (
                <Edges scale={1.02} color={colors.orange} />
              )}
            </group>
          ))}
          <Text
            font={onestUrl}
            position={[0, h + 0.01, ROOM_D / 2 - 0.05]}
            rotation={[-Math.PI / 2, 0, 0]}
            fontSize={0.13}
            anchorX="center"
            anchorY="bottom"
            color={selected ? colors.orange : colors.darkGray}
          >
            {label}
          </Text>
        </group>
      </group>
    )
  }

  // Architectural maquette: white walls, state color on the roof cap. Selected room glows in brand gold.
  const roof = selected ? colors.orange : look.fill
  const CAP = 0.06
  return (
    <group position={[r.x, 0, r.z]}>
      <group ref={lift} onClick={click} onPointerOver={over} onPointerOut={out}>
        <RoundedBox args={[ROOM_W, ROOM_H - CAP, ROOM_D]} radius={0.02} smoothness={2} position={[0, (ROOM_H - CAP) / 2, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            color={selected ? colors.yellow : r.state === 'repair' ? colors.alarm : colors.white}
            roughness={selected ? 0.3 : 0.75}
            metalness={selected ? 0.2 : 0}
            emissive={selected ? colors.orange : colors.black}
            emissiveIntensity={selected ? 0.18 : 0}
          />
          {(hover || selected) && <Edges color={edge} lineWidth={selected ? 2 : 1.4} />}
        </RoundedBox>
        <RoundedBox args={[ROOM_W, CAP, ROOM_D]} radius={0.02} smoothness={2} position={[0, ROOM_H - CAP / 2, 0]} castShadow>
          <meshStandardMaterial color={roof} roughness={0.55} metalness={selected ? 0.25 : 0} />
          {r.state === 'guest' && !selected && <Edges color={colors.orange} lineWidth={1.4} />}
        </RoundedBox>
        <Text
          font={onestUrl}
          position={[0, ROOM_H + 0.003, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          fontSize={0.2}
          anchorX="center"
          anchorY="middle"
          color={selected ? colors.black : look.label}
        >
          {label}
        </Text>
      </group>
    </group>
  )
}
