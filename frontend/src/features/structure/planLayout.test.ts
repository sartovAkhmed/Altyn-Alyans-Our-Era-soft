import { describe, expect, it } from 'vitest'
import { dropPosition, GRID, layoutRooms, overlaps, ROOM_W, STEP } from './planLayout'

describe('floor plan layout', () => {
  it('alternates sides and keeps saved positions', () => {
    const p = layoutRooms([
      { id: 1, code: 'П1-201', plan_x: null, plan_side: null },
      { id: 2, code: 'П1-202', plan_x: null, plan_side: null },
      { id: 3, code: 'П1-203', plan_x: 2, plan_side: 'bottom' },
    ])
    expect(p.map((r) => r.side)).toEqual(['top', 'bottom', 'bottom'])
    expect(p[0].x).toBe(0)
    expect(p[2].x).toBe(2 * STEP)
  })
  it('drop snaps to grid and flips side across corridor', () => {
    expect(dropPosition({ x: 0, side: 'top' }, STEP * 0.6, 10)).toEqual({ x: STEP, side: 'top' })
    expect(dropPosition({ x: 100, side: 'top' }, 0, 120).side).toBe('bottom')
    expect(dropPosition({ x: 100, side: 'bottom' }, -500, -120)).toEqual({ x: 0, side: 'top' })
    expect(GRID).toBeGreaterThan(0)
  })
  it('detects overlap on the same side only', () => {
    const placed = [{ id: 1, x: 0, side: 'top' as const }]
    expect(overlaps(placed, 2, ROOM_W - 10, 'top')).toBe(true)
    expect(overlaps(placed, 2, ROOM_W - 10, 'bottom')).toBe(false)
  })
})
