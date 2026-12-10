import { describe, expect, it } from 'vitest'
import { canConfirm, cleanTeamName, needsTeamName, teamCounts, teamLabel, teamOfSeat, TEAM_NAME_MAX, validTeamName } from './helpers'
import { lockerCell, lockerCode, lockerGrid, lockerKinds, lockerNumber } from './lockersArena'

describe('SP19 team names', () => {
  it('sp19: reads the team of a seat code', () => {
    expect(teamOfSeat('T1-3')).toBe('T1')
    expect(teamOfSeat('A-B-12')).toBe('A-B')
    expect(teamOfSeat('r1c2')).toBeNull()
    expect(teamOfSeat(null)).toBeNull()
  })

  it('sp19: the first player of an empty team must name it', () => {
    expect(teamCounts(['T1-1', 'T1-2', 'T2-1'])).toEqual({ T1: 2, T2: 1 })
    expect(needsTeamName('teams', 'T3-1', ['T1-1'])).toBe(true)
    expect(needsTeamName('teams', 'T1-2', ['T1-1'])).toBe(false)
    expect(needsTeamName('seats', 'r1c1', [])).toBe(false)
    expect(canConfirm('teams', 'T3-1', '', true)).toBe(false)
    expect(canConfirm('teams', 'T3-1', '  Буровики ', true)).toBe(true)
    expect(canConfirm('teams', 'T1-2', null, false)).toBe(true)
  })

  it('sp19: name is trimmed and limited', () => {
    expect(cleanTeamName('  Red   Wolves ')).toBe('Red Wolves')
    expect(validTeamName('x'.repeat(TEAM_NAME_MAX))).toBe(true)
    expect(validTeamName('x'.repeat(TEAM_NAME_MAX + 1))).toBe(false)
    expect(validTeamName('   ')).toBe(false)
  })

  it('sp19: unnamed team gets a placeholder label', () => {
    const unnamed = (c: string) => `${c} · без названия`
    expect(teamLabel('T1', { T1: 'Wolves' }, unnamed)).toBe('Wolves')
    expect(teamLabel('T2', { T1: 'Wolves' }, unnamed)).toBe('T2 · без названия')
  })
})

describe('lockers (cards template)', () => {
  it('marks the booked lockers by number, yours and the picked one', () => {
    expect(lockerKinds({ capacity: 5, booked: 2, taken: ['4', '2'], mine: '4', selected: '1' })).toEqual(['picked', 'taken', 'free', 'mine', 'free'])
    // a taken locker cannot be picked
    expect(lockerKinds({ capacity: 3, booked: 1, taken: ['2'], selected: '2' })).toEqual(['free', 'taken', 'free'])
  })
  it('bookings without a locker take the first free lockers', () => {
    expect(lockerKinds({ capacity: 4, booked: 3, taken: ['2'] })).toEqual(['taken', 'taken', 'taken', 'free'])
    expect(lockerKinds({ capacity: 3, booked: 5 })).toEqual(['taken', 'taken', 'taken'])
    expect(lockerKinds({ capacity: 2, booked: 0 })).toEqual(['free', 'free'])
  })

  it('lays the bank out so the lockers are biggest on the screen', () => {
    // wide desktop panel: one or two tiers; phone (taller than wide): more tiers, fewer columns
    const wide = lockerGrid(20, 2)
    const phone = lockerGrid(20, 0.9)
    expect(wide.cols * wide.tiers).toBeGreaterThanOrEqual(20)
    expect(phone.cols * phone.tiers).toBeGreaterThanOrEqual(20)
    expect(phone.cols).toBeLessThan(wide.cols)
    expect(phone.tiers).toBeLessThanOrEqual(5)
    expect(lockerGrid(0, 1)).toEqual({ cols: 0, tiers: 0 })
    expect(lockerGrid(1, 1)).toEqual({ cols: 1, tiers: 1 })
  })
  it('numbers lockers left to right, top tier first', () => {
    expect(lockerCell(0, 5)).toEqual({ col: 0, tier: 0 })
    expect(lockerCell(6, 5)).toEqual({ col: 1, tier: 1 })
    expect(lockerNumber(0)).toBe('1')
    expect(lockerCode(11)).toBe('12')
  })
})
