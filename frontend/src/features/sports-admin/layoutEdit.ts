// Pure edits of a layout for the 3D layout editor (object layout and per-session layout, SP20).
// Codes of existing places never change, so bookings keep pointing at the same place.
import { teamCounts } from '../sports-worker/helpers'
import type { Layout, MachineKind } from '../sports-worker/types'

/** The 3D arena has one locker room per team (rows of rooms around the field) and up to 14 lockers in a room.
 *  Same limits as the backend (services.MAX_TEAMS / MAX_TEAM_SIZE, SP21). */
export const MAX_TEAMS = 16
export const MAX_TEAM_SIZE = 14
export const MAX_GRID = 20
export const MAX_LOCKERS = 60

/** SP21: teams x players of a section on a field — the same check as the server, shown before saving. */
export function teamsCheck(teams: number | null, size: number | null, fieldCapacity: number): { ok: boolean; total: number; reason: 'range' | 'field' | null } {
  const n = teams ?? 0, s = size ?? 0, total = n * s
  if (n < 1 || n > MAX_TEAMS || s < 1 || s > MAX_TEAM_SIZE) return { ok: false, total, reason: 'range' }
  if (total > fieldCapacity) return { ok: false, total, reason: 'field' }
  return { ok: true, total, reason: null }
}

const nextCode = (used: Set<string>, prefix: string, from: number) => {
  let n = from
  while (used.has(`${prefix}${n}`)) n++
  return `${prefix}${n}`
}

/** New team T<n> with the size of the last team (or 5). */
export function addTeam(layout: Layout | null): Layout {
  const teams = layout?.teams ?? []
  if (teams.length >= MAX_TEAMS) return layout ?? {}
  const code = nextCode(new Set(teams.map((t) => t.code)), 'T', teams.length + 1)
  return { ...layout, teams: [...teams, { code, size: teams.at(-1)?.size ?? 5 }] }
}

export function removeTeam(layout: Layout | null, code: string): Layout {
  return { ...layout, teams: (layout?.teams ?? []).filter((t) => t.code !== code) }
}

export function resizeTeam(layout: Layout | null, code: string, delta: number): Layout {
  return {
    ...layout,
    teams: (layout?.teams ?? []).map((t) => (t.code === code ? { ...t, size: Math.max(1, Math.min(MAX_TEAM_SIZE, t.size + delta)) } : t)),
  }
}

/** Highest booked position of a team (0 = nobody): the team cannot shrink below it (SP20). */
export function teamMinSize(code: string, taken: string[]): number {
  let max = 0
  for (const s of taken) {
    const i = s.lastIndexOf('-')
    if (i > 0 && s.slice(0, i) === code) max = Math.max(max, Number(s.slice(i + 1)) || 0)
  }
  return max
}

export const teamBooked = (code: string, taken: string[]) => teamCounts(taken)[code] ?? 0

// --- seats: grid of r<row>c<col> codes ---
const cell = (code: string) => {
  const m = /^r(\d+)c(\d+)$/.exec(code)
  return m ? { row: Number(m[1]), col: Number(m[2]) } : null
}

/** Rows and columns of a seats layout (from the codes when rows/cols are missing). */
export function gridSize(layout: Layout | null): { rows: number; cols: number } {
  const cells = (layout?.seats ?? []).map((s) => cell(s.code)).filter((c): c is { row: number; col: number } => !!c)
  return {
    rows: Math.max(layout?.rows ?? 0, ...cells.map((c) => c.row), 0),
    cols: Math.max(layout?.cols ?? 0, ...cells.map((c) => c.col), 0),
  }
}

export function addRow(layout: Layout | null): Layout {
  const { rows, cols } = gridSize(layout)
  const c = Math.max(1, cols)
  if (rows >= MAX_GRID) return layout ?? {}
  const seats = [...(layout?.seats ?? []), ...Array.from({ length: c }, (_, j) => ({ code: `r${rows + 1}c${j + 1}` }))]
  return { ...layout, rows: rows + 1, cols: c, seats }
}

export function addCol(layout: Layout | null): Layout {
  const { rows, cols } = gridSize(layout)
  const r = Math.max(1, rows)
  if (cols >= MAX_GRID) return layout ?? {}
  const seats = [...(layout?.seats ?? []), ...Array.from({ length: r }, (_, i) => ({ code: `r${i + 1}c${cols + 1}` }))]
  return { ...layout, rows: r, cols: cols + 1, seats: sortSeats(seats) }
}

/** Removes the last row (or column); returns the removed seat codes so booked ones can be checked first. */
export function removeRow(layout: Layout | null): { layout: Layout; removed: string[] } {
  const { rows, cols } = gridSize(layout)
  const removed = (layout?.seats ?? []).filter((s) => cell(s.code)?.row === rows).map((s) => s.code)
  return { layout: { ...layout, rows: Math.max(0, rows - 1), cols, seats: (layout?.seats ?? []).filter((s) => !removed.includes(s.code)) }, removed }
}

export function removeCol(layout: Layout | null): { layout: Layout; removed: string[] } {
  const { rows, cols } = gridSize(layout)
  const removed = (layout?.seats ?? []).filter((s) => cell(s.code)?.col === cols).map((s) => s.code)
  return { layout: { ...layout, rows, cols: Math.max(0, cols - 1), seats: (layout?.seats ?? []).filter((s) => !removed.includes(s.code)) }, removed }
}

export function removeSeat(layout: Layout | null, code: string): Layout {
  return { ...layout, seats: (layout?.seats ?? []).filter((s) => s.code !== code) }
}

function sortSeats(seats: { code: string }[]) {
  return [...seats].sort((a, b) => {
    const x = cell(a.code), y = cell(b.code)
    return x && y ? x.row - y.row || x.col - y.col : 0
  })
}

// --- gym ---
export function addMachine(layout: Layout | null, kind: MachineKind): Layout {
  const machines = layout?.machines ?? []
  const code = nextCode(new Set(machines.map((m) => m.code)), 'M', machines.length + 1)
  return { ...layout, machines: [...machines, { code, name: '', kind }] }
}

export function removeMachine(layout: Layout | null, code: string): Layout {
  return { ...layout, machines: (layout?.machines ?? []).filter((m) => m.code !== code) }
}

/** Booked places that a change would remove (SP20: not allowed). */
export const removedBooked = (removed: string[], taken: string[]) => removed.filter((c) => taken.includes(c))
