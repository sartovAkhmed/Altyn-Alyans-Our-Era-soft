import type { MapRoom } from '@/features/housing-shared'
import { bedColumns, computeLayout, roomNumber } from './layout'

const room = (id: number, code: string, extra: Partial<MapRoom> = {}): MapRoom => ({
  id,
  code,
  capacity: 2,
  status: 'active',
  plan_x: null,
  plan_y: null,
  plan_side: null,
  shift: null,
  beds: [],
  ...extra,
})

describe('roomNumber', () => {
  it('takes the last number of the code', () => {
    expect(roomNumber('П1-201')).toBe(201)
    expect(roomNumber('Л2-12A')).toBe(12)
    expect(roomNumber('Склад')).toBe(Number.MAX_SAFE_INTEGER)
  })
})

describe('computeLayout', () => {
  it('auto layout: odd rooms on top, even on the bottom, ordered by number', () => {
    const l = computeLayout([room(4, 'П1-204'), room(1, 'П1-201'), room(2, 'П1-202'), room(3, 'П1-203'), room(10, 'П1-210')])
    expect(l.top.map((p) => p.room.code)).toEqual(['П1-201', 'П1-203'])
    expect(l.bottom.map((p) => p.room.code)).toEqual(['П1-202', 'П1-204', 'П1-210'])
    expect(l.top.map((p) => p.col)).toEqual([0, 1])
    expect(l.bottom.map((p) => p.col)).toEqual([0, 1, 2])
    expect(l.columns).toBe(3)
  })

  it('splits in halves when all numbers share parity', () => {
    const l = computeLayout([room(1, 'A-2'), room(2, 'A-4'), room(3, 'A-6')])
    expect(l.top.map((p) => p.room.code)).toEqual(['A-2', 'A-4'])
    expect(l.bottom.map((p) => p.room.code)).toEqual(['A-6'])
  })

  it('keeps saved positions (plan_x, plan_side) and resolves collisions', () => {
    const l = computeLayout([
      room(1, 'П1-201', { plan_x: 3, plan_side: 'bottom' }),
      room(2, 'П1-202', { plan_x: 3, plan_side: 'bottom' }),
      room(3, 'П1-203', { plan_x: 0, plan_y: 0 }),
    ])
    expect(l.bottom.map((p) => [p.room.code, p.col])).toEqual([
      ['П1-201', 3],
      ['П1-202', 4],
    ])
    expect(l.top.map((p) => [p.room.code, p.col])).toEqual([['П1-203', 0]])
    expect(l.columns).toBe(5)
  })

  it('auto rooms fill columns not taken by saved ones', () => {
    const l = computeLayout([room(1, 'X-101', { plan_x: 0, plan_side: 'top' }), room(2, 'X-102'), room(3, 'X-103')])
    expect(l.top.map((p) => [p.room.code, p.col])).toEqual([
      ['X-101', 0],
      ['X-103', 1],
    ])
    expect(l.bottom.map((p) => [p.room.code, p.col])).toEqual([['X-102', 0]])
  })

  it('empty floor', () => {
    expect(computeLayout([])).toEqual({ top: [], bottom: [], columns: 0 })
  })
})

test('bedColumns', () => {
  expect(bedColumns(1)).toBe(1)
  expect(bedColumns(2)).toBe(2)
  expect(bedColumns(4)).toBe(2)
  expect(bedColumns(6)).toBe(3)
})
