import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { Person } from '@/features/housing-shared'

export type SearchResult = {
  people: (Person & { bed_code?: string | null })[]
  rooms: { id: number; code: string; floor_id: number }[]
  bookings: { id: number; external_id: string | null; full_name: string }[]
}

export function useSearch(q: string) {
  return useQuery({
    queryKey: ['search', q],
    enabled: q.length >= 2,
    queryFn: ({ signal }) => api.get<SearchResult>('search', { q }, { signal }),
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  })
}
