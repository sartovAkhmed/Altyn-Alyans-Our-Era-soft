// Date helpers. All dates are ISO "YYYY-MM-DD"; stays are half-open [date_from, date_to).
const DAY_MS = 86_400_000

/** Today in the camp time zone (Asia/Bishkek). */
export function todayISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

function toUtc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function isISODate(s: string | null | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toUtc(s))
}

export function addDays(iso: string, days: number): string {
  return fromUtc(toUtc(iso) + days * DAY_MS)
}

/** Whole days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS)
}

/** Every date in [from, to). */
export function dateRange(from: string, to: string): string[] {
  const n = Math.max(0, diffDays(from, to))
  return Array.from({ length: n }, (_, i) => addDays(from, i))
}

/** Half-open interval overlap. */
export function overlaps(aFrom: string, aTo: string, bFrom: string, bTo: string): boolean {
  return aFrom < bTo && bFrom < aTo
}

export function maxDate(a: string, b: string): string {
  return a > b ? a : b
}

/** 2026-12-14 → 14.12.2026 (or 14.12 when short). */
export function formatDate(iso: string | null | undefined, short = false): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return short ? `${d}.${m}` : `${d}.${m}.${y}`
}

export function formatRange(from: string | null | undefined, to: string | null | undefined): string {
  return `${formatDate(from, true)}–${formatDate(to)}`
}

export function isWeekend(iso: string): boolean {
  const wd = new Date(toUtc(iso)).getUTCDay()
  return wd === 0 || wd === 6
}
