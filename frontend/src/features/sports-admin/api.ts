import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { Layout, LayoutTemplate } from '../sports-worker/types'

export type Camp = { id: number; name: string }
export type SportObject = { id: number; name: string; camp: number; layout_template: LayoutTemplate; layout: Layout | null; capacity: number }
export type ActivityType = { id: number; name: string; requires_booking: boolean; has_instructor: boolean; cancel_window_minutes: number }
export type Section = { id: number; name: string; sport_object: number; activity_type: number; instructor: number | null; instructor_name: string; capacity_override: number | null; cancel_window_minutes: number | null; teams_count?: number | null; team_size?: number | null; is_active: boolean; camp?: number; object_name?: string; activity_type_name?: string; capacity?: number }
/** weekday: 0 = Monday .. 6 = Sunday; start/end are HH:MM:SS. */
export type ScheduleTemplate = { id: number; section: number; weekday: number; start: string; end: string }
export type AdminSession = { id: number; section: { id: number; name: string } | number; starts_at: string; ends_at: string; capacity: number; booked: number; free?: number; is_cancelled?: boolean }
export type RosterBooking = { id: number; user: number; full_name: string; room_code: string; seat_code: string; status: string; attendance: '' | 'attended' | 'no_show' }
export type RosterInterested = { user: number; full_name: string; room_code?: string }
/** team_names: SP19, team code -> name. */
export type Roster = { session: AdminSession; bookings: RosterBooking[]; interested: RosterInterested[]; team_names?: Record<string, string> }

type Q = Record<string, string | number | undefined>

export function useResource<T>(path: string, query?: Q, enabled = true) {
  return useQuery<T[]>({ queryKey: ['sports', path, query ?? null], queryFn: () => api.get<T[]>(path, query), enabled })
}

export function useSaveResource<T>(path: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id?: number; body: Partial<T> }) => (id ? api.patch<T>(`${path}/${id}`, body) : api.post<T>(path, body)),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sports'] }),
  })
}

export function useDeleteResource(path: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete(`${path}/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sports'] }),
  })
}

export function useGenerate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (sectionId: number) => api.post<{ created: number }>(`sections/${sectionId}/generate-sessions`, { weeks: 4 }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sports'] }),
  })
}

export function usePatchSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: { capacity?: number; starts_at?: string; ends_at?: string; reason?: string } }) =>
      api.patch<{ session: AdminSession; affected: { id: number; user: number; session: number; seat_code: string }[] }>(`sessions/${id}`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sports'] }),
  })
}

export function useRoster(sessionId: number | null) {
  return useQuery<Roster>({ queryKey: ['sports', 'roster', sessionId], queryFn: () => api.get<Roster>(`sessions/${sessionId}/roster`), enabled: sessionId !== null })
}

export function useAdminCancelBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) => api.post(`bookings/${id}/cancel`, { reason }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['sports'] }),
  })
}
