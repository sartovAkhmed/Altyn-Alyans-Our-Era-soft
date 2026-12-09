import { describe, expect, it } from 'vitest'
import { overriddenFields, pageCount } from './helpers'

describe('staff helpers', () => {
  it('overriddenFields lists keys', () => {
    expect(overriddenFields({ manual_overrides: { position: {}, shift: {} } })).toEqual(['position', 'shift'])
    expect(overriddenFields({ manual_overrides: undefined as never })).toEqual([])
  })
  it('pageCount is at least 1', () => {
    expect(pageCount(0, 25)).toBe(1)
    expect(pageCount(26, 25)).toBe(2)
  })
})
