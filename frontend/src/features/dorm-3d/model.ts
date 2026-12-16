// Pure 3D model of a building: floor maps → positioned rooms with aggregated state. No React, no three.js.
// Room positions reuse the floor-map layout (corridor with rooms on both sides), so 3D matches the flat plan.
import { bedColors, colors } from '@/brand/tokens'
import type { FloorMap, MapBed, MapRoom } from '@/features/housing-shared'
import { computeLayout, type Side } from '@/features/floor-map/layout'

export type RoomState = 'free' | 'partial' | 'full' | 'guest' | 'repair'
export type ViewMode = 'occupancy' | 'shift'

// Scene units (1 unit ≈ 3 m, one room width). Rooms share walls like a real floor plan.
export const ROOM_W = 1
export const ROOM_D = 1.2
export const ROOM_H = 0.34 // wall height (cutaway, no ceiling)
export const WALL = 0.03
export const GAP = 0
export const CORRIDOR = 0.42
export const SLAB = 0.07
export const FLOOR_STEP = 0.6
export const FLOOR_STEP_EXPLODED = 1.9

export type Room3D = {
  room: MapRoom
  floorId: number
  floorNumber: number
  side: Side
  /** Center of the room footprint in scene units (y is up). */
  x: number
  z: number
  state: RoomState
  busy: number
  capacity: number
}

export type Floor3D = {
  id: number
  number: number
  isFemale: boolean
  rooms: Room3D[]
  /** Footprint of the floor slab. */
  width: number
  depth: number
  beds: number
  busyBeds: number
  freeBeds: number
  repairBeds: number
}

export type Building3D = { floors: Floor3D[]; width: number; depth: number; beds: number; busyBeds: number; freeBeds: number; repairBeds: number; guestBeds: number }

const BUSY: MapBed['state'][] = ['occupied', 'partner_away', 'guest']

export function roomState(room: MapRoom): RoomState {
  const beds = room.beds
  if (room.status === 'repair' || (beds.length > 0 && beds.every((b) => b.state === 'repair'))) return 'repair'
  // A room with some beds out of service is still judged by the beds that work.
  const working = beds.filter((b) => b.state !== 'repair')
  if (working.length < beds.length) return roomState({ ...room, beds: working })
  if (beds.some((b) => b.state === 'guest')) return 'guest'
  const busy = beds.filter((b) => BUSY.includes(b.state)).length
  if (busy === 0) return 'free'
  return beds.some((b) => b.state === 'free') ? 'partial' : 'full'
}

export function buildModel(maps: FloorMap[]): Building3D {
  const sorted = [...maps].sort((a, b) => a.floor.number - b.floor.number)
  const layouts = sorted.map((m) => computeLayout(m.rooms))
  // One footprint for the whole building so floors stack neatly.
  const columns = Math.max(1, ...layouts.map((l) => l.columns))
  const width = columns * (ROOM_W + GAP) + GAP
  const depth = 2 * ROOM_D + CORRIDOR + 2 * GAP

  const floors: Floor3D[] = sorted.map((m, i) => {
    const layout = layouts[i]
    const rooms: Room3D[] = [...layout.top, ...layout.bottom].map((p) => {
      const x = -width / 2 + GAP + p.col * (ROOM_W + GAP) + ROOM_W / 2
      const z = p.side === 'top' ? -(CORRIDOR / 2 + ROOM_D / 2) : CORRIDOR / 2 + ROOM_D / 2
      const busy = p.room.beds.filter((b) => BUSY.includes(b.state)).length
      return { room: p.room, floorId: m.floor.id, floorNumber: m.floor.number, side: p.side, x, z, state: roomState(p.room), busy, capacity: p.room.beds.length }
    })
    const beds = rooms.flatMap((r) => r.room.beds)
    return {
      id: m.floor.id,
      number: m.floor.number,
      isFemale: m.floor.is_female,
      rooms,
      width,
      depth,
      beds: beds.length,
      busyBeds: beds.filter((b) => BUSY.includes(b.state)).length,
      freeBeds: beds.filter((b) => b.state === 'free').length,
      repairBeds: beds.filter((b) => b.state === 'repair').length,
    }
  })
  const all = floors.flatMap((f) => f.rooms.flatMap((r) => r.room.beds))
  return {
    floors,
    width,
    depth,
    beds: all.length,
    busyBeds: all.filter((b) => BUSY.includes(b.state)).length,
    freeBeds: all.filter((b) => b.state === 'free').length,
    repairBeds: all.filter((b) => b.state === 'repair').length,
    guestBeds: all.filter((b) => b.state === 'guest').length,
  }
}

