import { barGeometry, busyGrid, freeDays, freePerDay, monthSpans, shortageRuns, visibleRows } from './geometry'

describe('barGeometry', () => {
  it('positions a stay inside the range', () => {
    expect(barGeometry('2026-12-14', '2026-12-20', '2026-12-10', '2027-01-09', 10)).toEqual({
      left: 40,
      width: 60,
      clippedStart: false,
      clippedEnd: false,
    })
  })
  it('clips stays crossing the range edges', () => {
    expect(barGeometry('2026-12-01', '2026-12-12', '2026-12-10', '2026-12-20', 10)).toMatchObject({ left: 0, width: 20, clippedStart: true })
    expect(barGeometry('2026-12-18', '2027-01-20', '2026-12-10', '2026-12-20', 10)).toMatchObject({ left: 80, width: 20, clippedEnd: true })
  })
  it('returns null outside the range (half-open)', () => {
    expect(barGeometry('2026-12-01', '2026-12-10', '2026-12-10', '2026-12-20', 10)).toBeNull()
    expect(barGeometry('2026-12-20', '2026-12-25', '2026-12-10', '2026-12-20', 10)).toBeNull()
  })
})

describe('visibleRows', () => {
  it('renders only rows in the viewport plus overscan', () => {
    expect(visibleRows(0, 280, 44, 28, 600, 2)).toEqual({ start: 0, end: 12 })
    expect(visibleRows(44 + 28 * 100, 280, 44, 28, 600, 2)).toEqual({ start: 98, end: 112 })
    expect(visibleRows(1e6, 280, 44, 28, 600, 2).end).toBe(600)
  })
})

test('shortageRuns merges consecutive days (guest group 14–20.12 needs 50, free 49)', () => {
  const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']
  const runs = shortageRuns([
    ...days.map((date) => ({ date, kind: 'guest', needed: 50, free: 49, missing: 1 })),
    { date: '2026-12-22', kind: 'guest', needed: 10, free: 20, missing: 0 },
    { date: '2026-12-28', kind: 'female', needed: 4, free: 3, missing: 1 },
  ])
  expect(runs).toEqual([
    { kind: 'guest', from: '2026-12-14', to: '2026-12-20', needed: 50, free: 49, missing: 1 },
    { kind: 'female', from: '2026-12-28', to: '2026-12-29', needed: 4, free: 3, missing: 1 },
  ])
})

describe('monthSpans', () => {
  it('splits days into month bands', () => {
    expect(monthSpans(['2026-12-30', '2026-12-31', '2027-01-01'])).toEqual([
      { month: '2026-12', start: 0, length: 2 },
      { month: '2027-01', start: 2, length: 1 },
    ])
  })
})

describe('busyGrid / freePerDay / freeDays', () => {
  const items = [
    { bed_id: 1, date_from: '2026-12-01', date_to: '2026-12-12' }, // clipped at start
    { bed_id: 2, date_from: '2026-12-11', date_to: '2026-12-30' }, // clipped at end
    { bed_id: 9, date_from: '2026-12-10', date_to: '2026-12-11' }, // unknown bed is ignored
  ]
  const grid = busyGrid([1, 2, 3], items, '2026-12-10', 4)
  it('marks half-open stay days as busy', () => {
    expect([...grid.get(1)!]).toEqual([1, 1, 0, 0])
    expect([...grid.get(2)!]).toEqual([0, 1, 1, 1])
    expect([...grid.get(3)!]).toEqual([0, 0, 0, 0])
  })
  it('counts free beds per day and free days per bed', () => {
    expect(freePerDay(grid, 4)).toEqual([2, 1, 2, 2])
    expect(freeDays(grid.get(1), 4)).toBe(2)
    expect(freeDays(grid.get(2), 4)).toBe(1)
    expect(freeDays(undefined, 4)).toBe(4)
  })
})
