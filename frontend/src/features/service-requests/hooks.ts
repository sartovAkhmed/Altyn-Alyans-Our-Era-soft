import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { useCachedQuery } from '@/offline/useCachedQuery'
import type { ServiceRequest } from './types'

export const useRequests = (status?: string) => useCachedQuery<ServiceRequest[]>('service-requests', status ? { status } : undefined)

export type NewRequest = { category: string; description: string; photo: File | null }

export function useCreateRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (r: NewRequest) => {
      const body = new FormData()
      body.set('category', r.category)
      body.set('description', r.description)
      if (r.photo) body.set('photo', r.photo)
      return api.post<ServiceRequest>('service-requests', body)
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['cached', 'service-requests'] }),
  })
}

export function useCancelRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.post<ServiceRequest>(`service-requests/${id}/cancel`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['cached', 'service-requests'] }),
  })
}

export function useSetRequestStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: number; status: string; comment: string }) =>
      api.post<ServiceRequest>(`service-requests/${v.id}/set-status`, { status: v.status, comment: v.comment }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['cached', 'service-requests'] }),
  })
}

/** The photo has no public URL: it is fetched with the user's token and shown from a blob URL. */
export function useRequestPhoto(id: number | null) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (id === null) return
    let url: string | null = null
    let alive = true
    api
      .get<Response>(`service-requests/${id}/photo`, undefined, { raw: true })
      .then((r) => r.blob())
      .then((b) => {
        if (!alive) return
        url = URL.createObjectURL(b)
        setSrc(url)
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id])
  return { src, failed }
}
