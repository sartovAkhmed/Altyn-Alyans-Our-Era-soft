import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'

export type BookingStatus = 'pending' | 'assigned' | 'blocked' | 'cancelled'
export const BOOKING_STATUSES: BookingStatus[] = ['pending', 'assigned', 'blocked', 'cancelled']

export type Booking = {
  id: number
  external_id: string
  full_name: string
  sex: 'M' | 'F'
  organization: string
  purpose: string
  date_from: string
  date_to: string
  email: string
  camp: number | null
  status: BookingStatus
  block_reason: { code?: string; text?: string; params?: Record<string, unknown> } | null
  stay: { id: number; bed?: { code: string; room_code?: string; building_code?: string } } | null
}

export type BookingInput = Partial<Omit<Booking, 'id' | 'stay' | 'block_reason' | 'status'>>

export type BedOption = { bed_id: number; bed_code: string; room_code: string; building_code: string; score: number; is_default?: boolean; warnings?: { rule_code?: string; text: string }[] }
export type ShortageRow = { date: string; female_needed: number; female_free: number; total_needed: number; total_free: number; missing: number }

export type BookingFilters = { status?: string; date?: string; organization?: string }

export const useBookings = (f: BookingFilters) =>
  useQuery({ queryKey: ['guest-bookings', f], queryFn: () => api.get<Booking[]>('guest-bookings', f) })

export const useBooking = (id?: number) =>
  useQuery({ queryKey: ['guest-bookings', 'one', id], enabled: !!id, queryFn: () => api.get<Booking>(`guest-bookings/${id}`) })

export const useShortage = (from: string, to: string, camp?: number) =>
  useQuery({ queryKey: ['guest-shortage', from, to, camp], queryFn: () => api.get<ShortageRow[]>('guest-bookings/shortage', { from, to, camp }) })

export const useOptions = (id: number | undefined, camp: number | undefined) =>
  useQuery({
    queryKey: ['guest-options', id, camp],
    enabled: !!id,
    queryFn: () => api.get<BedOption[]>(`guest-bookings/${id}/options`, { camp }),
  })

function useInvalidate() {
  const qc = useQueryClient()
  return () => {
    for (const k of ['guest-bookings', 'guest-shortage', 'guest-options', 'dashboard']) void qc.invalidateQueries({ queryKey: [k] })
  }
}

export function useSaveBooking() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: ({ id, ...body }: BookingInput & { id?: number }) => (id ? api.patch<Booking>(`guest-bookings/${id}`, body) : api.post<Booking>('guest-bookings', body)),
    onSuccess: inv,
  })
}

export function useAssign() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: ({ id, bed_id, camp, reason }: { id: number; bed_id: number; camp?: number; reason?: string }) => api.post(`guest-bookings/${id}/assign`, { bed_id, camp, reason: reason || undefined }),
    onSuccess: inv,
  })
}

export function useAssignGroup() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: (b: { booking_ids: number[]; camp: number; bed_ids?: number[] }) => api.post('guest-bookings/assign-group', b),
    onSuccess: inv,
  })
}

export function useReissueCode() {
  return useMutation({ mutationFn: (id: number) => api.post<{ code: string }>(`guest-bookings/${id}/reissue-code`) })
}

export function useCancelBooking() {
  const inv = useInvalidate()
  return useMutation({ mutationFn: (id: number) => api.delete(`guest-bookings/${id}`), onSuccess: inv })
}

export function useRefreshBlocking() {
  const inv = useInvalidate()
  return useMutation({ mutationFn: (camp?: number) => api.post<{ blocked: number; unblocked: number }>('guest-bookings/refresh-blocking', camp ? { camp } : {}), onSuccess: inv })
}
