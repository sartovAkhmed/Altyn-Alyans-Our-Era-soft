// Pure helpers for service requests (unit-tested in helpers.test.ts).
import type { Category, RequestStatus, ServiceRequest } from './types'

/** Order of the category tiles on the "new request" screen (docs/design, screen "Новая заявка"). */
export const CATEGORIES: Category[] = ['broken', 'water_heat', 'cleaning', 'bedding', 'noise', 'other']

export const MAX_DESCRIPTION = 1000
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export const isActive = (s: RequestStatus) => s === 'accepted' || s === 'in_progress'

/** Filled segments of the three-step progress bar: accepted, in progress, done. */
export function stepsFor(s: RequestStatus): number {
  return s === 'accepted' ? 1 : s === 'in_progress' ? 2 : s === 'done' ? 3 : 0
}

/** Active requests first, finished and cancelled ones after, newest first in both lists. */
export function splitRequests(list: ServiceRequest[]) {
  const byNew = (a: ServiceRequest, b: ServiceRequest) => b.created_at.localeCompare(a.created_at)
  return {
    active: list.filter((r) => isActive(r.status)).sort(byNew),
    finished: list.filter((r) => !isActive(r.status)).sort(byNew),
  }
}

/** Statuses a handler may move a request to: forward only (RQ3). */
export function nextStatuses(s: RequestStatus): RequestStatus[] {
  return s === 'accepted' ? ['in_progress', 'done'] : s === 'in_progress' ? ['done'] : []
}

/** Client-side RQ4 check before upload; the server checks the real content again. */
export function photoProblem(file: { size: number; type: string }): 'size' | 'type' | null {
  if (file.size > MAX_PHOTO_BYTES) return 'size'
  if (!PHOTO_TYPES.includes(file.type)) return 'type'
  return null
}
