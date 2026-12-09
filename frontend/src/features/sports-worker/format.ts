// Date helpers. Camp time is Asia/Bishkek (CLAUDE.md); all grouping/formatting uses that zone.
export const TZ = 'Asia/Bishkek'

/** YYYY-MM-DD of an instant in camp time. */
export function dayKey(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  return parts
}

export function formatTime(iso: string, lang = 'ru'): string {
  return new Intl.DateTimeFormat(lang, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
}

export function formatDay(key: string, lang = 'ru'): string {
  // key is YYYY-MM-DD; render at noon UTC to avoid zone shifts.
  return new Intl.DateTimeFormat(lang, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${key}T12:00:00Z`))
}

export function formatDateTime(iso: string, lang = 'ru'): string {
  return new Intl.DateTimeFormat(lang, { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
}

export function formatDate(key: string, lang = 'ru'): string {
  return new Intl.DateTimeFormat(lang, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${key}T12:00:00Z`))
}

export function addDays(key: string, n: number): string {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const todayKey = () => dayKey(new Date())

// Bishkek has no DST: fixed UTC+6. Used for <input type="datetime-local"> values.
const OFFSET_MIN = 6 * 60
export function isoToLocalInput(iso: string): string {
  return new Date(new Date(iso).getTime() + OFFSET_MIN * 60_000).toISOString().slice(0, 16)
}
export function localInputToIso(v: string): string {
  return new Date(new Date(`${v}:00Z`).getTime() - OFFSET_MIN * 60_000).toISOString()
}

/** Weekday short name, 0 = Monday (backend convention). 2024-01-01 is a Monday. */
export function weekdayName(d: number, lang = 'ru'): string {
  return new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + d)))
}
