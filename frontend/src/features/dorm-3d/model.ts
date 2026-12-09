// Pure 3D model of a building: floor maps → positioned rooms with aggregated state. No React, no three.js.
// Room positions reuse the floor-map layout (corridor with rooms on both sides), so 3D matches the flat plan.
import { bedColors, colors } from '@/brand/tokens'
import type { FloorMap, MapBed, MapRoom } from '@/features/housing-shared'
import { bedColumns, computeLayout, type Side } from '@/features/floor-map/layout'

export type RoomState = 'free' | 'partial' | 'full' | 'guest' | 'repair'
export type ViewMode = 'occupancy' | 'shift'

// Scene units (1 unit ≈ one room width).
export const ROOM_W = 1
export const ROOM_D = 0.78
export const ROOM_H = 0.4
export const GAP = 0.08
export const CORRIDOR = 0.46
export const SLAB = 0.06
export const FLOOR_STEP = 0.62
export const FLOOR_STEP_EXPLODED = 1.5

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
    if (r.room.shift === 'DAY') return { fill: colors.yellow, edge: colors.yellowPress, label: colors.black }
    if (r.room.shift === 'NIGHT') return { fill: colors.darkGray, edge: colors.black, label: colors.white }
    return { fill: colors.bedFree, edge: colors.lightGray, label: colors.gray }
  }
  switch (r.state) {
    case 'full':
      return { fill: colors.darkGray, edge: colors.black, label: colors.white }
    case 'partial':
      return { fill: colors.yellow, edge: colors.yellowPress, label: colors.black }
    case 'guest':
      return { fill: colors.white, edge: colors.orange, label: colors.black }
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
  guest: colors.orange,
  repair: bedColors.repair.fill,
}

export type BedSlot = { bed: MapBed; x: number; z: number; w: number; d: number }

/** Beds laid out inside a room footprint (same grid as the flat plan). Coordinates are relative to the room center. */
export function bedSlots(room: MapRoom): BedSlot[] {
  const beds = [...room.beds].sort((a, b) => a.number - b.number)
  const cols = bedColumns(beds.length)
  const rows = Math.max(1, Math.ceil(beds.length / cols))
  const pad = 0.1
  const g = 0.06
  const cellW = (ROOM_W - 2 * pad - (cols - 1) * g) / cols
  const cellD = (ROOM_D - 2 * pad - (rows - 1) * g) / rows
  // A bed keeps bed-like proportions even in a single room.
  const w = Math.min(cellW, 0.34)
  const d = Math.min(cellD, 0.56)
  return beds.map((bed, i) => {
    const c = i % cols
    const r = Math.floor(i / cols)
    return { bed, w, d, x: -ROOM_W / 2 + pad + c * (cellW + g) + cellW / 2, z: -ROOM_D / 2 + pad + r * (cellD + g) + cellD / 2 }
  })
}

/** Short room label for the 3D roof: "П1-203" → "203". */
export function shortCode(code: string): string {
  const m = code.match(/\d+[A-Za-zА-Яа-я]?$/)
  return m ? m[0] : code
}
