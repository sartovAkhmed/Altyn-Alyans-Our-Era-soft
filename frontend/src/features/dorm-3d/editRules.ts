// What a structure edit in 3D will do, checked on the client before the confirm: the same rules the server
// enforces (H3, H4, H5, «in use»), so the commandant sees the outcome first. Only a hint — the server decides.
// Pure functions over the floor-map data: no React, no requests.
import type { MapBed, Person } from '@/features/housing-shared'
import type { Building3D, Floor3D, Room3D } from './model'

export type BedStatus = 'active' | 'repair' | 'broken'
export type CheckTone = 'ok' | 'warn' | 'block'
/** One line of the preview; `key` is an i18n key under `dorm3d:edit.check`. */
export type Check = { tone: CheckTone; key: string; rule?: string; params?: Record<string, string | number> }

export const blocked = (checks: Check[]) => checks.some((c) => c.tone === 'block')
export const firstBlock = (checks: Check[]) => checks.find((c) => c.tone === 'block') ?? null

/** Status of the bed itself (not the room): older servers do not send it. */
export const bedStatus = (b: Pick<MapBed, 'status'>): BedStatus => b.status ?? 'active'

/** Someone lives on the bed now or is booked for later: the server refuses to delete it. */
export function bedInUse(b: Pick<MapBed, 'stay' | 'next_stay' | 'booked'>): boolean {
  return !!(b.stay || b.next_stay || b.booked)
}

/** People living on the beds now or arriving later, each once. */
export function peopleOn(beds: Pick<MapBed, 'stay' | 'next_stay'>[]): Person[] {
  const seen = new Map<string, Person>()
  for (const b of beds)
    for (const s of [b.stay, b.next_stay]) if (s) seen.set(`${s.person.type}:${s.person.id}`, s.person)
  return [...seen.values()]
}

const names = (people: Person[], max = 3) =>
  people.slice(0, max).map((p) => p.full_name).join(', ') + (people.length > max ? ` +${people.length - max}` : '')

const floorBeds = (f: Floor3D) => f.rooms.flatMap((r) => r.room.beds)

// ---------- beds ----------

export function bedStatusChecks(b: MapBed, to: BedStatus): Check[] {
  if (to === bedStatus(b)) return [{ tone: 'block', key: 'same' }]
  if (to === 'active') return [{ tone: 'ok', key: 'bedBack', params: { code: b.code } }]
  const people = peopleOn([b])
  const out: Check[] = [{ tone: 'ok', key: to === 'broken' ? 'bedBroken' : 'bedRepair', rule: 'H5', params: { code: b.code } }]
  if (people.length) out.push({ tone: 'warn', key: 'peopleToDecisions', rule: 'H5', params: { n: people.length, names: names(people) } })
  if (b.is_assigned) out.push({ tone: 'warn', key: 'pairKeeps', rule: 'H3' })
  return out
}

export function deleteBedChecks(b: MapBed, roomBeds: number): Check[] {
  if (bedInUse(b)) return [{ tone: 'block', key: 'bedInUse', params: { code: b.code } }]
  const out: Check[] = [{ tone: 'ok', key: 'bedDelete', params: { code: b.code, left: Math.max(1, roomBeds - 1) } }]
  if (b.is_assigned) out.push({ tone: 'warn', key: 'pairLoses', rule: 'H3' })
  return out
}

// ---------- rooms ----------

/** Beds that go away when capacity drops to `to`: the server removes the highest numbers first. */
export function bedsRemovedBy(r: Room3D, to: number): MapBed[] {
  const sorted = [...r.room.beds].sort((a, b) => b.number - a.number)
  return sorted.slice(0, Math.max(0, sorted.length - to))
}

