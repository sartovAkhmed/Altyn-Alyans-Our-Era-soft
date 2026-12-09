// Pure geometry of the beds × dates Gantt (no per-cell DOM: bars are absolutely positioned).
import { addDays, diffDays } from '@/features/housing-shared'

export type Bar = { left: number; width: number; clippedStart: boolean; clippedEnd: boolean }

/** Horizontal bar for a stay [date_from, date_to) inside the visible range [from, to). Null if outside. */
export function barGeometry(dateFrom: string, dateTo: string, from: string, to: string, dayWidth: number): Bar | null {
  const start = Math.max(0, diffDays(from, dateFrom))
  const end = Math.min(diffDays(from, to), diffDays(from, dateTo))
  if (end <= start) return null
  return { left: start * dayWidth, width: (end - start) * dayWidth, clippedStart: dateFrom < from, clippedEnd: dateTo > to }
}

/** Rows [start, end) to render for a vertical scroll position (virtualization). */
export function visibleRows(scrollTop: number, viewportHeight: number, bodyOffset: number, rowHeight: number, total: number, overscan = 10) {
  const top = Math.max(0, scrollTop - bodyOffset)
  const start = Math.min(total, Math.max(0, Math.floor(top / rowHeight) - overscan))
  const end = Math.min(total, Math.ceil((top + viewportHeight) / rowHeight) + overscan)
  return { start, end: Math.max(start, end) }
}

export type Shortage = { date: string; kind: string; needed: number; free: number; missing: number }
export type ShortageRun = { kind: string; from: string; to: string; needed: number; free: number; missing: number }

/** Merge consecutive days of the same kind with missing > 0 into runs (to = exclusive). Max values per run. */
export function shortageRuns(items: Shortage[]): ShortageRun[] {
  const byKind = new Map<string, Shortage[]>()
  for (const s of items) if (s.missing > 0) byKind.set(s.kind, [...(byKind.get(s.kind) ?? []), s])
  const runs: ShortageRun[] = []
  for (const [kind, list] of byKind) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date))
    let cur: ShortageRun | null = null
    for (const s of sorted) {
      if (cur && cur.to === s.date) {
        cur.to = addDays(s.date, 1)
        cur.needed = Math.max(cur.needed, s.needed)
        cur.missing = Math.max(cur.missing, s.missing)
        cur.free = Math.min(cur.free, s.free)
      } else {
        cur = { kind, from: s.date, to: addDays(s.date, 1), needed: s.needed, free: s.free, missing: s.missing }
        runs.push(cur)
      }
    }
  }
  return runs.sort((a, b) => a.from.localeCompare(b.from) || a.kind.localeCompare(b.kind))
}
