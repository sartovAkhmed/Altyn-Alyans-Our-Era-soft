// Pure layout of a floor "like a cinema": a corridor with rooms on both sides (SPEC 5, Q48).
import type { MapRoom } from '@/features/housing-shared'

export type Side = 'top' | 'bottom'
export type PlacedRoom = { room: MapRoom; side: Side; col: number }
export type FloorLayout = { top: PlacedRoom[]; bottom: PlacedRoom[]; columns: number }

/** Last number in a room code: "П1-201" → 201, "Л2-12A" → 12. Rooms without digits sort last. */
export function roomNumber(code: string): number {
  const all = code.match(/\d+/g)
  return all ? Number(all[all.length - 1]) : Number.MAX_SAFE_INTEGER
}

export function compareRooms(a: MapRoom, b: MapRoom): number {
  return roomNumber(a.code) - roomNumber(b.code) || a.code.localeCompare(b.code)
}

function plannedSide(r: MapRoom): Side | null {
  if (r.plan_side === 'top' || r.plan_side === 'bottom') return r.plan_side
  if (r.plan_y != null) return r.plan_y > 0 ? 'bottom' : 'top'
  return null
}

/**
 * Rooms with a saved position (plan_x = column, plan_side/plan_y = side) keep it.
 * The rest are laid out automatically by number: odd numbers on top, even on the bottom
 * (if all numbers share parity — first half on top, second half on the bottom).
 */
export function computeLayout(rooms: MapRoom[]): FloorLayout {
  const sorted = [...rooms].sort(compareRooms)
  const taken: Record<Side, Set<number>> = { top: new Set(), bottom: new Set() }
  const placed: PlacedRoom[] = []

  const free = (side: Side, from: number) => {
    let c = Math.max(0, from)
    while (taken[side].has(c)) c++
    taken[side].add(c)
    return c
  }

  const manual = sorted.filter((r) => r.plan_x != null)
  const auto = sorted.filter((r) => r.plan_x == null)

  for (const r of manual) {
    const side = plannedSide(r) ?? 'top'
    placed.push({ room: r, side, col: free(side, r.plan_x ?? 0) })
  }

  const odd = auto.filter((r) => roomNumber(r.code) % 2 === 1)
  const even = auto.filter((r) => roomNumber(r.code) % 2 !== 1)
  let topAuto = odd
  let bottomAuto = even
  const allOdd = sorted.every((r) => roomNumber(r.code) % 2 === 1)
  const allEven = sorted.every((r) => roomNumber(r.code) % 2 !== 1)
  if (auto.length > 1 && (allOdd || allEven)) {
    const half = Math.ceil(auto.length / 2)
    topAuto = auto.slice(0, half)
    bottomAuto = auto.slice(half)
  }
  for (const r of topAuto) placed.push({ room: r, side: 'top', col: free('top', 0) })
  for (const r of bottomAuto) placed.push({ room: r, side: 'bottom', col: free('bottom', 0) })

  const byCol = (a: PlacedRoom, b: PlacedRoom) => a.col - b.col
  const top = placed.filter((p) => p.side === 'top').sort(byCol)
  const bottom = placed.filter((p) => p.side === 'bottom').sort(byCol)
  const columns = placed.reduce((m, p) => Math.max(m, p.col + 1), 0)
  return { top, bottom, columns }
}

/** Beds per row inside a room square. */
export function bedColumns(capacity: number): number {
  if (capacity <= 2) return Math.max(1, capacity)
  if (capacity <= 4) return 2
  return 3
}
