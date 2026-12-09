import i18n from '@/i18n'
import type { DiffEntry, ImportBatch, ImportRow, Issue } from './api'

export type RowTab = 'errors' | 'warnings' | 'changes' | 'all'

export function issueText(i: Issue): string {
  if (typeof i === 'string') return i
  const txt = i.text ?? i.detail ?? ''
  return i.code ? `${i.code}: ${txt}` : txt
}

export function diffFields(r: Pick<ImportRow, 'diff'>): Record<string, DiffEntry> {
  return r.diff?.fields ?? {}
}

/** A row is a "change" when the file differs from the system (repeat upload, Q11). */
export function hasDiff(r: Pick<ImportRow, 'diff'>): boolean {
  const c = r.diff?.change
  return Object.keys(diffFields(r)).length > 0 || c === 'changed' || c === 'removed'
}

export function filterRows(rows: ImportRow[], tab: RowTab, repeat = false): ImportRow[] {
  switch (tab) {
    case 'errors':
      return rows.filter((r) => r.errors.length > 0)
    case 'warnings':
      return rows.filter((r) => r.warnings.length > 0)
    case 'changes':
      return rows.filter((r) => hasDiff(r) || (repeat && r.diff?.change === 'new'))
    default:
      return rows
  }
}

export function tabCounts(rows: ImportRow[], repeat = false): Record<RowTab, number> {
  return {
    errors: filterRows(rows, 'errors').length,
    warnings: filterRows(rows, 'warnings').length,
    changes: filterRows(rows, 'changes', repeat).length,
    all: rows.length,
  }
}

/** Value shown in the diff table. */
export function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return i18n.t(v ? 'common:yes' : 'common:no')
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/** Which side currently wins for a diff field (default: file, as the import brings it). */
export function currentChoice(d: DiffEntry): 'system' | 'file' {
  return d.choice ?? 'file'
}

/** Stat cards for the batch header, in display order. */
export function statCards(s: ImportBatch['stats']): { key: 'arrival' | 'departure' | 'newcomers' | 'errors' | 'warnings' | 'changed' | 'unchanged' | 'removed'; value: number; tone?: 'alarm' | 'orange' | 'norm' }[] {
  return [
    { key: 'arrival', value: s.arrival ?? 0 },
    { key: 'departure', value: s.departure ?? 0 },
    { key: 'newcomers', value: s.newcomers ?? 0, tone: s.newcomers ? 'orange' : undefined },
    { key: 'errors', value: s.errors ?? 0, tone: s.errors ? 'alarm' : 'norm' },
    { key: 'warnings', value: s.warnings ?? 0, tone: s.warnings ? 'orange' : undefined },
    ...(s.changed || s.unchanged || s.removed ? [{ key: 'removed' as const, value: s.removed ?? 0 }, { key: 'changed' as const, value: s.changed ?? 0 }, { key: 'unchanged' as const, value: s.unchanged ?? 0 }] : []),
  ]
}

/** Default tab: repeated upload shows only changes (Q11); otherwise errors if any. */
export function defaultTab(b: Pick<ImportBatch, 'is_repeat' | 'stats'>): RowTab {
  if (b.is_repeat) return 'changes'
  if ((b.stats.errors ?? 0) > 0) return 'errors'
  return 'all'
}

/** Per-camp apply state, derived from row.applied_at (a camp's commandant applies only their camp's rows). */
export function campApplyStatus(rows: ImportRow[]): { camp: string; applied: boolean }[] {
  const map = new Map<string, boolean>()
  for (const r of rows) {
    const camp = String(r.raw.camp ?? '')
    if (!camp || r.status === 'error' || r.status === 'unchanged' || r.diff?.change === 'removed') continue
    map.set(camp, (map.get(camp) ?? true) && !!r.applied_at)
  }
  return [...map.entries()].map(([camp, applied]) => ({ camp, applied }))
}

/** Can the user still apply? Camp users: their camp must be pending; superadmin (no camp): any camp pending. */
export function canApply(status: string, camps: { camp: string; applied: boolean }[], myCamp: string | null): boolean {
  if (status !== 'parsed') return false
  if (myCamp) {
    const mine = camps.find((c) => c.camp === myCamp)
    return !mine || !mine.applied
  }
  return camps.length === 0 || camps.some((c) => !c.applied)
}
