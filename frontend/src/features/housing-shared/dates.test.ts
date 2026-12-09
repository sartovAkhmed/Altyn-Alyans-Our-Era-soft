import { addDays, dateRange, diffDays, formatDate, formatRange, isISODate, isWeekend, maxDate, overlaps, todayISO } from './dates'
import { matchesFilters, parsePersonKey, personKey } from './person'
import { needsReason } from './RuleCheckView'
import type { Person } from './types'

describe('dates', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('diffDays and dateRange are half-open', () => {
    expect(diffDays('2026-12-14', '2026-12-20')).toBe(6)
    expect(dateRange('2026-12-14', '2026-12-17')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16'])
    expect(dateRange('2026-12-17', '2026-12-14')).toEqual([])
  })
  it('overlaps: checkout day is free for the next stay (H7)', () => {
    expect(overlaps('2026-12-10', '2026-12-24', '2026-12-24', '2027-01-07')).toBe(false)
    expect(overlaps('2026-12-10', '2026-12-24', '2026-12-23', '2027-01-07')).toBe(true)
  })
  it('todayISO uses Asia/Bishkek (UTC+6)', () => {
    expect(todayISO(new Date('2026-12-09T19:00:00Z'))).toBe('2026-12-10')
    expect(todayISO(new Date('2026-12-09T17:00:00Z'))).toBe('2026-12-09')
  })
  it('formats and validates', () => {
    expect(formatDate('2026-12-14')).toBe('14.12.2026')
    expect(formatDate('2026-12-14', true)).toBe('14.12')
    expect(formatRange('2026-12-14', '2026-12-20')).toBe('14.12–20.12.2026')
    expect(isISODate('2026-12-14')).toBe(true)
    expect(isISODate('14.12.2026')).toBe(false)
    expect(maxDate('2026-12-01', '2026-11-30')).toBe('2026-12-01')
    expect(isWeekend('2026-12-12')).toBe(true)
    expect(isWeekend('2026-12-14')).toBe(false)
  })
})

describe('person helpers', () => {
  const p = { type: 'employee', id: 5, full_name: 'Иванов Иван', tab_number: '1002', sex: 'M', shift: 'NIGHT', department: 'ЗИФ' } as Person
  it('person key round-trip', () => {
    expect(personKey(p)).toBe('employee:5')
    expect(parsePersonKey('guest:12')).toEqual({ type: 'guest', id: 12 })
    expect(parsePersonKey('x:1')).toBeNull()
  })
  it('filters by shift, sex, department, name or tab number', () => {
    expect(matchesFilters(p, { shift: 'NIGHT', sex: 'M', department: 'ЗИФ', q: 'иван' })).toBe(true)
    expect(matchesFilters(p, { q: '1002' })).toBe(true)
    expect(matchesFilters(p, { shift: 'DAY' })).toBe(false)
    expect(matchesFilters(p, { sex: 'F' })).toBe(false)
  })
})

test('needsReason: soft rule violation requires a reason (RULES 1.7)', () => {
  expect(needsReason({ ok: true, violations: [], warnings: [{ rule_code: 'S3', text: '', points: -50 }], score: 0 })).toBe(true)
  expect(needsReason({ ok: true, violations: [], warnings: [], score: 40 })).toBe(false)
  expect(needsReason(undefined)).toBe(false)
})
