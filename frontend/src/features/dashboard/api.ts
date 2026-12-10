import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { ObjectRef } from '@/features/audit/codes'

export type AuditEntry = {
  id?: number
  actor_name: string | null
  action: string
  object_type: string
  object_id: string | number
  before?: unknown
  after?: unknown
  reason?: string
  at: string
  object_label?: string | null
  object_ref?: ObjectRef | null
}

export type DashboardData = {
  occupancy: { camp_id: number; camp: string; building: string; beds: number; occupied: number; free: number }[]
  arrivals_7d: { date: string; arrivals: number; departures: number }[]
  pending: { total: number; by_kind: Record<string, number> }
  sport_today: { session_id: number; name: string; starts_at: string; booked: number; capacity: number }[]
  recent_audit: AuditEntry[]
  occupancy_30d: { date: string; occupied: number; total: number }[]
  sport_weekly: { week: string; attended: number; no_show: number }[]
  import_funnel: { uploaded: number; allocated: number; pending: number }
}

export function useDashboard(camp?: number) {
  return useQuery({ queryKey: ['dashboard', camp ?? null], queryFn: () => api.get<DashboardData>('dashboard', { camp }), refetchInterval: 120_000 })
}