/** Vertical position of a floor slab top. */
export function floorY(index: number, exploded: boolean): number {
  return index * (exploded ? FLOOR_STEP_EXPLODED : FLOOR_STEP)
}

export type RoomLook = { fill: string; edge: string; label: string }

/** Brand colors only: legend of SPEC 7 aggregated to a room. */
export function roomLook(r: Pick<Room3D, 'state' | 'room'>, mode: ViewMode): RoomLook {
  if (mode === 'shift') {
    if (r.state === 'repair') return { fill: colors.alarm, edge: colors.alarm, label: colors.white }
    if (r.room.shift === 'DAY') return { fill: colors.primary, edge: colors.primaryPress, label: colors.black }
    if (r.room.shift === 'NIGHT') return { fill: colors.darkGray, edge: colors.black, label: colors.white }
    return { fill: colors.bedFree, edge: colors.lightGray, label: colors.gray }
  }
  switch (r.state) {
    case 'full':
      return { fill: colors.darkGray, edge: colors.black, label: colors.white }
    case 'partial':
      return { fill: colors.primary, edge: colors.primaryPress, label: colors.black }
    case 'guest':
      return { fill: colors.white, edge: colors.accent, label: colors.black }
    case 'repair':
      return { fill: colors.alarm, edge: colors.alarm, label: colors.white }
    default:
      return { fill: colors.bedFree, edge: colors.lightGray, label: colors.gray }
  }
}

export const BED_FILL: Record<MapBed['state'], string> = {
  free: bedColors.free.fill,
  occupied: bedColors.occupied.fill,
  partner_away: bedColors.partnerAway.fill,
  guest: colors.accent,
  repair: bedColors.repair.fill,
}

/** Rect on the room floor, relative to the room center. `l` runs along z (bed length), `w` along x. */
export type Placed = { x: number; z: number; w: number; l: number }
export type BedSlot = Placed & { bed: MapBed; /** +1: headboard towards +z, -1: towards -z. */ head: 1 | -1 }
export type Furniture = { beds: BedSlot[]; nightstands: Placed[]; lockers: Placed[]; outer: 1 | -1 }

const BED_W = 0.27
const BED_L = 0.56
const NIGHTSTAND = 0.12
const LOCKER = { w: 0.13, l: 0.12 }

/**
 * Furniture like a real 2-person room: beds along the side walls with the headboard at the outer (window) wall,
 * a nightstand next to each headboard, lockers by the door. Rooms with more beds get beds side by side,
 * two rows when needed. Pure function — coordinates relative to the room center.
 */
export function roomFurniture(room: MapRoom, side: Side): Furniture {
  const outer: 1 | -1 = side === 'top' ? -1 : 1 // outer wall: away from the corridor
  const beds = [...room.beds].sort((a, b) => a.number - b.number)
  const n = beds.length
  const innerW = ROOM_W - 2 * WALL - 0.04
  const innerD = ROOM_D - 2 * WALL
  const cols = n <= 2 ? Math.max(1, n) : n <= 4 ? 2 : 3
  const rows = Math.max(1, Math.ceil(n / cols))
  const l = Math.min(BED_L, (innerD - 0.3) / rows - 0.03)
  const w = Math.min(BED_W, (innerW - (cols - 1) * 0.04 - (cols <= 2 ? NIGHTSTAND * 2 : 0)) / cols)
  const headZ = outer * (innerD / 2 - 0.01) // headboard touches the outer wall
  const slots: BedSlot[] = beds.map((bed, i) => {
    const c = i % cols
    const r = Math.floor(i / cols)
    let x: number
    if (cols === 1) x = -innerW / 2 + w / 2
    else if (cols === 2) x = c === 0 ? -innerW / 2 + w / 2 : innerW / 2 - w / 2
    else x = -innerW / 2 + w / 2 + c * ((innerW - w) / (cols - 1))
    const z = headZ - outer * (l / 2 + r * (l + 0.05))
    return { bed, x, z, w, l, head: outer }
  })
  const nightstands: Placed[] =
    cols <= 2 && rows === 1
      ? slots.map((b) => ({ x: b.x + (b.x < 0 ? 1 : -1) * (b.w / 2 + NIGHTSTAND / 2 + 0.01), z: headZ - outer * (NIGHTSTAND / 2 + 0.01), w: NIGHTSTAND, l: NIGHTSTAND }))
      : []
  // Lockers by the corridor wall, right of the door.
  const lockerZ = -outer * (innerD / 2 - LOCKER.l / 2 - 0.005)
  const lockerX = innerW / 2 - LOCKER.w / 2 - 0.02
  const lockers: Placed[] = n === 0 ? [] : Array.from({ length: Math.min(2, Math.max(1, Math.ceil(n / 2))) }, (_, i) => ({ x: lockerX - i * (LOCKER.w + 0.01), z: lockerZ, ...LOCKER }))
  return { beds: slots, nightstands, lockers, outer }
}

