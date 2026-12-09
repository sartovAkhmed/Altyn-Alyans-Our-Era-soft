import type { Person, PersonRef, PersonType } from './types'

/** "employee:123" — used in URLs (?person=employee:123). */
export function personKey(p: PersonRef): string {
  return `${p.type}:${p.id}`
}

export function parsePersonKey(s: string | null | undefined): PersonRef | null {
  if (!s) return null
  const m = /^(employee|guest):(\d+)$/.exec(s)
  return m ? { type: m[1] as PersonType, id: Number(m[2]) } : null
}

export function samePerson(a: PersonRef | null | undefined, b: PersonRef | null | undefined): boolean {
  return !!a && !!b && a.type === b.type && a.id === b.id
}

/** Case-insensitive match by name, tab number or external id. */
export function matchesQuery(p: Person, q: string): boolean {
  const s = q.trim().toLowerCase()
  if (!s) return true
  return [p.full_name, p.tab_number, p.external_id].some((v) => !!v && v.toLowerCase().includes(s))
}

export type PersonFilters = { shift?: string; sex?: string; department?: string; q?: string }

export function matchesFilters(p: Person, f: PersonFilters): boolean {
  if (f.shift && p.shift !== f.shift) return false
  if (f.sex && p.sex !== f.sex) return false
  if (f.department && p.department !== f.department) return false
  if (f.q && !matchesQuery(p, f.q)) return false
  return true
}

export function hasActiveFilters(f: PersonFilters): boolean {
  return !!(f.shift || f.sex || f.department || f.q?.trim())
}
