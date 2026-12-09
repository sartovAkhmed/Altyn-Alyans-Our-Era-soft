import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'

export type Notification = {
  id: number
  kind: string
  payload: Record<string, unknown> | null
  created_at: string
  read_at: string | null
}

export function useNotifications(unreadOnly: boolean, poll = false) {
  return useQuery({
    queryKey: ['notifications', unreadOnly],
    queryFn: () => api.get<Notification[]>('notifications', { unread: unreadOnly ? 1 : undefined }),
    refetchInterval: poll ? 30_000 : false,
    refetchOnWindowFocus: true,
  })
}

function useInvalidate() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['notifications'] })
}

export function useMarkRead() {
  const inv = useInvalidate()
  return useMutation({ mutationFn: (id: number) => api.post(`notifications/${id}/read`), onSuccess: inv })
}

export function useReadAll() {
  const inv = useInvalidate()
  return useMutation({ mutationFn: () => api.post('notifications/read-all'), onSuccess: inv })
}