export function capacityChecks(r: Room3D, to: number): Check[] {
  const now = r.room.beds.length
  if (!Number.isInteger(to) || to < 1) return [{ tone: 'block', key: 'capacityMin' }]
  if (to === now) return [{ tone: 'block', key: 'same' }]
  if (to > now) return [{ tone: 'ok', key: 'capacityUp', params: { n: to - now, total: to } }]
  const gone = bedsRemovedBy(r, to)
  const busy = gone.filter(bedInUse)
  if (busy.length) return [{ tone: 'block', key: 'capacityBusy', params: { codes: busy.map((b) => b.code).join(', ') } }]
  return [{ tone: 'ok', key: 'capacityDown', params: { n: gone.length, codes: gone.map((b) => b.code).join(', '), total: to } }]
}

export function roomCodeChecks(code: string, f: Floor3D | undefined, roomId: number): Check[] {
  const c = code.trim()
  if (!c) return [{ tone: 'block', key: 'codeEmpty' }]
  const cur = f?.rooms.find((r) => r.room.id === roomId)?.room.code
  if (c === cur) return [{ tone: 'block', key: 'same' }]
  if (f?.rooms.some((r) => r.room.id !== roomId && r.room.code.toLowerCase() === c.toLowerCase()))
    return [{ tone: 'block', key: 'codeTaken', params: { code: c } }]
  return [{ tone: 'ok', key: 'codeRename', params: { from: cur ?? '', to: c } }]
}

export function roomRepairChecks(r: Room3D, toRepair: boolean): Check[] {
  if (!toRepair) return [{ tone: 'ok', key: 'roomBack', params: { code: r.room.code } }]
  const people = peopleOn(r.room.beds)
  const out: Check[] = [{ tone: 'ok', key: 'roomRepair', rule: 'H5', params: { code: r.room.code } }]
  if (people.length) out.push({ tone: 'warn', key: 'peopleToDecisions', rule: 'H5', params: { n: people.length, names: names(people) } })
  return out
}

export function deleteRoomChecks(r: Room3D): Check[] {
  const busy = r.room.beds.filter(bedInUse)
  if (busy.length) return [{ tone: 'block', key: 'roomInUse', params: { code: r.room.code, n: peopleOn(busy).length || busy.length } }]
  return [{ tone: 'ok', key: 'roomDelete', params: { code: r.room.code, beds: r.room.beds.length } }]
}

// ---------- floors ----------

export function floorNumberChecks(n: number, model: Building3D, floorId: number): Check[] {
  if (!Number.isInteger(n)) return [{ tone: 'block', key: 'floorNumberBad' }]
  const cur = model.floors.find((f) => f.id === floorId)?.number
  if (n === cur) return [{ tone: 'block', key: 'same' }]
  if (model.floors.some((f) => f.id !== floorId && f.number === n)) return [{ tone: 'block', key: 'floorTaken', params: { n } }]
  return [{ tone: 'ok', key: 'floorRenumber', params: { from: cur ?? '', to: n } }]
}

/** H4: a floor turns female only without men on it (now or later), and back only without women. */
export function femaleChecks(f: Floor3D, toFemale: boolean): Check[] {
  if (toFemale === f.isFemale) return [{ tone: 'block', key: 'same' }]
  const wrong = peopleOn(floorBeds(f)).filter((p) => (p.sex === 'F') !== toFemale)
  if (wrong.length)
    return [{ tone: 'block', key: toFemale ? 'menOnFloor' : 'womenOnFloor', rule: 'H4', params: { n: wrong.length, names: names(wrong) } }]
  return [{ tone: 'ok', key: toFemale ? 'floorFemale' : 'floorMale', rule: 'H4', params: { n: f.number } }]
}

export function deleteFloorChecks(f: Floor3D): Check[] {
  const busy = floorBeds(f).filter(bedInUse)
  if (busy.length) return [{ tone: 'block', key: 'floorInUse', params: { n: f.number, beds: busy.length } }]
  if (!f.rooms.length) return [{ tone: 'ok', key: 'floorEmpty', params: { n: f.number } }]
  return [{ tone: 'ok', key: 'floorDelete', params: { n: f.number, rooms: f.rooms.length, beds: f.beds } }]
}
