// SP13: attendance may be marked from 15 min before the start until 2 h after the end. Later: sport admin only.
export const BEFORE_MIN = 15
export const AFTER_MIN = 120

export type WindowState = 'before' | 'open' | 'after'

export function attendanceWindow(startsAt: string, endsAt: string) {
  return { from: new Date(new Date(startsAt).getTime() - BEFORE_MIN * 60_000), to: new Date(new Date(endsAt).getTime() + AFTER_MIN * 60_000) }
}

export function attendanceState(startsAt: string, endsAt: string, now = new Date()): WindowState {
  const w = attendanceWindow(startsAt, endsAt)
  if (now < w.from) return 'before'
  if (now > w.to) return 'after'
  return 'open'
}

export type Attendance = 'attended' | 'no_show'

/** Items to send: only rows whose value differs from the server value. */
export function changedItems(current: Record<number, string | null>, edits: Record<number, Attendance>) {
  return Object.entries(edits)
    .filter(([id, v]) => current[Number(id)] !== v)
    .map(([id, v]) => ({ booking: Number(id), attendance: v }))
}

/** "чт, 17 дек." in camp time: the weekday matters more to an instructor than the month. */
export function sessionDay(iso: string, lang = 'ru'): string {
  return new Intl.DateTimeFormat(lang, { timeZone: 'Asia/Bishkek', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))
}
