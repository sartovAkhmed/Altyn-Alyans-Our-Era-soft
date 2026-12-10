import { describe, expect, test } from 'vitest'
import type { FloorMap, MapBed, MapRoom, MapStay, Person } from '@/features/housing-shared'
import { bedLook, buildModel, countLooks, lookInRoom, roomState } from './model'
import {
  bedStatusChecks,
  bedsRemovedBy,
  blocked,
  capacityChecks,
  deleteBedChecks,
  deleteFloorChecks,
  deleteRoomChecks,
  femaleChecks,
  floorNumberChecks,
  roomCodeChecks,
  roomRepairChecks,
} from './editRules'

const person = (id: number, sex: 'M' | 'F' = 'M'): Person => ({
  type: 'employee', id, tab_number: String(id), external_id: null, full_name: `P${id}`, sex, department: null, position: null,
  category: null, shift: 'DAY', rotation_group: null, camp_id: 1, organization: null,
})
const stay = (p: Person): MapStay => ({ id: p.id, status: 'confirmed', date_from: '2026-12-01', date_to: '2026-12-20', person: p })
const bed = (id: number, o: Partial<MapBed> = {}): MapBed => ({
  id, code: `X-101-${id}`, number: id, state: 'free', is_assigned: false, partners: [], stay: null, next_stay: null, ...o,
})
const room = (id: number, code: string, beds: MapBed[], status: MapRoom['status'] = 'active'): MapRoom => ({
  id, code, capacity: beds.length, status, plan_x: null, plan_y: null, plan_side: null, shift: null, beds,
})
const floor = (id: number, number: number, rooms: MapRoom[], female = false): FloorMap => ({
  floor: { id, number, is_female: female, building: { id: 1, code: 'X', camp_id: 1 } }, date: '2026-12-10', rooms,
})

const man = person(1)
const woman = person(2, 'F')
const model = buildModel([
  floor(10, 1, [
    room(1, 'X-101', [bed(1, { state: 'occupied', stay: stay(man) }), bed(2), bed(3, { booked: true, next_stay: stay(person(3)) })]),
    room(2, 'X-102', [bed(4), bed(5, { state: 'repair', status: 'broken' })]),
  ]),
  floor(20, 2, [room(3, 'X-201', [bed(6, { state: 'occupied', stay: stay(woman) })])], true),
  floor(30, 3, []),
])
const [f1, f2, f3] = model.floors
const r101 = f1.rooms.find((r) => r.room.code === 'X-101')!
const r102 = f1.rooms.find((r) => r.room.code === 'X-102')!

describe('broken and repair beds (H5)', () => {
  test('a broken bed has its own look and is counted apart from repair', () => {
    expect(bedLook({ state: 'repair', status: 'broken' })).toBe('broken')
    expect(bedLook({ state: 'repair', status: 'repair' })).toBe('repair')
    expect(lookInRoom(bed(9, { state: 'repair', status: 'broken' }), { state: 'repair' })).toBe('broken')
    expect(lookInRoom(bed(9), { state: 'repair' })).toBe('repair')
    const n = countLooks(model)
    expect([n.broken, n.repair, n.free]).toEqual([1, 0, 2])
  })

  test('a room with one broken bed is judged by its working beds', () => {
    expect(r102.state).toBe('free')
    expect(roomState(room(9, 'Y', [bed(1, { state: 'repair', status: 'broken' })]))).toBe('repair')
  })

  test('test_h5_bed_out_of_service_warns_about_residents', () => {
    const c = bedStatusChecks(r101.room.beds[0], 'repair')
    expect(c.map((x) => [x.tone, x.rule, x.key])).toEqual([['ok', 'H5', 'bedRepair'], ['warn', 'H5', 'peopleToDecisions']])
    expect(c[1].params).toMatchObject({ n: 1, names: 'P1' })
    expect(bedStatusChecks(r102.room.beds[1], 'active')[0].key).toBe('bedBack')
    expect(blocked(bedStatusChecks(r102.room.beds[1], 'broken'))).toBe(true) // already broken
  })

  test('test_h5_room_repair_lists_people_now_and_later', () => {
    const c = roomRepairChecks(r101, true)
    expect(c[1]).toMatchObject({ tone: 'warn', rule: 'H5', params: { n: 2 } })
    expect(roomRepairChecks(r102, true)).toHaveLength(1)
  })
})

describe('delete and capacity: «in use» is blocked before the server says so', () => {
  test('beds', () => {
    expect(blocked(deleteBedChecks(r101.room.beds[0], 3))).toBe(true) // lives there
    expect(blocked(deleteBedChecks(r101.room.beds[2], 3))).toBe(true) // booked
    expect(deleteBedChecks(r101.room.beds[1], 3)[0]).toMatchObject({ tone: 'ok', params: { left: 2 } })
    const assigned = deleteBedChecks(bed(7, { is_assigned: true }), 2)
    expect(assigned.map((x) => x.rule)).toContain('H3')
  })

  test('capacity drops from the highest bed numbers', () => {
    expect(bedsRemovedBy(r101, 2).map((b) => b.id)).toEqual([3])
    expect(blocked(capacityChecks(r101, 2))).toBe(true) // bed 3 is booked
    expect(capacityChecks(r102, 1)[0]).toMatchObject({ tone: 'ok', key: 'capacityDown' })
    expect(capacityChecks(r102, 3)[0]).toMatchObject({ tone: 'ok', key: 'capacityUp', params: { n: 1, total: 3 } })
    expect(blocked(capacityChecks(r102, 0))).toBe(true)
  })

  test('rooms and floors', () => {
    expect(blocked(deleteRoomChecks(r101))).toBe(true)
    expect(blocked(deleteRoomChecks(r102))).toBe(false)
    expect(blocked(deleteFloorChecks(f1))).toBe(true)
    expect(deleteFloorChecks(f3)[0].key).toBe('floorEmpty')
  })
})

describe('names and numbers', () => {
  test('room code: not empty, unique on the floor (case-insensitive)', () => {
    expect(blocked(roomCodeChecks('  ', f1, 1))).toBe(true)
    expect(roomCodeChecks('x-102', f1, 1)[0].key).toBe('codeTaken')
    expect(roomCodeChecks('X-109', f1, 1)[0]).toMatchObject({ tone: 'ok', params: { from: 'X-101', to: 'X-109' } })
  })

  test('floor number: whole and free in the building', () => {
    expect(floorNumberChecks(2, model, f1.id)[0].key).toBe('floorTaken')
    expect(floorNumberChecks(1.5, model, f1.id)[0].key).toBe('floorNumberBad')
    expect(floorNumberChecks(5, model, f1.id)[0].tone).toBe('ok')
  })
})

describe('female floor (H4)', () => {
  test('test_h4_floor_with_men_cannot_become_female', () => {
    const c = femaleChecks(f1, true)
    expect(c[0]).toMatchObject({ tone: 'block', rule: 'H4', key: 'menOnFloor', params: { n: 2 } })
  })
  test('test_h4_floor_with_women_must_stay_female', () => {
    expect(femaleChecks(f2, false)[0]).toMatchObject({ tone: 'block', rule: 'H4', key: 'womenOnFloor' })
    expect(femaleChecks(f3, true)[0]).toMatchObject({ tone: 'ok', key: 'floorFemale' })
  })
})
