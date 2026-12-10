import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { ObjectRef } from './codes'

export type AuditEntry = {
  id: number
  actor: number | null
  actor_name: string | null
  action: string
  object_type: string
  object_id: string
  camp: number | null
  before: unknown
  after: unknown
  reason: string
  at: string
  /** How people call the object ("П1-209-2", "Асанов Медер"); null when unknown. */
  object_label?: string | null
  /** Where to open it on the floor map. */
  object_ref?: ObjectRef | null
}

export type AuditFilters = { object_type?: string; object_id?: string; actor?: string; action?: string; from?: string; to?: string; q?: string; page: number }
export const PAGE_SIZE = 25

export const useAudit = (f: AuditFilters) =>
  useQuery({
    queryKey: ['audit', f],
    placeholderData: keepPreviousData,
    queryFn: () => api.get<{ count: number; results: AuditEntry[] }>('audit', { ...f, page_size: PAGE_SIZE }),
  })
