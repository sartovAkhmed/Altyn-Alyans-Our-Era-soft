import { describe, expect, it } from 'vitest'
import type { ImportRow } from './api'
import { defaultTab, filterRows, formatValue, issueText, statCards, tabCounts } from './helpers'

const row = (o: Partial<ImportRow>): ImportRow => ({ id: 1, sheet: 'arrival', row_no: 1, raw: {}, status: 'ok', errors: [], warnings: [], diff: null, is_newcomer: false, ...o })

describe('imports helpers', () => {
  const rows = [row({ id: 1 }), row({ id: 2, errors: ['bad'] }), row({ id: 3, warnings: ['w'] }), row({ id: 4, diff: { change: 'changed', fields: { room: { system: 'a', file: 'b' } } } })]
  it('filters rows by tab', () => {
    expect(filterRows(rows, 'errors').map((r) => r.id)).toEqual([2])
    expect(filterRows(rows, 'warnings').map((r) => r.id)).toEqual([3])
    expect(filterRows(rows, 'changes').map((r) => r.id)).toEqual([4])
    expect(tabCounts(rows)).toEqual({ errors: 1, warnings: 1, changes: 1, all: 4 })
  })
  it('formats values and issues', () => {
    expect(formatValue(null)).toBe('—')
    expect(formatValue(5)).toBe('5')
    expect(issueText({ code: 'E1', text: 'x' })).toBe('E1: x')
    expect(issueText('plain')).toBe('plain')
  })
  it('maps stats to cards (demo file 137/135/2)', () => {
    const c = statCards({ arrival: 137, departure: 135, errors: 0, warnings: 2, newcomers: 2, changed: 0, unchanged: 0 })
    expect(c.map((x) => x.value).slice(0, 3)).toEqual([137, 135, 2])
    expect(c.find((x) => x.key === 'errors')?.tone).toBe('norm')
  })
  it('default tab', () => {
    const stats = { arrival: 1, departure: 1, errors: 1, warnings: 0, newcomers: 0, changed: 0, unchanged: 0 }
    expect(defaultTab({ is_repeat: true, stats })).toBe('changes')
    expect(defaultTab({ is_repeat: false, stats })).toBe('errors')
  })
})

import { campApplyStatus, canApply } from './helpers'
describe('partial apply', () => {
  const r = (camp: string, applied: boolean) => row({ raw: { camp }, applied_at: applied ? 'x' : null })
  it('derives per-camp status and apply availability', () => {
    const c = campApplyStatus([r('A', true), r('A', true), r('B', false)])
    expect(c).toEqual([{ camp: 'A', applied: true }, { camp: 'B', applied: false }])
    expect(canApply('parsed', c, 'A')).toBe(false)
    expect(canApply('parsed', c, 'B')).toBe(true)
    expect(canApply('parsed', c, null)).toBe(true)
    expect(canApply('parsed', [{ camp: 'A', applied: true }], null)).toBe(false)
    expect(canApply('applied', c, null)).toBe(false)
  })
})
