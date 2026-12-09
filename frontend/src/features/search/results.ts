// Pure helpers of the Ctrl+K palette: flatten grouped results and build target URLs.
import { personKey } from '@/features/housing-shared'
import type { SearchResult } from './api'

export type Hit =
  | { kind: 'person'; key: string; item: SearchResult['people'][number] }
  | { kind: 'room'; key: string; item: SearchResult['rooms'][number] }
  | { kind: 'booking'; key: string; item: SearchResult['bookings'][number] }

export function flattenResults(r: SearchResult | undefined): Hit[] {
  if (!r) return []
  return [
    ...(r.people ?? []).map((item) => ({ kind: 'person' as const, key: `p-${item.type}-${item.id}`, item })),
    ...(r.rooms ?? []).map((item) => ({ kind: 'room' as const, key: `r-${item.id}`, item })),
    ...(r.bookings ?? []).map((item) => ({ kind: 'booking' as const, key: `b-${item.id}`, item })),
  ]
}

/** Where a hit leads: floor map with the person/room selected, or the guests page for a booking. */
export function hitUrl(h: Hit): string {
  switch (h.kind) {
    case 'person':
      return `/floor-map?person=${personKey(h.item)}`
    case 'room':
      return `/floor-map?floor=${h.item.floor_id}&room=${h.item.id}`
    case 'booking':
      return `/guests?booking=${h.item.id}`
  }
}

/** Keyboard navigation with wrap-around. */
export function moveIndex(current: number, delta: number, total: number): number {
  if (total <= 0) return 0
  return (((current + delta) % total) + total) % total
}
