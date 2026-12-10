import { describe, expect, it } from 'vitest'
import { layoutCapacity, seatCodes } from '../sports-worker/helpers'
import { addCol, addMachine, addRow, addTeam, MAX_TEAMS, removeCol, removedBooked, removeRow, removeTeam, resizeTeam, teamBooked, teamMinSize } from './layoutEdit'

describe('SP20 layout editor', () => {
  it('sp20: adds, resizes and removes teams keeping codes', () => {
    let l = addTeam({ sport: 'volleyball', teams: [{ code: 'T1', size: 6 }] })
    expect(l.teams).toEqual([{ code: 'T1', size: 6 }, { code: 'T2', size: 6 }])
    expect(l.sport).toBe('volleyball')
    l = resizeTeam(l, 'T2', 1)
    expect(layoutCapacity('teams', l)).toBe(13)
    l = removeTeam(l, 'T1')
    expect(seatCodes('teams', l)[0]).toBe('T2-1')
    l = addTeam(l)
    expect(l.teams?.map((t) => t.code)).toEqual(['T2', 'T3'])
    for (let i = 0; i < 5; i++) l = addTeam(l)
    expect(l.teams?.length).toBe(MAX_TEAMS)
  })

  it('sp20: a team cannot shrink below its highest booked position', () => {
    expect(teamMinSize('T1', ['T1-5', 'T1-2', 'T2-9'])).toBe(5)
    expect(teamBooked('T1', ['T1-5', 'T1-2', 'T2-9'])).toBe(2)
    expect(teamMinSize('T3', ['T1-5'])).toBe(0)
  })

  it('sp20: grid rows and columns; removed booked seats are reported', () => {
    let l = addRow(null)
    expect(seatCodes('seats', l)).toEqual(['r1c1'])
    l = addCol(addCol(l))
    l = addRow(l)
    expect(seatCodes('seats', l)).toEqual(['r1c1', 'r1c2', 'r1c3', 'r2c1', 'r2c2', 'r2c3'])
    const row = removeRow(l)
    expect(row.removed).toEqual(['r2c1', 'r2c2', 'r2c3'])
    expect(removedBooked(row.removed, ['r2c2'])).toEqual(['r2c2'])
    expect(seatCodes('seats', removeCol(l).layout)).toEqual(['r1c1', 'r1c2', 'r2c1', 'r2c2'])
  })

  it('sp20: machine codes stay unique', () => {
    const l = addMachine({ machines: [{ code: 'M2', name: '', kind: 'bike' }] }, 'rower')
    expect(l.machines?.map((m) => m.code)).toEqual(['M2', 'M3'])
  })
})
