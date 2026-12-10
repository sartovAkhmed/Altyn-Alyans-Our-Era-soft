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

export type MonthSpan = { month: string; start: number; length: number }

/** Group consecutive days ("YYYY-MM-DD") into month bands for the header. */
export function monthSpans(days: string[]): MonthSpan[] {
  const spans: MonthSpan[] = []
  days.forEach((d, i) => {
    const month = d.slice(0, 7)
    const last = spans[spans.length - 1]
    if (last && last.month === month) last.length += 1
    else spans.push({ month, start: i, length: 1 })
  })
  return spans
}

type Span = { bed_id: number; date_from: string; date_to: string }

/** Busy flags per bed for each day of [from, from + n): 1 = some stay covers the day. */
export function busyGrid(bedIds: number[], items: Span[], from: string, n: number): Map<number, Uint8Array> {
  const grid = new Map<number, Uint8Array>(bedIds.map((id) => [id, new Uint8Array(n)]))
  for (const it of items) {
    const row = grid.get(it.bed_id)
    if (!row) continue
    const start = Math.max(0, diffDays(from, it.date_from))
    const end = Math.min(n, diffDays(from, it.date_to))
    for (let d = start; d < end; d++) row[d] = 1
  }
  return grid
}

/** Number of free beds on each day. */
export function freePerDay(grid: Map<number, Uint8Array>, n: number): number[] {
  const free = new Array<number>(n).fill(0)
  for (const row of grid.values()) for (let d = 0; d < n; d++) if (!row[d]) free[d] += 1
  return free
}

/** Free days of one bed in the range. */
export function freeDays(row: Uint8Array | undefined, n: number): number {
  if (!row) return n
  let c = 0
  for (let d = 0; d < n; d++) if (!row[d]) c += 1
  return c
}
