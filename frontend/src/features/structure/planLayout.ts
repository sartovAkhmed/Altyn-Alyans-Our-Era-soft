import type { Room } from './api'

export const ROOM_W = 96
export const ROOM_H = 72
export const CORRIDOR_H = 44
export const GRID = 16
/** One plan column = room width + gap. `plan_x` is stored as a column index (shared with the floor map). */
export const STEP = ROOM_W + GRID

export type PlacedRoom = { id: number; x: number; side: 'top' | 'bottom' }

/** Auto layout (Q48): rooms by code, alternating sides of the corridor; saved positions win. */
export function layoutRooms(rooms: Pick<Room, 'id' | 'code' | 'plan_x' | 'plan_side'>[]): PlacedRoom[] {
  const sorted = [...rooms].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  const next = { top: 0, bottom: 0 }
  return sorted.map((r, i) => {
    const auto: 'top' | 'bottom' = i % 2 === 0 ? 'top' : 'bottom'
    const side: 'top' | 'bottom' = r.plan_side === 'top' || r.plan_side === 'bottom' ? r.plan_side : auto
    const x = r.plan_x != null ? r.plan_x * STEP : next[side]
    next[side] = Math.max(next[side], x + ROOM_W + GRID)
    return { id: r.id, x, side }
  })
}

/** New position after dragging by (dx, dy): snapped to the grid, side flips when crossing the corridor. */
export function dropPosition(start: { x: number; side: 'top' | 'bottom' }, dx: number, dy: number): { x: number; side: 'top' | 'bottom' } {
  const half = (ROOM_H + CORRIDOR_H) / 2
  let side = start.side
  if (start.side === 'top' && dy > half) side = 'bottom'
  else if (start.side === 'bottom' && dy < -half) side = 'top'
  const x = Math.max(0, Math.round((start.x + dx) / STEP) * STEP)
  return { x, side }
}

/** Does another room on the same side overlap the interval? */
export function overlaps(placed: PlacedRoom[], id: number, x: number, side: 'top' | 'bottom'): boolean {
  return placed.some((p) => p.id !== id && p.side === side && Math.abs(p.x - x) < ROOM_W)
}
