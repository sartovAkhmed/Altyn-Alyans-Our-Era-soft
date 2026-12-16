import { describe, expect, it } from 'vitest'
import {
  BASE_POINTS, H6_PENALTY, HINT_COST, MOVE_COST, SOFT_POINTS, accuracy, allBeds, bestFor, endDay, evict, findBed,
  hint, homeBuilding, newGame, nextDay, place, roomOfBed, stars, verdict, type GameState, type Person,
} from './engine'

const man = (over: Partial<Person> = {}): Person => ({
  id: 'x', name: 'Тестов Тест', gender: 'm', dept: 'plant', itr: false, shift: 'day', group: 'A', until: 5, ...over,
})
/** An empty camp on day 1 (no residents, no queue). */
function empty(): GameState {
  const s = newGame(1)
  for (const b of allBeds(s)) { b.occupant = null; b.reserved = null }
  s.queue = []
  return s
}
const freeBedIn = (s: GameState, room: string) => s.rooms.find((r) => r.code === room)!.beds.find((b) => !b.occupant)!.code

describe('commandant game: hard rules block a bed', () => {
  it('test_h4_women_only_on_female_floor', () => {
    const s = empty()
    expect(verdict(s, man({ gender: 'f' }), 'П3-101-1').allowed).toBe(false)
    expect(verdict(s, man({ gender: 'f' }), 'П3-201-1').allowed).toBe(true)
    expect(verdict(s, man(), 'П3-201-1').checks.find((c) => c.code === 'H4')?.ok).toBe(false)
  })
  it('test_h2_day_and_night_not_in_one_room', () => {
    const s = empty()
    findBed(s, 'П2-101-1')!.occupant = man({ id: 'n', shift: 'night' })
    const v = verdict(s, man(), 'П2-101-2')
    expect(v.allowed).toBe(false)
    expect(v.checks.find((c) => c.code === 'H2')?.ok).toBe(false)
  })
  it('test_h3_pinned_bed_is_the_only_bed', () => {
    const s = empty()
    const p = man({ ownBed: 'П2-102-1' })
    expect(verdict(s, p, 'П2-101-1').allowed).toBe(false)
    expect(verdict(s, p, 'П2-102-1').allowed).toBe(true)
  })
  it('test_h5_room_under_repair', () => {
    const s = empty()
    s.rooms.find((r) => r.code === 'П2-101')!.repairUntil = s.day + 1
    expect(verdict(s, man(), 'П2-101-1').checks.find((c) => c.code === 'H5')?.ok).toBe(false)
  })
  it('test_h7_busy_bed_and_dates_of_a_pinned_bed', () => {
    const s = empty()
    findBed(s, 'П2-101-1')!.occupant = man({ id: 'o' })
    expect(verdict(s, man(), 'П2-101-1').allowed).toBe(false)
    findBed(s, 'П2-102-1')!.reserved = { person: man({ id: 'r', name: 'Сменщик' }), from: 4 }
    expect(verdict(s, man({ until: 6 }), 'П2-102-1').allowed).toBe(false) // stays past the return day
    const short = verdict(s, man({ until: 4 }), 'П2-102-1') // leaves the day the partner returns: [from, to)
    expect(short.allowed).toBe(true)
    expect(short.checks.find((c) => c.code === 'S6')?.points).toBe(SOFT_POINTS.S6)
  })
})

describe('commandant game: soft rules give points', () => {
  it('test_s1_building_matches_department', () => {
    expect(homeBuilding(man({ dept: 'mine' }))).toBe('Л1')
    expect(homeBuilding(man({ itr: true, dept: 'mine' }))).toBe('П1')
    expect(homeBuilding(man({ gender: 'f', itr: true }))).toBe('П3')
    const s = empty()
    expect(verdict(s, man(), 'П2-101-1').points - verdict(s, man(), 'Л1-101-1').points).toBe(SOFT_POINTS.S1)
  })
  it('test_s2_s4_s5_same_group_same_department_fill_started_rooms', () => {
    const s = empty()
    findBed(s, 'П2-101-1')!.occupant = man({ id: 'a' })
    const v = verdict(s, man(), 'П2-101-2')
    expect(v.points).toBe(SOFT_POINTS.S1 + SOFT_POINTS.S2 + SOFT_POINTS.S4 + SOFT_POINTS.S5)
    expect(bestFor(s, man())?.bed).toBe('П2-101-2')
  })
  it('test_s3_single_room_only_for_itr', () => {
    const s = empty()
    expect(verdict(s, man(), 'П1-101-1').checks.find((c) => c.code === 'S3')?.points).toBe(SOFT_POINTS.S3)
    expect(verdict(s, man({ itr: true }), 'П1-101-1').checks.find((c) => c.code === 'S3')?.ok).toBe(true)
  })
})

