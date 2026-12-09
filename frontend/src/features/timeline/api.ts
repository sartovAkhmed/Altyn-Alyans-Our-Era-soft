import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import { housingKeys, type Person, type StayStatus } from '@/features/housing-shared'
import type { Shortage } from './geometry'

export type TimelineBed = { id: number; code: string; room_code: string; building_code: string; floor_is_female: boolean }
export type TimelineItem = {
  bed_id: number
  stay_id: number
  person: Person
  date_from: string
  date_to: string
  status: StayStatus
  kind: 'employee' | 'guest'
}
export type Timeline = { from: string; to: string; beds: TimelineBed[]; items: TimelineItem[]; shortages: Shortage[] }

export function useTimeline(params: { camp: number | null; building: number | null; from: string; to: string }) {
  return useQuery({
    queryKey: housingKeys.timeline(params),
    enabled: params.camp != null && params.from < params.to,
    queryFn: () => api.get<Timeline>('timeline', params),
    placeholderData: (prev) => prev,
  })
}
