// «Тренажёр коменданта» — a turn-based housing simulator built on the real rules from docs/RULES.md.
// Pure functions over a plain state object (no React, no I/O), seeded RNG: the same seed gives the same week.
//
// A week (7 days) of a small camp. Every morning people leave, a bus brings newcomers, sometimes something
// happens (a pipe bursts, someone changes shift). The player houses everyone from the queue:
//   hard rules (H2 H3 H4 H5 H7, H8 by bed count) block a bed, soft rules (S1–S6) give or take points.
// Score: +100 for every person housed the first time + soft points of the chosen bed.
// Accuracy: how close each choice was to the best bed available at that moment.
// End of day: a person left in the queue while a valid bed existed costs −100 (H6 the other way round:
// do not house at random, but do not leave people outside either). If no valid bed exists, waiting is correct.

export const DEPTS = ['mine', 'plant', 'energy', 'transport', 'service'] as const
export type Dept = (typeof DEPTS)[number]
export type Gender = 'm' | 'f'
export type Shift = 'day' | 'night'
export type Group = 'A' | 'B'
export type Difficulty = 'easy' | 'normal' | 'hard'
export type HardCode = 'H2' | 'H3' | 'H4' | 'H5' | 'H7'
export type SoftCode = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6'
export type RuleCode = HardCode | SoftCode
/** Why a person is in the queue. */
export type Reason = 'arrival' | 'partner' | 'returning' | 'repair' | 'shift' | 'moved' | 'waiting'

export type Person = {
  id: string
  name: string
  gender: Gender
  dept: Dept
  itr: boolean
  shift: Shift
  group: Group
  /** Departure day: the person lives on days [arrival, until). */
  until: number
  /** H3: a pinned bed (shift partner) — the only bed this person may take. */
  ownBed?: string
  /** Shift partner who takes this bed when this person leaves. */
  partner?: Person
  reason?: Reason
  /** Soft points of the current bed (taken back when the player moves the person). */
  earned?: number
  /** Housed at least once: the +100 is paid only once. */
  housed?: boolean
}

export type Bed = { code: string; occupant: Person | null; reserved: { person: Person; from: number } | null }
export type Room = {
  code: string
  building: string
  floor: number
  female: boolean
  capacity: number
  /** Under repair while day < repairUntil (0 = fine). */
  repairUntil: number
  beds: Bed[]
}

export type Check = { code: RuleCode; ok: boolean; points?: number; params?: Record<string, string | number> }
export type Verdict = { allowed: boolean; points: number; checks: Check[] }

export type LogKind =
  | 'day' | 'departures' | 'arrivals' | 'partner' | 'returning' | 'repair' | 'repairDone'
  | 'shift' | 'shiftOk' | 'h6' | 'deferred' | 'moved' | 'hint'
export type LogEntry = { day: number; kind: LogKind; params?: Record<string, string | number> }

export type Stats = {
  placed: number
  perfect: number
  pointsSum: number
  bestSum: number
  h6: number
  hints: number
  moves: number
  /** Soft rules missed when a better bed was available. */
  misses: Partial<Record<SoftCode, number>>
}

export type GameState = {
  seed: number
  rng: number
  difficulty: Difficulty
  day: number
  days: number
  rooms: Room[]
  queue: Person[]
  score: number
  stats: Stats
  /** Stats of the current day, reset every morning (for the day report). */
  today: Stats & { scoreStart: number }
  log: LogEntry[]
  hint: { personId: string; bed: string } | null
  phase: 'play' | 'dayEnd' | 'over'
  nextId: number
}

