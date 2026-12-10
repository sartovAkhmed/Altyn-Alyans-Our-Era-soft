// Pure data for the bed picker: rule check of every bed of a camp for one person and dates (GET candidates),
// grouped by building and floor. No React, no requests.
import type { Candidate } from '@/features/housing-shared/types'

/** One bed of the camp checked for the person on the whole stay (housing rules H1–H8 + soft rules). */
export type PickCandidate = Candidate & { room_code: string; building_code: string; floor_id: number }
export type PickBuilding = { id: number; code: string; ok: number; total: number }

export const allowedBeds = (list: PickCandidate[]): Set<number> => new Set(list.filter((c) => c.ok).map((c) => c.bed_id))

/** Buildings that have beds in the check, with how many beds the person can take there. */
export function pickBuildings(list: PickCandidate[], buildings: { id: number; code: string }[]): PickBuilding[] {
  const out = buildings.map((b) => {
    const here = list.filter((c) => c.building_code === b.code)
    return { id: b.id, code: b.code, ok: here.filter((c) => c.ok).length, total: here.length }
  })
  return out.filter((b) => b.total > 0).sort((a, b) => a.code.localeCompare(b.code, 'ru', { numeric: true }))
}

/** Allowed beds per floor id. */
export function okByFloor(list: PickCandidate[]): Map<number, number> {
  const m = new Map<number, number>()
  for (const c of list) if (c.ok) m.set(c.floor_id, (m.get(c.floor_id) ?? 0) + 1)
  return m
}

/** Where to start: the building of the best preferred bed, else the one with most allowed beds. */
export function startBuilding(list: PickCandidate[], groups: PickBuilding[], preferred?: ReadonlySet<number>): PickBuilding | null {
  const best = sortForList(list, preferred).find((c) => c.ok)
  return groups.find((g) => g.code === best?.building_code) ?? [...groups].sort((a, b) => b.ok - a.ok)[0] ?? null
}

/** List order: allowed first, preferred (e.g. the guest building) first among them, then score, then code. */
export function sortForList(list: PickCandidate[], preferred?: ReadonlySet<number>): PickCandidate[] {
  const pref = (c: PickCandidate) => (preferred?.has(c.bed_id) ? 0 : 1)
  return [...list].sort(
    (a, b) =>
      Number(!a.ok) - Number(!b.ok) ||
      pref(a) - pref(b) ||
      (b.score ?? 0) - (a.score ?? 0) ||
      a.bed_code.localeCompare(b.bed_code, 'ru', { numeric: true }),
  )
}

/** Why a bed cannot be taken: the first hard rule it breaks. */
export const whyNot = (c: PickCandidate) => (c.ok ? null : c.violations[0] ?? null)