describe('commandant game: flow and score', () => {
  it('is deterministic for a seed and every bed of a new camp is valid', () => {
    const a = newGame(42)
    expect(JSON.stringify(newGame(42))).toBe(JSON.stringify(a))
    expect(a.day).toBe(1)
    expect(a.queue.length).toBeGreaterThanOrEqual(5)
    for (const b of allBeds(a)) {
      if (!b.occupant) continue
      const room = roomOfBed(a, b.code)!
      expect(b.occupant.gender === 'f').toBe(room.female)
      expect(room.beds.filter((x) => x.occupant).every((x) => x.occupant!.shift === b.occupant!.shift)).toBe(true)
    }
  })
  it('placing pays +100 once plus soft points; a blocked bed changes nothing', () => {
    let s = empty()
    s.queue = [man({ id: 'q' })]
    const bad = place(s, 'q', 'П3-201-1')
    expect(bad.verdict.allowed).toBe(false)
    expect(bad.state).toBe(s)
    const ok = place(s, 'q', 'П2-101-1')
    s = ok.state
    expect(s.score).toBe(BASE_POINTS + ok.verdict.points)
    expect(s.queue).toHaveLength(0)
    s = evict(s, 'П2-101-1')
    expect(s.score).toBe(BASE_POINTS - MOVE_COST)
    const again = place(s, 'q', 'П2-101-1')
    expect(again.state.score).toBe(BASE_POINTS - MOVE_COST + again.verdict.points) // no second +100
  })
  it('test_h6_waiting_is_free_only_when_no_bed_fits', () => {
    let s = empty()
    s.queue = [man({ id: 'q' })]
    s = endDay(s)
    expect(s.score).toBe(-H6_PENALTY)
    let t = empty()
    for (const b of allBeds(t)) if (!roomOfBed(t, b.code)!.female) b.occupant = man({ id: b.code })
    t.queue = [man({ id: 'q' })]
    t = endDay(t)
    expect(t.score).toBe(0)
    expect(t.log.at(-1)?.kind).toBe('deferred')
  })
  it('hint costs points and shows the best bed', () => {
    const s = empty()
    s.queue = [man({ id: 'q', dept: 'mine' })]
    const h = hint(s, 'q')
    expect(h.score).toBe(-HINT_COST)
    expect(h.hint?.bed.startsWith('Л1-')).toBe(true)
  })
  it('a leaving shift partner hands the bed over (H3), a week ends with stars', () => {
    let s = empty()
    const bed = freeBedIn(s, 'П2-101')
    findBed(s, bed)!.occupant = man({ id: 'o', until: 2, partner: man({ id: 'pp', name: 'Партнёр', group: 'B' }) })
    s.queue = []
    s = nextDay(endDay(s))
    const partner = s.queue.find((q) => q.id === 'pp')!
    expect(partner.ownBed).toBe(bed)
    expect(findBed(s, bed)!.reserved?.person.id).toBe('pp')
    expect(verdict(s, man({ id: 'z', until: 9 }), bed).allowed).toBe(false)
    // Play a whole week greedily: house everyone in the best bed.
    let g = newGame(7)
    while (g.phase !== 'over') {
      for (const p of [...g.queue]) {
        const b = bestFor(g, p)
        if (b) g = place(g, p.id, b.bed).state
      }
      g = endDay(g)
      if (g.phase === 'dayEnd') g = nextDay(g)
    }
    expect(g.day).toBe(7)
    expect(accuracy(g.stats)).toBe(100)
    expect(g.stats.h6).toBe(0)
    expect(stars(g)).toBe(3)
  })
})
