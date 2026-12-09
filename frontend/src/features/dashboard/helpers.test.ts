import { describe, expect, it } from 'vitest'
import { funnelRows, groupByCamp, noShowShare, percent, shortDate } from './helpers'

describe('dashboard helpers', () => {
  it('percent handles zero total', () => {
    expect(percent(5, 0)).toBe(0)
    expect(percent(1, 4)).toBe(25)
  })
  it('noShowShare sums weeks', () => {
    expect(noShowShare([{ week: 'a', attended: 9, no_show: 1 }, { week: 'b', attended: 6, no_show: 4 }])).toEqual({ attended: 15, noShow: 5, share: 25 })
    expect(noShowShare([]).share).toBe(0)
  })
  it('funnelRows keeps order', () => {
    expect(funnelRows({ uploaded: 10, allocated: 8, pending: 2 }, { uploaded: 'u', allocated: 'a', pending: 'p' }).map((r) => r.value)).toEqual([10, 8, 2])
  })
  it('groupByCamp aggregates', () => {
    const g = groupByCamp([
      { camp_id: 1, camp: 'A', building: 'П1', beds: 10, occupied: 5, free: 5 },
      { camp_id: 1, camp: 'A', building: 'П2', beds: 10, occupied: 10, free: 0 },
    ])
    expect(g[0].percent).toBe(75)
    expect(g[0].buildings).toHaveLength(2)
  })
  it('shortDate', () => {
    expect(shortDate('2026-12-12')).toBe('12.12')
  })
})
