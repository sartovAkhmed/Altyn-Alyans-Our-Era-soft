import { describe, expect, it } from 'vitest'
import { parseSeat, teamsFromSeats } from './sportArena'

describe('sportArena seats', () => {
  it('parses team seat codes as the backend builds them (T-n)', () => {
    expect(parseSeat('A-3')).toEqual({ team: 'A', pos: 3 })
    expect(parseSeat('T1-11')).toEqual({ team: 'T1', pos: 11 })
    expect(parseSeat('A')).toBeNull()
    expect(parseSeat('A-x')).toBeNull()
  })

  it('groups seats into teams with taken and own positions', () => {
    const seats = ['A-1', 'A-2', 'A-3', 'B-1', 'B-2']
    const teams = teamsFromSeats(seats, ['A-2', 'B-1'], 'A-2', (c) => `Команда ${c}`)
    expect(teams).toEqual([
      { code: 'A', label: 'Команда A', size: 3, taken: [2], mine: 2 },
      { code: 'B', label: 'Команда B', size: 2, taken: [1], mine: null },
    ])
  })

  it('ignores codes that are not team seats', () => {
    expect(teamsFromSeats(['r1c1', 'bike'], [], null, (c) => c)).toEqual([])
  })
})
