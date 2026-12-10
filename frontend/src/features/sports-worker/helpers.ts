// Pure helpers for the worker schedule (unit-tested in helpers.test.ts).
import { dayKey } from './format'
import { MACHINE_KINDS, TEAM_SPORTS, type TeamSport, type Layout, type LayoutTemplate, type MachineKind, type SessionItem } from './types'

export type DayGroup<T> = { day: string; items: T[] }

/** Groups sessions by camp-time day, sorted by day and start time. */
export function groupByDay<T extends { starts_at: string }>(sessions: T[]): DayGroup<T>[] {
  const map = new Map<string, T[]>()
  for (const s of [...sessions].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const k = dayKey(s.starts_at)
    const arr = map.get(k) ?? []
    arr.push(s)
    map.set(k, arr)
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, items]) => ({ day, items }))
}

/** Layout kinds where the person must pick a concrete place before booking. */
export const needsPicker = (tpl: LayoutTemplate) => tpl !== 'cards'

/** Seat codes as the backend builds them (services.layout_slots). */
export function seatCodes(tpl: LayoutTemplate, layout?: Layout | null): string[] {
  if (!layout) return []
  if (tpl === 'seats') return (layout.seats ?? []).map((s) => s.code)
  if (tpl === 'teams') return (layout.teams ?? []).flatMap((t) => Array.from({ length: t.size }, (_, i) => `${t.code}-${i + 1}`))
  if (tpl === 'gym') return (layout.machines ?? []).map((m) => m.code)
  return []
}

/** Seats layout from a rows x cols grid. */
export function gridLayout(rows: number, cols: number): Layout {
  const seats: { code: string }[] = []
  for (let r = 1; r <= rows; r++) for (let c = 1; c <= cols; c++) seats.push({ code: `r${r}c${c}` })
  return { rows, cols, seats }
}

export function teamsLayout(teams: number, size: number): Layout {
  return { teams: Array.from({ length: teams }, (_, i) => ({ code: `T${i + 1}`, size })) }
}

export const layoutCapacity = (tpl: LayoutTemplate, layout?: Layout | null) => seatCodes(tpl, layout).length

export type SessionState = 'booked' | 'pending' | 'blocked' | 'full' | 'open'
export function sessionState(s: SessionItem, queuedSessionIds: number[] = []): SessionState {
  if (s.my_booking && s.my_booking.status !== 'cancelled' && s.my_booking.status !== 'rejected') return s.my_booking.status === 'pending' ? 'pending' : 'booked'
  if (queuedSessionIds.includes(s.id)) return 'pending'
  if (s.block) return 'blocked'
  if (s.free <= 0) return 'full'
  return 'open'
}

/** SP8: may the worker cancel? Uses server flag when present, otherwise computes from the window. */
export function cancelState(b: { can_cancel?: boolean; cancel_deadline?: string | null }, startsAt: string, windowMin: number, now = new Date()) {
  const deadline = b.cancel_deadline ? new Date(b.cancel_deadline) : new Date(new Date(startsAt).getTime() - windowMin * 60_000)
  const allowed = b.can_cancel ?? now <= deadline
  return { allowed, deadline }
}

// --- "2 taps" booking flow: tap 1 opens the sheet (with place pick when needed), tap 2 confirms. ---
export type FlowState =
  | { step: 'idle' }
  | { step: 'confirm'; sessionId: number; seat: string | null }
  | { step: 'submitting'; sessionId: number; seat: string | null }
  | { step: 'done'; sessionId: number; queued: boolean }
  | { step: 'error'; sessionId: number; seat: string | null; ruleCode?: string; message: string }

export type FlowAction =
  | { type: 'open'; sessionId: number }
  | { type: 'pick'; seat: string | null }
  | { type: 'submit' }
  | { type: 'success'; queued: boolean }
  | { type: 'fail'; ruleCode?: string; message: string }
  | { type: 'close' }

