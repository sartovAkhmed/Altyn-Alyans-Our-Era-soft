import type { SearchResult } from './api'
import { flattenResults, hitUrl, moveIndex } from './results'

const res: SearchResult = {
  people: [{ type: 'employee', id: 7, full_name: 'Иванов', tab_number: '1002', bed_code: 'П1-201-1' } as SearchResult['people'][number]],
  rooms: [{ id: 3, code: 'П1-201', floor_id: 12 }],
  bookings: [{ id: 9, external_id: 'Г-003', full_name: 'Петров' }],
}

test('flattens groups in order people → rooms → bookings', () => {
  expect(flattenResults(res).map((h) => h.kind)).toEqual(['person', 'room', 'booking'])
  expect(flattenResults(undefined)).toEqual([])
})

test('builds target URLs', () => {
  const [p, r, b] = flattenResults(res)
  expect(hitUrl(p)).toBe('/floor-map?person=employee:7')
  expect(hitUrl(r)).toBe('/floor-map?floor=12&room=3')
  expect(hitUrl(b)).toBe('/guests?booking=9')
})

test('keyboard navigation wraps around', () => {
  expect(moveIndex(0, -1, 3)).toBe(2)
  expect(moveIndex(2, 1, 3)).toBe(0)
  expect(moveIndex(0, 1, 0)).toBe(0)
})
