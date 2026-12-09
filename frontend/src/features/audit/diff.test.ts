import { describe, expect, it } from 'vitest'
import { diffSnapshots, formatDiffValue } from './diff'

describe('audit diff', () => {
  it('detects changed, added and removed fields', () => {
    const d = diffSnapshots({ a: 1, b: 2, c: 3 }, { a: 1, b: 5, d: 4 })
    expect(d).toEqual([
      { key: 'b', before: 2, after: 5, kind: 'changed' },
      { key: 'c', before: 3, after: undefined, kind: 'removed' },
      { key: 'd', before: undefined, after: 4, kind: 'added' },
    ])
  })
  it('handles null snapshots', () => {
    expect(diffSnapshots(null, { x: 1 })).toEqual([{ key: 'x', before: undefined, after: 1, kind: 'added' }])
    expect(diffSnapshots(null, null)).toEqual([])
  })
  it('formats values', () => {
    expect(formatDiffValue(undefined)).toBe('—')
    expect(formatDiffValue({ a: 1 })).toBe('{"a":1}')
  })
})
