import { describe, expect, it } from 'vitest'
import { cleanFilters, validFields } from './helpers'

describe('export helpers', () => {
  it('cleanFilters drops empty values', () => {
    expect(cleanFilters({ date: '2026-12-12', camp: '', female_only: false, building: 3 })).toEqual({ date: '2026-12-12', building: 3 })
  })
  it('validFields keeps known keys', () => {
    expect(validFields(['a', 'zzz'], [{ key: 'a' }, { key: 'b' }])).toEqual(['a'])
  })
})
