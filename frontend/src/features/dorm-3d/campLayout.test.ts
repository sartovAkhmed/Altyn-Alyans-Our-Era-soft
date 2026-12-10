import { describe, expect, it } from 'vitest'
import { campLayout, nextRoomCode, STREET } from './campLayout'
import type { Building3D } from './model'

const model = (width: number, beds = 10, busy = 4): Building3D => ({ floors: [], width, depth: 3, beds, busyBeds: busy, freeBeds: beds - busy, repairBeds: 0, guestBeds: 0 })

describe('campLayout', () => {
  it('places buildings by code without overlaps and sums the beds', () => {
    const l = campLayout([
      { id: 2, code: 'П2', model: model(8) },
      { id: 1, code: 'П1', model: model(10) },
      { id: 3, code: 'П10', model: model(6) },
      { id: 4, code: 'П3', model: model(4) },
    ])
    expect(l.buildings.map((b) => b.code)).toEqual(['П1', 'П2', 'П3', 'П10'])
    expect(l.beds).toBe(40)
    expect(l.busyBeds).toBe(16)
    for (const a of l.buildings)
      for (const b of l.buildings)
        if (a !== b) {
          const apartX = Math.abs(a.x - b.x) >= (a.model.width + b.model.width) / 2 + STREET - 1e-6
          const apartZ = Math.abs(a.z - b.z) >= (a.model.depth + b.model.depth) / 2 + STREET - 1e-6
          expect(apartX || apartZ).toBe(true)
        }
  })
  it('is empty for a camp without buildings', () => {
    expect(campLayout([]).buildings).toEqual([])
  })
})

describe('nextRoomCode', () => {
  it('continues the numbering of the floor', () => {
    expect(nextRoomCode(['П1-218', 'П1-220', 'П1-219'], 'X')).toBe('П1-221')
    expect(nextRoomCode(['А-09'], 'X')).toBe('А-10')
  })
  it('uses the fallback on an empty floor', () => {
    expect(nextRoomCode([], 'П1-301')).toBe('П1-301')
  })
})