export function flowReducer(state: FlowState, a: FlowAction): FlowState {
  switch (a.type) {
    case 'open':
      return { step: 'confirm', sessionId: a.sessionId, seat: null }
    case 'pick':
      return state.step === 'confirm' || state.step === 'error' ? { step: 'confirm', sessionId: state.sessionId, seat: a.seat } : state
    case 'submit':
      return state.step === 'confirm' || state.step === 'error' ? { step: 'submitting', sessionId: state.sessionId, seat: state.seat } : state
    case 'success':
      return state.step === 'submitting' ? { step: 'done', sessionId: state.sessionId, queued: a.queued } : state
    case 'fail':
      return state.step === 'submitting' ? { step: 'error', sessionId: state.sessionId, seat: state.seat, ruleCode: a.ruleCode, message: a.message } : state
    case 'close':
      return { step: 'idle' }
  }
}

/** Confirm is allowed only when a place was chosen for place-based layouts and, for an empty team, a name was given (SP19). */
export const canConfirm = (tpl: LayoutTemplate, seat: string | null, teamName: string | null = null, needName = false) =>
  (!needsPicker(tpl) || !!seat) && (!needName || validTeamName(teamName))

// --- SP19: team names. A team without players has no name; its first player names it. ---
export const TEAM_NAME_MAX = 30

/** "T1-3" -> "T1"; null for anything that is not a team seat code. */
export function teamOfSeat(seat: string | null | undefined): string | null {
  if (!seat) return null
  const i = seat.lastIndexOf('-')
  return i > 0 && /^\d+$/.test(seat.slice(i + 1)) ? seat.slice(0, i) : null
}

/** Booked players per team code. */
export function teamCounts(taken: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of taken) {
    const t = teamOfSeat(s)
    if (t) out[t] = (out[t] ?? 0) + 1
  }
  return out
}

/** The picked seat is in a team nobody has joined yet: the person must name it. */
export function needsTeamName(tpl: LayoutTemplate, seat: string | null, taken: string[]): boolean {
  const team = tpl === 'teams' ? teamOfSeat(seat) : null
  return !!team && !teamCounts(taken)[team]
}

export const cleanTeamName = (s: string | null | undefined) => (s ?? '').split(/\s+/).filter(Boolean).join(' ')
export const validTeamName = (s: string | null | undefined) => {
  const n = cleanTeamName(s)
  return n.length > 0 && n.length <= TEAM_NAME_MAX
}

/** Team label for 3D and lists: its name, or the placeholder for an empty / unnamed team. */
export function teamLabel(code: string, names: Record<string, string> | undefined, unnamed: (code: string) => string): string {
  return names?.[code] || unnamed(code)
}

/** Backend weekdays: 0 = Monday .. 6 = Sunday. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const

/** Teams 3D scene: chosen in the object, football when not chosen. */
export function sportOf(layout?: Layout | null): TeamSport {
  const s = layout?.sport
  return s && (TEAM_SPORTS as readonly string[]).includes(s) ? s : 'football'
}

/** Machines for the 3D gym, in the server's seat order; an unnamed machine is called by its kind. */
export function gymMachines(layout: Layout | null | undefined, seats: string[] | undefined, kindLabel: (k: MachineKind) => string): { code: string; name: string; kind: MachineKind }[] {
  const byCode = new Map((layout?.machines ?? []).map((m) => [m.code, m]))
  return (seats ?? [...byCode.keys()]).map((code) => {
    const m = byCode.get(code)
    const kind = m?.kind && (MACHINE_KINDS as readonly string[]).includes(m.kind) ? m.kind : 'station'
    return { code, kind, name: m?.name?.trim() || kindLabel(kind) }
  })
}

/** Next free machine code M1, M2…: codes stay stable so bookings keep pointing at the same machine. */
export function nextMachineCode(machines: { code: string }[]): string {
  const used = new Set(machines.map((m) => m.code))
  let n = machines.length + 1
  while (used.has(`M${n}`)) n++
  return `M${n}`
}