/** Status color of a bed: a plate on the floor under the bed, readable from far away. Free = «Норма». */
/** What a bed looks like in 3D: the server state, refined by booking and confirmation. */
export type BedLook = MapBed['state'] | 'booked' | 'pending' | 'broken'

export function bedLook(b: Pick<MapBed, 'state' | 'booked' | 'pending' | 'status'>): BedLook {
  if (b.status === 'broken') return 'broken'
  if (b.state === 'repair' || b.state === 'guest') return b.state
  if (b.pending) return 'pending'
  if (b.booked && b.state !== 'occupied') return 'booked'
  return b.state
}

/** Order of states in legends. */
export const BED_LOOKS: BedLook[] = ['free', 'booked', 'occupied', 'pending', 'partner_away', 'guest', 'repair', 'broken']

/** Look of a bed inside its room: a room under repair makes every bed «repair», a broken bed stays broken. */
export function lookInRoom(b: MapBed, room: Pick<Room3D, 'state'>): BedLook {
  const look = bedLook(b)
  return room.state === 'repair' && look !== 'broken' ? 'repair' : look
}

/** How many beds of the building are in each look (a bed in a room under repair counts as repair). */
export function countLooks(model: Building3D): Record<BedLook, number> {
  const n = Object.fromEntries(BED_LOOKS.map((k) => [k, 0])) as Record<BedLook, number>
  for (const f of model.floors)
    for (const r of f.rooms)
      for (const b of r.room.beds) n[lookInRoom(b, r)]++
  return n
}

/** Plate color under a bed, one brand color per look. */
export const BED_STATUS: Record<BedLook, string> = {
  free: colors.norm,
  booked: colors.lightGray,
  occupied: colors.darkGray,
  pending: colors.primarySoft,
  partner_away: colors.primary,
  guest: colors.accent,
  repair: colors.alarm,
  broken: colors.alarm,
}

/** Looks that get a floating marker above the bed, so they are seen from far away. */
export const MARKED_LOOKS: BedLook[] = ['free', 'repair', 'broken']

export type BedLocation = { room: Room3D; slot: BedSlot; floorIndex: number; position: [number, number, number] }

export type LookBed = { bed: MapBed; room: Room3D; position: [number, number, number] }

/** Every bed in this look, with its place in the scene: the legend lists them, the camera frames them. */
export function bedsInLook(model: Building3D, look: BedLook, exploded: boolean): LookBed[] {
  const out: LookBed[] = []
  model.floors.forEach((f, i) => {
    for (const room of f.rooms) {
      const hit = room.room.beds.filter((b) => lookInRoom(b, room) === look)
      if (!hit.length) continue
      const slots = roomFurniture(room.room, room.side).beds
      for (const b of hit) {
        const sl = slots.find((x) => x.bed.id === b.id)
        out.push({ bed: b, room, position: [room.x + (sl?.x ?? 0), floorY(i, exploded) + 0.1, room.z + (sl?.z ?? 0)] })
      }
    }
  })
  return out
}

/** Where a bed is in the scene (center of the mattress), for flying the camera to it. */
export function locateBed(model: Building3D, bedId: number, exploded: boolean): BedLocation | null {
  for (let i = 0; i < model.floors.length; i++) {
    for (const room of model.floors[i].rooms) {
      if (!room.room.beds.some((b) => b.id === bedId)) continue
      const slot = roomFurniture(room.room, room.side).beds.find((b) => b.bed.id === bedId)
      if (!slot) return null
      return { room, slot, floorIndex: i, position: [room.x + slot.x, floorY(i, exploded) + 0.1, room.z + slot.z] }
    }
  }
  return null
}

/** Short room label for the 3D roof: "П1-203" → "203". */
export function shortCode(code: string): string {
  const m = code.match(/\d+[A-Za-zА-Яа-я]?$/)
  return m ? m[0] : code
}
