import { describe, expect, test } from 'vitest'
import type { FloorMap, MapBed, MapRoom } from '@/features/housing-shared'
import { bedLook, buildModel, locateBed, roomFurniture, roomState, shortCode, ROOM_D, ROOM_W } from './model'

const bed = (id: number, state: MapBed['state']): MapBed => ({ id, code: `B${id}`, number: id, state, is_assigned: false, partners: [], stay: null, next_stay: null })
const room = (id: number, code: string, beds: MapBed[], status: MapRoom['status'] = 'active'): MapRoom => ({
  id,
  code,
  capacity: beds.length,
  status,
  plan_x: null,
  plan_y: null,
  plan_side: null,
  shift: null,
  beds,
})
const floor = (id: number, number: number, rooms: MapRoom[]): FloorMap => ({
  floor: { id, number, is_female: false, building: { id: 1, code: 'X', camp_id: 1 } },
  date: '2026-12-09',
  rooms,
})

describe('roomState', () => {
  test('aggregates bed states', () => {
    expect(roomState(room(1, '101', [bed(1, 'free'), bed(2, 'free')]))).toBe('free')
    expect(roomState(room(1, '101', [bed(1, 'occupied'), bed(2, 'free')]))).toBe('partial')
    expect(roomState(room(1, '101', [bed(1, 'occupied'), bed(2, 'partner_away')]))).toBe('full')
    expect(roomState(room(1, '101', [bed(1, 'guest'), bed(2, 'free')]))).toBe('guest')
    expect(roomState(room(1, '101', [bed(1, 'occupied')], 'repair'))).toBe('repair')
  })
})

describe('buildModel', () => {
  const model = buildModel([
    floor(20, 2, [room(3, 'A-201', [bed(5, 'free')])]),
    floor(10, 1, [room(1, 'A-101', [bed(1, 'occupied'), bed(2, 'free')]), room(2, 'A-102', [bed(3, 'repair'), bed(4, 'guest')])]),
  ])

  test('floors are sorted bottom-up and share one footprint', () => {
    expect(model.floors.map((f) => f.number)).toEqual([1, 2])
    expect(model.floors[0].width).toBe(model.floors[1].width)
  })

  test('counts beds for the building and per floor', () => {
    expect(model.beds).toBe(5)
    expect(model.busyBeds).toBe(2)
    expect(model.freeBeds).toBe(2)
    expect(model.repairBeds).toBe(1)
    expect(model.guestBeds).toBe(1)
    expect(model.floors[0].busyBeds).toBe(2)
  })

  test('odd rooms on one side of the corridor, even on the other (same as the flat plan)', () => {
    const [r101, r102] = model.floors[0].rooms
    expect(r101.room.code).toBe('A-101')
    expect(Math.sign(r101.z)).toBe(-Math.sign(r102.z))
  })
})

describe('roomFurniture', () => {
  test('beds stay inside the room, headboards at the outer wall, away from the corridor', () => {
    for (const side of ['top', 'bottom'] as const) {
      for (const n of [1, 2, 3, 4, 6]) {
        const f = roomFurniture(room(1, '101', Array.from({ length: n }, (_, i) => bed(i + 1, 'free'))), side)
        expect(f.beds).toHaveLength(n)
        expect(f.outer).toBe(side === 'top' ? -1 : 1)
        for (const s of [...f.beds, ...f.nightstands, ...f.lockers]) {
          expect(Math.abs(s.x) + s.w / 2).toBeLessThanOrEqual(ROOM_W / 2)
          expect(Math.abs(s.z) + s.l / 2).toBeLessThanOrEqual(ROOM_D / 2)
        }
        expect(Math.sign(f.beds[0].z)).toBe(f.outer)
      }
    }
  })

  test('two beds along opposite side walls with a nightstand each', () => {
    const f = roomFurniture(room(1, '101', [bed(1, 'free'), bed(2, 'free')]), 'bottom')
    expect(f.beds[0].x).toBeLessThan(0)
    expect(f.beds[1].x).toBeGreaterThan(0)
    expect(f.nightstands).toHaveLength(2)
  })
})

test('shortCode keeps the room number', () => {
  expect(shortCode('П1-203')).toBe('203')
  expect(shortCode('Л2-12A')).toBe('12A')
})

test('locateBed finds the bed inside its room on its floor', () => {
  const model = buildModel([
    floor(10, 1, [room(1, 'A-101', [bed(1, 'occupied'), bed(2, 'free')])]),
    floor(20, 2, [room(3, 'A-201', [bed(5, 'free'), bed(6, 'free')])]),
  ])
  const loc = locateBed(model, 6, false)!
  expect(loc.floorIndex).toBe(1)
  expect(loc.room.room.code).toBe('A-201')
  expect(Math.abs(loc.position[0] - loc.room.x)).toBeLessThan(ROOM_W / 2)
  expect(Math.abs(loc.position[2] - loc.room.z)).toBeLessThan(ROOM_D / 2)
  expect(locateBed(model, 999, false)).toBeNull()
})

describe('bedLook', () => {
  it('shows booking and pending confirmation on top of the server state', () => {
    expect(bedLook({ state: 'free', booked: true })).toBe('booked')
    expect(bedLook({ state: 'partner_away', booked: true })).toBe('booked')
    expect(bedLook({ state: 'occupied', pending: true })).toBe('pending')
    expect(bedLook({ state: 'occupied', booked: true })).toBe('occupied')
    expect(bedLook({ state: 'guest', pending: true })).toBe('guest')
    expect(bedLook({ state: 'repair', booked: true })).toBe('repair')
    expect(bedLook({ state: 'free' })).toBe('free')
  })
})
