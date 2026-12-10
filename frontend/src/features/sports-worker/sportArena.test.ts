import { describe, expect, it } from 'vitest'
import { parseSeat, ROOM_ROW_STEP, roomPositions, teamsFromSeats, HOOP_X, RIM_Y } from './sportArena'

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

describe('sportArena rooms for any number of teams (SP21)', () => {
  const key = (p: [number, number]) => `${p[0]}|${p[1]}`

  it.each([1, 2, 3, 4, 5, 6, 8, 11, 16])('%i teams get %i distinct rooms off the field', (n) => {
    const pos = roomPositions(n)
    expect(pos).toHaveLength(n)
    expect(new Set(pos.map(key)).size).toBe(n)
    // every room is outside the field (|z| beyond the field half-depth), rooms of one side do not overlap
    for (const [, z] of pos) expect(Math.abs(z)).toBeGreaterThan(4.2 + 1.15)
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const [a, b] = [pos[i], pos[j]]
        expect(Math.abs(a[0] - b[0]) >= 5.4 || Math.abs(a[1] - b[1]) >= ROOM_ROW_STEP - 1e-9).toBe(true)
      }
  })

  it('places teams 5 and 6 in a second row, not on top of teams 1-4', () => {
    const pos = roomPositions(6)
    expect(pos.slice(0, 4).every(([, z]) => Math.abs(z) < 7)).toBe(true)
    expect(pos.slice(4).map(([x, z]) => [x, Math.sign(z)])).toEqual([[0, -1], [0, 1]])
    expect(Math.abs(pos[4][1])).toBeCloseTo(6.35 + ROOM_ROW_STEP)
  })

  it('keeps all teams from the server seats (no cap at 4)', () => {
    const seats = Array.from({ length: 6 }, (_, t) => Array.from({ length: 8 }, (_, i) => `T${t + 1}-${i + 1}`)).flat()
    const teams = teamsFromSeats(seats, ['T6-8'], null, (c) => `Команда ${c}`)
    expect(teams.map((t) => t.code)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6'])
    expect(teams[5]).toMatchObject({ size: 8, taken: [8] })
  })
})

describe('basketball hoops', () => {
  it('rims sit inside the field, 1.575 m from the baseline, higher than a player', () => {
    expect(HOOP_X).toBeGreaterThan(4.5)
    expect(HOOP_X).toBeLessThan(13 / 2)
    expect(RIM_Y).toBeGreaterThan(1.5)
  })
})
