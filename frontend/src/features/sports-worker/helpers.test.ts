import { describe, expect, it } from 'vitest'
import { canConfirm, cancelState, flowReducer, gridLayout, groupByDay, seatCodes, teamsLayout, sessionState, type FlowState } from './helpers'
import type { SessionItem } from './types'

const s = (id: number, starts_at: string, over: Partial<SessionItem> = {}): SessionItem => ({
  id, starts_at, ends_at: starts_at, capacity: 10, booked: 0, free: 10,
  section: { id: 1, name: 'x', activity_type: 't', layout_template: 'cards' },
  object: { id: 1, name: 'o' }, my_booking: null, can_book: true, block: null, warning: null, interested: false, ...over,
})

describe('groupByDay', () => {
  it('groups by Asia/Bishkek day and sorts', () => {
    // 2026-12-10T19:30Z = 01:30 on 11 Dec in Bishkek (UTC+6)
    const g = groupByDay([s(3, '2026-12-10T19:30:00Z'), s(2, '2026-12-11T08:00:00Z'), s(1, '2026-12-10T09:00:00Z')])
    expect(g.map((x) => x.day)).toEqual(['2026-12-10', '2026-12-11'])
    expect(g[1].items.map((x) => x.id)).toEqual([3, 2])
  })
})

describe('layouts', () => {
  it('generates seat codes like the backend', () => {
    expect(seatCodes('seats', gridLayout(2, 2))).toEqual(['r1c1', 'r1c2', 'r2c1', 'r2c2'])
    expect(seatCodes('teams', teamsLayout(2, 2))).toEqual(['T1-1', 'T1-2', 'T2-1', 'T2-2'])
    expect(seatCodes('gym', { machines: [{ code: 'M1', name: 'Bike' }] })).toEqual(['M1'])
    expect(seatCodes('cards')).toEqual([])
  })
  it('requires a place for non-card layouts', () => {
    expect(canConfirm('cards', null)).toBe(true)
    expect(canConfirm('seats', null)).toBe(false)
    expect(canConfirm('gym', 'M1')).toBe(true)
  })
})

describe('sessionState', () => {
  it('detects states', () => {
    expect(sessionState(s(1, 'x'))).toBe('open')
    expect(sessionState(s(1, 'x', { free: 0 }))).toBe('full')
    expect(sessionState(s(1, 'x', { block: { rule_code: 'SP5', text: 't' } }))).toBe('blocked')
    expect(sessionState(s(1, 'x', { my_booking: { id: 1, status: 'booked', seat_code: null } }))).toBe('booked')
    expect(sessionState(s(1, 'x'), [1])).toBe('pending')
  })
})

describe('cancelState (SP8)', () => {
  it('uses window when server gives no flag', () => {
    const start = '2026-12-10T10:00:00Z'
    expect(cancelState({}, start, 60, new Date('2026-12-10T08:30:00Z')).allowed).toBe(true)
    expect(cancelState({}, start, 60, new Date('2026-12-10T09:30:00Z')).allowed).toBe(false)
    expect(cancelState({ can_cancel: false }, start, 60, new Date('2026-12-09T00:00:00Z')).allowed).toBe(false)
  })
})

describe('booking flow: 2 taps', () => {
  it('open -> confirm -> done', () => {
    let st: FlowState = { step: 'idle' }
    st = flowReducer(st, { type: 'open', sessionId: 7 }) // tap 1
    expect(st.step).toBe('confirm')
    st = flowReducer(st, { type: 'submit' }) // tap 2
    expect(st.step).toBe('submitting')
    st = flowReducer(st, { type: 'success', queued: true })
    expect(st).toEqual({ step: 'done', sessionId: 7, queued: true })
  })
  it('error keeps seat and allows retry', () => {
    let st: FlowState = flowReducer({ step: 'idle' }, { type: 'open', sessionId: 1 })
    st = flowReducer(st, { type: 'pick', seat: 'r1c1' })
    st = flowReducer(st, { type: 'submit' })
    st = flowReducer(st, { type: 'fail', ruleCode: 'SP3', message: 'full' })
    expect(st).toMatchObject({ step: 'error', ruleCode: 'SP3', seat: 'r1c1' })
    expect(flowReducer(st, { type: 'submit' }).step).toBe('submitting')
  })
})

describe('sport scene choice', () => {
  it('sport comes only from the object setting', async () => {
    const { sportOf } = await import('./helpers')
    expect(sportOf({ sport: 'volleyball' })).toBe('volleyball')
    expect(sportOf({ sport: 'basketball' })).toBe('basketball')
    expect(sportOf({ sport: 'hockey' as never })).toBe('football')
    expect(sportOf({})).toBe('football')
    expect(sportOf(null)).toBe('football')
  })
  it('gym machines use the chosen kind; unnamed ones are labelled by kind', async () => {
    const { gymMachines, nextMachineCode } = await import('./helpers')
    const label = (k: string) => `#${k}`
    expect(gymMachines({ machines: [{ code: 'M1', name: '', kind: 'bike' }, { code: 'M2', name: 'У окна', kind: 'treadmill' }] }, ['M1', 'M2', 'M3'], label)).toEqual([
      { code: 'M1', name: '#bike', kind: 'bike' },
      { code: 'M2', name: 'У окна', kind: 'treadmill' },
      { code: 'M3', name: '#station', kind: 'station' },
    ])
    expect(nextMachineCode([{ code: 'M1' }, { code: 'M3' }])).toBe('M4')
    expect(nextMachineCode([{ code: 'M2' }])).toBe('M3')
  })
})

describe('seats 3D grid', () => {
  it('reads row and column from r<row>c<col> codes, lays out other codes by index', async () => {
    const { seatGrid } = await import('./seatsArena')
    expect(seatGrid(['r1c1', 'r2c3'])).toEqual([{ code: 'r1c1', row: 1, col: 1 }, { code: 'r2c3', row: 2, col: 3 }])
    expect(seatGrid(['A', 'B', 'C'], 2)).toEqual([{ code: 'A', row: 1, col: 1 }, { code: 'B', row: 1, col: 2 }, { code: 'C', row: 2, col: 1 }])
  })
})