// ---------------------------------------------------------------------------
// Camp layout. Building → who lives there, as in RULES.md §1.3 (Appendix 1), reduced to four buildings.
// ---------------------------------------------------------------------------
type BuildingDef = { code: string; floors: { capacities: number[]; female?: boolean }[] }
export const BUILDINGS: BuildingDef[] = [
  { code: 'П1', floors: [{ capacities: [1, 1, 2, 2] }, { capacities: [1, 2, 2, 1] }] },
  { code: 'П2', floors: [{ capacities: [4, 4, 3, 2] }, { capacities: [4, 3, 3, 2] }] },
  { code: 'П3', floors: [{ capacities: [3, 3, 2, 2] }, { capacities: [4, 3, 3, 2], female: true }] },
  { code: 'Л1', floors: [{ capacities: [4, 4, 4, 3] }, { capacities: [4, 4, 3, 3] }] },
]
const DEPT_HOME: Record<Dept, string> = { mine: 'Л1', plant: 'П2', energy: 'П2', transport: 'П3', service: 'П3' }

/** S1: the building a person belongs to. Women → П3 (female floor), engineers (ИТР) → П1, others by department. */
export function homeBuilding(p: Pick<Person, 'gender' | 'itr' | 'dept'>): string {
  if (p.gender === 'f') return 'П3'
  if (p.itr) return 'П1'
  return DEPT_HOME[p.dept]
}

export const SOFT_POINTS = { S1: 40, S2: 20, S3: -50, S4: 15, S5: 10, S6: -30 } as const
export const BASE_POINTS = 100
export const H6_PENALTY = 100
export const HINT_COST = 20
export const MOVE_COST = 10

const SETTINGS: Record<Difficulty, { arrivals: [number, number]; eventChance: number; fill: number }> = {
  easy: { arrivals: [3, 5], eventChance: 0.3, fill: 0.4 },
  normal: { arrivals: [5, 8], eventChance: 0.55, fill: 0.5 },
  hard: { arrivals: [7, 10], eventChance: 0.85, fill: 0.6 },
}

