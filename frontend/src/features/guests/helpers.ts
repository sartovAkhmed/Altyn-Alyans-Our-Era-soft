import type { Booking, ShortageRow } from './api'

/** Dates with a bed shortage and the worst gap (SPEC 7: "не хватает N коек на даты…"). */
export function shortageSummary(rows: ShortageRow[]): { dates: string[]; max: number; femaleShort: boolean } {
  const bad = rows.filter((r) => r.missing > 0)
  return {
    dates: bad.map((r) => r.date),
    max: bad.reduce((m, r) => Math.max(m, r.missing), 0),
    femaleShort: bad.some((r) => r.female_needed > r.female_free),
  }
}

/** Group assignment is only for bookings of one non-empty organization. */
export function canGroup(selected: Booking[]): boolean {
  if (selected.length < 2) return false
  const org = selected[0].organization
  return !!org && selected.every((b) => b.organization === org)
}

/** Default camp for bed options: booking's own, else the first one. */
export function defaultCamp(b: Pick<Booking, 'camp'> | undefined, camps: { id: number }[] | undefined): number | undefined {
  return b?.camp ?? camps?.[0]?.id
}

export function todayIso(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
