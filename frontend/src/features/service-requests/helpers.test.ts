import { isActive, nextStatuses, photoProblem, splitRequests, stepsFor } from './helpers'
import type { ServiceRequest } from './types'

const req = (id: number, status: ServiceRequest['status'], created_at: string): ServiceRequest => ({
  id, status, created_at, category: 'broken', description: 'x', location: 'П1-201', has_photo: false, author_name: 'A', camp: 1,
  camp_name: null, resolution_comment: '', updated_at: created_at, done_at: null,
})

test('progress bar fills one segment per step and none for cancelled', () => {
  expect(['accepted', 'in_progress', 'done', 'cancelled'].map((s) => stepsFor(s as ServiceRequest['status']))).toEqual([1, 2, 3, 0])
})

test('active statuses are accepted and in progress only', () => {
  expect(isActive('accepted') && isActive('in_progress')).toBe(true)
  expect(isActive('done') || isActive('cancelled')).toBe(false)
})

test('requests split into active and finished, newest first', () => {
  const { active, finished } = splitRequests([
    req(1, 'done', '2026-12-05T10:00:00Z'),
    req(2, 'accepted', '2026-12-08T10:00:00Z'),
    req(3, 'in_progress', '2026-12-09T10:00:00Z'),
    req(4, 'cancelled', '2026-12-07T10:00:00Z'),
  ])
  expect(active.map((r) => r.id)).toEqual([3, 2])
  expect(finished.map((r) => r.id)).toEqual([4, 1])
})

test('rq3: a handler can only move a request forward', () => {
  expect(nextStatuses('accepted')).toEqual(['in_progress', 'done'])
  expect(nextStatuses('in_progress')).toEqual(['done'])
  expect(nextStatuses('done')).toEqual([])
  expect(nextStatuses('cancelled')).toEqual([])
})

test('rq4: photo must be a small jpeg, png or webp', () => {
  expect(photoProblem({ size: 1000, type: 'image/png' })).toBeNull()
  expect(photoProblem({ size: 6 * 1024 * 1024, type: 'image/jpeg' })).toBe('size')
  expect(photoProblem({ size: 1000, type: 'image/gif' })).toBe('type')
})