// ---------------------------------------------------------------------------
// Seeded RNG (mulberry32) kept inside the state.
// ---------------------------------------------------------------------------
function rand(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0
  let t = s.rng
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const int = (s: GameState, a: number, b: number) => a + Math.floor(rand(s) * (b - a + 1))
const pick = <T,>(s: GameState, xs: readonly T[]): T => xs[Math.floor(rand(s) * xs.length)]
const chance = (s: GameState, p: number) => rand(s) < p

const MALE = ['Айбек', 'Нурлан', 'Эрлан', 'Бакыт', 'Азамат', 'Улан', 'Талант', 'Мирлан', 'Канат', 'Руслан', 'Санжар', 'Адилет', 'Чынгыз', 'Бекзат', 'Тилек', 'Нурбек', 'Самат', 'Данияр']
const FEMALE = ['Айгерим', 'Жибек', 'Нургул', 'Асель', 'Гулзат', 'Айпери', 'Бермет', 'Динара', 'Чолпон', 'Мээрим', 'Аида', 'Камила']
const SURNAMES = ['Асанов', 'Токтосунов', 'Сатаров', 'Жумабеков', 'Мамытов', 'Осмонов', 'Кадыров', 'Турдубаев', 'Исаков', 'Эсенов', 'Борубаев', 'Абдраев', 'Касымов', 'Шаршеев', 'Иманалиев', 'Орозбеков']

function makePerson(s: GameState, until: number, like?: Partial<Person>): Person {
  const gender: Gender = like?.gender ?? (chance(s, 0.1) ? 'f' : 'm')
  const itr = like?.itr ?? chance(s, 0.13)
  const dept: Dept = like?.dept ?? pickDept(s)
  const shift: Shift = like?.shift ?? (itr ? (chance(s, 0.9) ? 'day' : 'night') : chance(s, 0.5) ? 'day' : 'night')
  const group: Group = like?.group ?? (chance(s, 0.5) ? 'A' : 'B')
  const first = gender === 'f' ? pick(s, FEMALE) : pick(s, MALE)
  const last = pick(s, SURNAMES) + (gender === 'f' ? 'а' : '')
  return { id: `p${s.nextId++}`, name: `${last} ${first}`, gender, dept, itr, shift, group, until }
}
function pickDept(s: GameState): Dept {
  const r = rand(s)
  return r < 0.35 ? 'mine' : r < 0.55 ? 'plant' : r < 0.65 ? 'energy' : r < 0.8 ? 'transport' : 'service'
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
export const roomOfBed = (s: GameState, bedCode: string): Room | undefined =>
  s.rooms.find((r) => bedCode.startsWith(`${r.code}-`) && r.beds.some((b) => b.code === bedCode))
export const findBed = (s: GameState, bedCode: string): Bed | undefined => roomOfBed(s, bedCode)?.beds.find((b) => b.code === bedCode)

/** Check one person against one bed: hard rules first (any failure blocks), then soft points. */
export function verdict(s: GameState, p: Person, bedCode: string): Verdict {
  const room = roomOfBed(s, bedCode)
  const bed = room?.beds.find((b) => b.code === bedCode)
  if (!room || !bed) return { allowed: false, points: 0, checks: [] }
  const mates = room.beds.filter((b) => b !== bed && b.occupant).map((b) => b.occupant as Person)
  const checks: Check[] = []

  // Hard
  checks.push(room.repairUntil > s.day ? { code: 'H5', ok: false, params: { day: room.repairUntil } } : { code: 'H5', ok: true })
  if (bed.occupant) checks.push({ code: 'H7', ok: false, params: { name: bed.occupant.name } })
  else if (bed.reserved && bed.reserved.person.id !== p.id && p.until > bed.reserved.from)
    checks.push({ code: 'H7', ok: false, params: { name: bed.reserved.person.name, day: bed.reserved.from } })
  else checks.push({ code: 'H7', ok: true })
  if (p.ownBed) checks.push({ code: 'H3', ok: p.ownBed === bedCode, params: { bed: p.ownBed } })
  checks.push({ code: 'H4', ok: p.gender === 'f' ? room.female : !room.female, params: { gender: p.gender } })
  const other = mates.find((m) => m.shift !== p.shift)
  checks.push(other ? { code: 'H2', ok: false, params: { name: other.name } } : { code: 'H2', ok: true })
  const allowed = checks.every((c) => c.ok)

  // Soft
  const home = homeBuilding(p)
  checks.push(room.building === home ? { code: 'S1', ok: true, points: SOFT_POINTS.S1 } : { code: 'S1', ok: false, points: 0, params: { home } })
  if (mates.length) {
    const sameGroup = mates.every((m) => m.group === p.group)
    checks.push({ code: 'S2', ok: sameGroup, points: sameGroup ? SOFT_POINTS.S2 : 0 })
    const sameDept = mates.every((m) => m.dept === p.dept)
    checks.push({ code: 'S4', ok: sameDept, points: sameDept ? SOFT_POINTS.S4 : 0 })
  }
  if (room.capacity === 1) checks.push({ code: 'S3', ok: p.itr, points: p.itr ? 0 : SOFT_POINTS.S3 })
  checks.push({ code: 'S5', ok: mates.length > 0, points: SOFT_POINTS.S5 * mates.length, params: { n: mates.length } })
  if (bed.reserved && bed.reserved.person.id !== p.id)
    checks.push({ code: 'S6', ok: false, points: SOFT_POINTS.S6, params: { name: bed.reserved.person.name, day: bed.reserved.from } })

  const points = checks.reduce((sum, c) => sum + (c.points ?? 0), 0)
  return { allowed, points, checks }
}

export const allBeds = (s: GameState) => s.rooms.flatMap((r) => r.beds)

/** The best bed for a person right now (highest soft points among allowed beds), or null — then waiting is correct (H6). */
export function bestFor(s: GameState, p: Person): { bed: string; points: number } | null {
  let best: { bed: string; points: number } | null = null
  for (const b of allBeds(s)) {
    if (b.occupant) continue
    const v = verdict(s, p, b.code)
    if (v.allowed && (!best || v.points > best.points)) best = { bed: b.code, points: v.points }
  }
  return best
}

// ---------------------------------------------------------------------------
// Game flow
// ---------------------------------------------------------------------------
const emptyStats = (): Stats => ({ placed: 0, perfect: 0, pointsSum: 0, bestSum: 0, h6: 0, hints: 0, moves: 0, misses: {} })
const clone = (s: GameState): GameState => structuredClone(s)

export function newGame(seed: number, difficulty: Difficulty = 'normal', days = 7): GameState {
  const s: GameState = {
    seed, rng: seed | 0, difficulty, day: 0, days, rooms: [], queue: [], score: 0,
    stats: emptyStats(), today: { ...emptyStats(), scoreStart: 0 }, log: [], hint: null, phase: 'play', nextId: 1,
  }
  for (const b of BUILDINGS) {
    b.floors.forEach((f, fi) => {
      f.capacities.forEach((cap, ri) => {
        const code = `${b.code}-${fi + 1}${String(ri + 1).padStart(2, '0')}`
        s.rooms.push({
          code, building: b.code, floor: fi + 1, female: !!f.female, capacity: cap, repairUntil: 0,
          beds: Array.from({ length: cap }, (_, i) => ({ code: `${code}-${i + 1}`, occupant: null, reserved: null })),
        })
      })
    })
  }
  // The camp is already partly lived in: residents are housed well (best bed), some have shift partners.
  const total = allBeds(s).length
  const target = Math.round(total * SETTINGS[difficulty].fill)
  let tries = 0
  while (allBeds(s).filter((b) => b.occupant).length < target && tries++ < total * 6) {
    const p = makePerson(s, int(s, 2, days + 3))
    const best = bestFor(s, p)
    if (!best || best.points < SOFT_POINTS.S1) continue // only residents that fit their building
    const bed = findBed(s, best.bed)!
    p.earned = best.points
    p.housed = true
    if (p.until <= days && chance(s, 0.45)) p.partner = { ...makePerson(s, 0, p), group: p.group === 'A' ? 'B' : 'A' }
    bed.occupant = p
  }
  // A few free beds are pinned for a partner who is away and comes back later (S6 / H7 by dates).
  const free = allBeds(s).filter((b) => !b.occupant && !roomOfBed(s, b.code)!.female)
  for (let i = 0; i < Math.min(3, free.length); i++) {
    const bed = free.splice(int(s, 0, free.length - 1), 1)[0]
    const room = roomOfBed(s, bed.code)!
    const mate = room.beds.find((b) => b.occupant)?.occupant
    const dept = (Object.keys(DEPT_HOME) as Dept[]).find((d) => DEPT_HOME[d] === room.building)
    const like: Partial<Person> = room.building === 'П1' ? { gender: 'm', itr: true } : { gender: 'm', itr: false, dept }
    const back = makePerson(s, 0, { ...like, ...(mate ? { shift: mate.shift } : {}) })
    bed.reserved = { person: back, from: int(s, 2, days) }
  }
  s.score = 0
  return startDay(s)
}

/** Morning: departures, partners, returns, repairs end, maybe an event, then the bus. Mutates a clone. */
function startDay(prev: GameState): GameState {
  const s = clone(prev)
  s.day += 1
  s.phase = 'play'
  s.hint = null
  s.today = { ...emptyStats(), scoreStart: s.score }
  s.log.push({ day: s.day, kind: 'day' })
  for (const p of s.queue) p.reason = 'waiting'

  // Departures; a leaving shift partner hands the bed over (H3).
  let gone = 0
  for (const bed of allBeds(s)) {
    const p = bed.occupant
    if (!p || p.until > s.day) continue
    bed.occupant = null
    gone++
    if (p.partner) {
      const partner: Person = { ...p.partner, until: s.day + int(s, 4, 8), ownBed: bed.code, reason: 'partner' }
      bed.reserved = { person: partner, from: s.day }
      s.queue.push(partner)
      s.log.push({ day: s.day, kind: 'partner', params: { name: partner.name, bed: bed.code, prev: p.name } })
    }
  }
  if (gone) s.log.push({ day: s.day, kind: 'departures', params: { n: gone } })

  // Partners returning to their pinned bed.
  for (const bed of allBeds(s)) {
    const r = bed.reserved
    if (!r || r.from !== s.day || s.queue.some((q) => q.id === r.person.id)) continue
    const p: Person = { ...r.person, until: s.day + int(s, 4, 8), ownBed: bed.code, reason: 'returning' }
    r.person = p
    s.queue.push(p)
    s.log.push({ day: s.day, kind: 'returning', params: { name: p.name, bed: bed.code } })
  }

  // Repairs end.
  for (const room of s.rooms) {
    if (room.repairUntil && room.repairUntil <= s.day) {
      room.repairUntil = 0
      s.log.push({ day: s.day, kind: 'repairDone', params: { room: room.code } })
    }
  }

  // An event (not on the first day).
  if (s.day > 1 && chance(s, SETTINGS[s.difficulty].eventChance)) {
    if (chance(s, 0.5)) burstPipe(s)
    else shiftChange(s)
  }

  // The bus.
  const [a, b] = SETTINGS[s.difficulty].arrivals
  const n = int(s, a, b)
  for (let i = 0; i < n; i++) s.queue.push({ ...makePerson(s, s.day + int(s, 3, 9)), reason: 'arrival' })
  s.log.push({ day: s.day, kind: 'arrivals', params: { n } })
  return s
}

function burstPipe(s: GameState) {
  const rooms = s.rooms.filter((r) => !r.repairUntil && r.beds.some((b) => b.occupant))
  if (!rooms.length) return
  const room = pick(s, rooms)
  room.repairUntil = s.day + 2
  const evicted: string[] = []
  for (const bed of room.beds) {
    if (bed.occupant) {
      s.queue.push({ ...bed.occupant, reason: 'repair', earned: 0, ownBed: undefined })
      evicted.push(bed.occupant.name)
      bed.occupant = null
    }
    bed.reserved = null // the pinned bed is gone for now; the partner will be housed like everyone else
  }
  for (const q of s.queue) if (q.ownBed?.startsWith(`${room.code}-`)) q.ownBed = undefined
  s.log.push({ day: s.day, kind: 'repair', params: { room: room.code, n: evicted.length, day: room.repairUntil } })
}

function shiftChange(s: GameState) {
  const beds = allBeds(s).filter((b) => b.occupant && !b.occupant.itr)
  if (!beds.length) return
  const bed = pick(s, beds)
  const p = bed.occupant!
  p.shift = p.shift === 'day' ? 'night' : 'day'
  if (p.partner) p.partner.shift = p.shift
  const room = roomOfBed(s, bed.code)!
  const conflict = room.beds.some((b) => b !== bed && b.occupant && b.occupant.shift !== p.shift)
  if (conflict) {
    bed.occupant = null
    s.queue.push({ ...p, reason: 'shift', earned: 0, ownBed: undefined })
    s.log.push({ day: s.day, kind: 'shift', params: { name: p.name, room: room.code } })
  } else {
    s.log.push({ day: s.day, kind: 'shiftOk', params: { name: p.name, room: room.code } })
  }
}

/** House a person. Refused (state unchanged) when a hard rule fails. */
export function place(prev: GameState, personId: string, bedCode: string): { state: GameState; verdict: Verdict } {
  const p0 = prev.queue.find((q) => q.id === personId)
  if (!p0 || prev.phase !== 'play') return { state: prev, verdict: { allowed: false, points: 0, checks: [] } }
  const v = verdict(prev, p0, bedCode)
  if (!v.allowed) return { state: prev, verdict: v }
  const best = bestFor(prev, p0)
  const s = clone(prev)
  const p = s.queue.find((q) => q.id === personId)!
  s.queue = s.queue.filter((q) => q.id !== personId)
  const bed = findBed(s, bedCode)!
  if (bed.reserved?.person.id === p.id) bed.reserved = null
  bed.occupant = { ...p, reason: undefined, earned: v.points, housed: true }
  const gain = v.points + (p.housed ? 0 : BASE_POINTS)
  s.score += gain
  for (const st of [s.stats, s.today]) {
    st.placed++
    st.pointsSum += v.points
    st.bestSum += best?.points ?? v.points
    if (v.points >= (best?.points ?? v.points)) st.perfect++
    else for (const c of v.checks) if (!c.ok && c.code.startsWith('S')) st.misses[c.code as SoftCode] = (st.misses[c.code as SoftCode] ?? 0) + 1
  }
  if (s.hint?.personId === personId) s.hint = null
  return { state: s, verdict: v }
}

/** Move a resident back to the queue (to re-house them better). Costs the bed's points and MOVE_COST. */
export function evict(prev: GameState, bedCode: string): GameState {
  const bed0 = findBed(prev, bedCode)
  if (!bed0?.occupant || prev.phase !== 'play') return prev
  const s = clone(prev)
  const bed = findBed(s, bedCode)!
  const p = bed.occupant!
  bed.occupant = null
  // A pinned bed stays pinned for its owner (H3).
  if (p.ownBed === bedCode) bed.reserved = { person: p, from: s.day }
  s.score -= (p.earned ?? 0) + MOVE_COST
  s.stats.moves++
  s.today.moves++
  s.queue.unshift({ ...p, reason: 'moved', earned: 0 })
  s.log.push({ day: s.day, kind: 'moved', params: { name: p.name, bed: bedCode } })
  return s
}

/** Show the best bed for a person (costs HINT_COST). Null when there is no valid bed. */
export function hint(prev: GameState, personId: string): GameState {
  const p = prev.queue.find((q) => q.id === personId)
  if (!p || prev.phase !== 'play') return prev
  const best = bestFor(prev, p)
  const s = clone(prev)
  s.score -= HINT_COST
  s.stats.hints++
  s.today.hints++
  s.hint = best ? { personId, bed: best.bed } : null
  s.log.push({ day: s.day, kind: 'hint', params: { name: p.name, bed: best?.bed ?? '—' } })
  return s
}

/** Evening: everyone left in the queue is checked — a valid bed existed → −100 (H6), none → correctly waits. */
export function endDay(prev: GameState): GameState {
  if (prev.phase !== 'play') return prev
  const s = clone(prev)
  for (const p of s.queue) {
    if (bestFor(s, p)) {
      s.score -= H6_PENALTY
      s.stats.h6++
      s.today.h6++
      s.log.push({ day: s.day, kind: 'h6', params: { name: p.name } })
    } else {
      s.log.push({ day: s.day, kind: 'deferred', params: { name: p.name } })
    }
  }
  s.hint = null
  s.phase = s.day >= s.days ? 'over' : 'dayEnd'
  return s
}

/** After the day report: the next morning. */
export function nextDay(prev: GameState): GameState {
  return prev.phase === 'dayEnd' ? startDay(prev) : prev
}

/** Accuracy 0..100: chosen beds vs the best ones (the +100 per person is counted on both sides). */
export function accuracy(st: Pick<Stats, 'placed' | 'pointsSum' | 'bestSum'>): number {
  if (!st.placed) return 100
  const got = st.pointsSum + BASE_POINTS * st.placed
  const max = st.bestSum + BASE_POINTS * st.placed
  return max <= 0 ? 100 : Math.max(0, Math.min(100, Math.round((100 * got) / max)))
}

/** 0–3 stars for the week. */
export function stars(s: GameState): number {
  if (!s.stats.placed) return 0
  const acc = accuracy(s.stats)
  if (acc >= 95 && s.stats.h6 === 0) return 3
  if (acc >= 80 && s.stats.h6 <= 2) return 2
  return 1
}

export function occupancy(s: GameState): { busy: number; total: number } {
  const beds = s.rooms.filter((r) => !r.repairUntil).flatMap((r) => r.beds)
  return { busy: beds.filter((b) => b.occupant).length, total: beds.length }
}
