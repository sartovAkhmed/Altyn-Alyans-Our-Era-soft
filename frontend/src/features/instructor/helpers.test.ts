import { describe, expect, it } from 'vitest'
import { attendanceState, changedItems, sessionDay } from './helpers'

describe('attendance window (SP13)', () => {
  const s = '2026-12-10T10:00:00Z'
  const e = '2026-12-10T11:00:00Z'
  it('before / open / after', () => {
    expect(attendanceState(s, e, new Date('2026-12-10T09:30:00Z'))).toBe('before')
    expect(attendanceState(s, e, new Date('2026-12-10T09:46:00Z'))).toBe('open')
    expect(attendanceState(s, e, new Date('2026-12-10T12:59:00Z'))).toBe('open')
    expect(attendanceState(s, e, new Date('2026-12-10T13:01:00Z'))).toBe('after')
  })
  it('sends only changed items', () => {
    expect(changedItems({ 1: 'attended', 2: null }, { 1: 'attended', 2: 'no_show' })).toEqual([{ booking: 2, attendance: 'no_show' }])
  })
})

test('session day shows the weekday in camp time', () => {
  // 18:00 UTC on Wed 16 Dec is already Thu 17 Dec in Bishkek (UTC+6).
  expect(sessionDay('2026-12-16T18:30:00Z', 'ru')).toMatch(/чт.*17/)
  expect(sessionDay('2026-12-16T18:30:00Z', 'en')).toMatch(/Thu.*17/)
})
