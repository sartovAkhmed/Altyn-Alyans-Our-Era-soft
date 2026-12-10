import { describe, expect, it } from 'vitest'
import { canConfirm, cleanTeamName, needsTeamName, teamCounts, teamLabel, teamOfSeat, TEAM_NAME_MAX, validTeamName } from './helpers'
import { lockerKinds, lockerNumber, lockerRows } from './lockersArena'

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
  it('marks yours first, then the taken ones, then free', () => {
    expect(lockerKinds(4, 2, true)).toEqual(['mine', 'taken', 'free', 'free'])
    expect(lockerKinds(3, 5, false)).toEqual(['taken', 'taken', 'taken'])
    expect(lockerKinds(2, 0, true)).toEqual(['free', 'free'])
  })

  it('splits lockers into even rows of at most 12', () => {
    expect(lockerRows(12)).toEqual([12])
    expect(lockerRows(20)).toEqual([10, 10])
    expect(lockerRows(25)).toEqual([9, 8, 8])
    expect(lockerRows(0)).toEqual([])
    expect(lockerNumber(0)).toBe('01')
  })
})
