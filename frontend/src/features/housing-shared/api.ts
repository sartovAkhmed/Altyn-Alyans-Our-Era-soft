// Typed TanStack Query hooks for the housing API (docs/API.md). Shared across housing screens.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'
import type {
  BedCardData,
  Building,
  Camp,
  CheckResult,
  Floor,
  Paginated,
  PendingDecision,
  PersonRef,
  Stay,
} from './types'

export const housingKeys = {
  camps: ['camps'] as const,
  buildings: (camp: number | null) => ['buildings', camp] as const,
  floors: (building: number | null) => ['floors', building] as const,
  floorMap: (floor: number | null, date: string) => ['floor-map', floor, date] as const,
  bed: (id: number | null, date?: string) => ['bed-card', id, date ?? ''] as const,
  pending: (camp: number | null, kind?: string) => ['pending-decisions', camp, kind ?? ''] as const,
  stays: (params: Record<string, unknown>) => ['stays', params] as const,
  timeline: (params: Record<string, unknown>) => ['timeline', params] as const,
  check: (person: PersonRef, bedId: number, from: string, to: string, stayId?: number) =>
    ['stay-check', person.type, person.id, bedId, from, to, stayId ?? 0] as const,
}

/** Accept both plain arrays and `{count, results}` pages. */
export function unwrapList<T>(data: T[] | Paginated<T> | null | undefined): T[] {
  if (!data) return []
  return Array.isArray(data) ? data : (data.results ?? [])
}

export function useCamps() {
  return useQuery({
    queryKey: housingKeys.camps,
    queryFn: async () => unwrapList(await api.get<Camp[] | Paginated<Camp>>('camps')),
    staleTime: 5 * 60_000,
  })
}

export function useBuildings(camp: number | null) {
  return useQuery({
    queryKey: housingKeys.buildings(camp),
    enabled: camp != null,
    queryFn: async () => unwrapList(await api.get<Building[] | Paginated<Building>>('buildings', { camp })),
    staleTime: 5 * 60_000,
  })
}

export function useFloors(building: number | null) {
  return useQuery({
    queryKey: housingKeys.floors(building),
    enabled: building != null,
    queryFn: async () => unwrapList(await api.get<Floor[] | Paginated<Floor>>('floors', { building })),
    staleTime: 5 * 60_000,
  })
}

export function useBedCard(bedId: number | null, date?: string) {
  return useQuery({
    queryKey: housingKeys.bed(bedId, date),
    enabled: bedId != null,
    queryFn: () => api.get<BedCardData>(`beds/${bedId}/card`, { date }),
  })
}

export function usePendingDecisions(camp: number | null, kind?: string) {
  return useQuery({
    queryKey: housingKeys.pending(camp, kind),
    queryFn: async () =>
      unwrapList(
        await api.get<PendingDecision[] | Paginated<PendingDecision>>('pending-decisions', {
          camp,
          kind: kind || undefined,
          resolved: 'false',
        }),
      ),
  })
}

export type StaysParams = { date?: string; camp?: number | null; building?: number | null; status?: string; person?: string }

export function useStays(params: StaysParams, enabled = true) {
  return useQuery({
    queryKey: housingKeys.stays(params),
    enabled,
    queryFn: async () => {
      // `stays` is paginated (max page_size 500): collect all pages.
      const out: Stay[] = []
      for (let page = 1; page <= 20; page++) {
        const data = await api.get<Stay[] | Paginated<Stay>>('stays', { ...params, page, page_size: 500 })
        if (Array.isArray(data)) return data
        out.push(...data.results)
        if (!data.results.length || out.length >= data.count) break
      }
      return out
    },
  })
}

/** Dry-run check of a placement (no changes). Cached per (person, bed, dates). */
export function fetchCheck(
  qc: QueryClient,
  body: { person: PersonRef; bed_id: number; date_from: string; date_to: string; stay_id?: number },
) {
  return qc.fetchQuery({
    queryKey: housingKeys.check(body.person, body.bed_id, body.date_from, body.date_to, body.stay_id),
    queryFn: () => api.post<CheckResult>('stays/check', body),
    staleTime: 60_000,
  })
}

export function useStayCheck(
  body: { person: PersonRef; bed_id: number; date_from: string; date_to: string; stay_id?: number } | null,
) {
  return useQuery({
    queryKey: body
      ? housingKeys.check(body.person, body.bed_id, body.date_from, body.date_to, body.stay_id)
      : ['stay-check', 'none'],
    enabled: !!body && body.date_from < body.date_to,
    queryFn: () => api.post<CheckResult>('stays/check', body),
    staleTime: 60_000,
    retry: false,
  })
}

/** Everything that may change after a housing mutation. */
export function invalidateHousing(qc: QueryClient) {
  for (const key of ['floor-map', 'bed-card', 'pending-decisions', 'stays', 'timeline', 'stay-check', 'candidates', 'dashboard']) {
    void qc.invalidateQueries({ queryKey: [key] })
  }
}

function useHousingMutation<V, R = unknown>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => invalidateHousing(qc) })
}

export type AssignBody = { person: PersonRef; bed_id: number; date_from: string; date_to: string; reason?: string }
export type MoveBody = { stay_id: number; bed_id: number; date_from?: string; reason?: string }

export const useAssignStay = () => useHousingMutation((b: AssignBody) => api.post<Stay>('stays/assign', b))
export const useMoveStay = () => useHousingMutation((b: MoveBody) => api.post<Stay>('stays/move', b))
export const useConfirmStay = () => useHousingMutation((id: number) => api.post<Stay>(`stays/${id}/confirm`))
export const useConfirmBulk = () =>
  useHousingMutation((b: { ids?: number[]; camp?: number | null; import_batch?: number }) =>
    api.post<{ confirmed: number }>('stays/confirm-bulk', b),
  )
export const useCheckoutStay = () =>
  useHousingMutation((v: { id: number; date: string; reason: string }) => api.post<Stay>(`stays/${v.id}/checkout`, { date: v.date, reason: v.reason }))
export const useExtendStay = () =>
  useHousingMutation((v: { id: number; date_to: string; reason: string }) =>
    api.post<Stay>(`stays/${v.id}/extend`, { date_to: v.date_to, reason: v.reason }),
  )
export const useCancelStay = () =>
  useHousingMutation((v: { id: number; reason: string }) => api.post<Stay>(`stays/${v.id}/cancel`, { reason: v.reason }))
export const useResolveDecision = () =>
  useHousingMutation((v: { id: number; resolution: string }) => api.post(`pending-decisions/${v.id}/resolve`, { resolution: v.resolution }))
