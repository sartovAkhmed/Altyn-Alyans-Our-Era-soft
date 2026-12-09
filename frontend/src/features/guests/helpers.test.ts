import { describe, expect, it } from 'vitest'
import type { Booking } from './api'
import { canGroup, shortageSummary } from './helpers'

const b = (org: string): Booking => ({ id: 1, external_id: 'Г-1', full_name: 'x', sex: 'M', organization: org, purpose: '', date_from: '2026-12-12', date_to: '2026-12-14', email: '', camp: 1, status: 'pending', block_reason: null, stay: null })

describe('guest helpers', () => {
  it('shortageSummary picks only missing days', () => {
    const s = shortageSummary([
      { date: '2026-12-12', female_needed: 3, female_free: 1, total_needed: 3, total_free: 5, missing: 2 },
      { date: '2026-12-13', female_needed: 0, female_free: 1, total_needed: 1, total_free: 5, missing: 0 },
    ])
    expect(s).toEqual({ dates: ['2026-12-12'], max: 2, femaleShort: true })
  })
  it('canGroup requires same organization', () => {
    expect(canGroup([b('A'), b('A')])).toBe(true)
    expect(canGroup([b('A'), b('B')])).toBe(false)
    expect(canGroup([b('A')])).toBe(false)
    expect(canGroup([b(''), b('')])).toBe(false)
  })
})
