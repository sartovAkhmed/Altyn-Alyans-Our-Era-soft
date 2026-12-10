import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '@/api/client'
import { enqueueBooking, removeFromQueue } from '@/offline/queue'
import { isNetworkError, useCachedQuery } from '@/offline/useCachedQuery'
import type { Booking, MyBed, RecurringResult, SessionDetail, SessionItem } from './types'

export const useMyBed = () => useCachedQuery<MyBed>('my/bed')

export const useAvailable = (from: string, to: string) => useCachedQuery<SessionItem[]>('sessions/available', { date_from: from, date_to: to })

export const useMyBookings = () => useCachedQuery<Booking[]>('bookings/my')

export const useSessionDetail = (id: number | null) => useCachedQuery<SessionDetail>(`sessions/${id}`, undefined, { enabled: id !== null })

export type BookInput = { session: SessionItem; seat_code?: string | null; team_name?: string | null }
export type BookResult = { queued: boolean; booking?: Booking }

/** Online: POST bookings. Offline (or network failure): save to IndexedDB queue as "pending" (SP18). */
export function useBook() {
  const qc = useQueryClient()
  return useMutation<BookResult, Error, BookInput>({
    mutationFn: async ({ session, seat_code, team_name }) => {
      const queue = async (): Promise<BookResult> => {
        await enqueueBooking({
          session: session.id,
          seat_code,
          team_name,
          meta: { starts_at: session.starts_at, ends_at: session.ends_at, section_name: session.section.name, object_name: session.object.name },
        })
        return { queued: true }
      }
      if (!navigator.onLine) return queue()
      try {
        const booking = await api.post<Booking>('bookings', { session: session.id, seat_code: seat_code ?? undefined, team_name: team_name || undefined })
        return { queued: false, booking }
      } catch (e) {
        if (isNetworkError(e)) return queue()
        throw e
      }
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ['cached'] }),
  })
}

export function useInterest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (session: number) => api.post('interests', { session }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['cached'] }),
  })
}

export function useCancelBooking() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete(`bookings/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['cached'] }),
  })
}

export function useDismissQueued() {
  return useMutation({ mutationFn: (clientId: string) => removeFromQueue(clientId) })
}

export function useRecurring() {
  const qc = useQueryClient()
  return useMutation<RecurringResult, Error, { section: number; weekdays: number[]; until?: string }>({
    mutationFn: (body) => api.post<RecurringResult>('bookings/recurring', body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['cached'] }),
  })
}

export const errorText = (e: unknown) => (e instanceof ApiError ? e.display : e instanceof Error ? e.message : String(e))
