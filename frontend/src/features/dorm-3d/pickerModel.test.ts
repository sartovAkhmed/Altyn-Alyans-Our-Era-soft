import { describe, expect, test } from 'vitest'
import { allowedBeds, okByFloor, pickBuildings, sortForList, startBuilding, whyNot, type PickCandidate } from './pickerModel'

const c = (id: number, b: string, floor: number, ok: boolean, score = 0, rule?: string): PickCandidate => ({
  bed_id: id, bed_code: `${b}-${floor}0${id}-1`, room_code: `${b}-${floor}0${id}`, building_code: b, floor_id: floor, ok, score,
  violations: ok ? [] : [{ rule_code: rule ?? 'H7', text: 'занята' }], warnings: [],
})

const list = [c(1, 'П1', 10, false, 0, 'H4'), c(2, 'П1', 10, true, 5), c(3, 'П4', 40, true, 2), c(4, 'П4', 41, true, 9), c(5, 'П4', 41, false)]
const buildings = [{ id: 4, code: 'П4' }, { id: 1, code: 'П1' }, { id: 2, code: 'П2' }]

describe('bed picker data', () => {
  test('only beds passing every hard rule are allowed', () => {
    expect([...allowedBeds(list)].sort()).toEqual([2, 3, 4])
    expect(whyNot(list[0])).toMatchObject({ rule_code: 'H4' })
    expect(whyNot(list[1])).toBeNull()
  })

  test('buildings with allowed counts, empty buildings left out, numeric order', () => {
    expect(pickBuildings(list, buildings)).toEqual([
      { id: 1, code: 'П1', ok: 1, total: 2 },
      { id: 4, code: 'П4', ok: 2, total: 3 },
    ])
  })

  test('allowed beds per floor', () => {
    expect(Object.fromEntries(okByFloor(list))).toEqual({ 10: 1, 40: 1, 41: 1 })
  })

  test('list: allowed first, preferred first, then by score', () => {
    expect(sortForList(list).map((x) => x.bed_id)).toEqual([4, 2, 3, 1, 5])
    expect(sortForList(list, new Set([3])).map((x) => x.bed_id)).toEqual([3, 4, 2, 1, 5])
  })

  test('start in the building of the best (preferred) bed', () => {
    const groups = pickBuildings(list, buildings)
    expect(startBuilding(list, groups)?.code).toBe('П4')
    expect(startBuilding(list, groups, new Set([2]))?.code).toBe('П1')
    expect(startBuilding([], [], undefined)).toBeNull()
  })
})
