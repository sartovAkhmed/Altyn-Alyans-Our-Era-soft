// GET with IndexedDB fallback: the last good response is stored and served when the network is unavailable.
import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { api, ApiError } from '@/api/client'
import { cacheGet, cacheSet, listQueueSafe } from './cacheHelpers'
import { subscribeQueue, type QueueItem } from './db'

export function isNetworkError(e: unknown) {
  return !(e instanceof ApiError) && (e instanceof TypeError || !navigator.onLine)
}

export function cacheKey(path: string, query?: Record<string, unknown>) {
  return path + (query ? '?' + JSON.stringify(query) : '')
}

export function useCachedQuery<T>(
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
  options?: Partial<Pick<UseQueryOptions<T>, 'enabled' | 'refetchInterval'>>,
) {
  const key = cacheKey(path, query)
  return useQuery<T>({
    queryKey: ['cached', path, query ?? null],
    // Run offline too: queryFn falls back to IndexedDB instead of pausing.
    networkMode: 'always',
    retry: (n, e) => !(e instanceof ApiError) && n < 1,
    ...options,
    queryFn: async () => {
      try {
        const data = await api.get<T>(path, query)
        void cacheSet(key, data)
        return data
      } catch (e) {
        if (isNetworkError(e)) {
          const hit = await cacheGet<T>(key)
          if (hit) return hit.value
        }
        throw e
      }
    },
  })
}

export function useOnline() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb)
      window.addEventListener('offline', cb)
      return () => {
        window.removeEventListener('online', cb)
        window.removeEventListener('offline', cb)
      }
    },
    () => navigator.onLine,
  )
}

export function useQueueItems() {
  const [items, setItems] = useState<QueueItem[]>([])
  useEffect(() => {
    let alive = true
    const load = () => void listQueueSafe().then((x) => alive && setItems(x))
    load()
    const unsub = subscribeQueue(load)
    return () => {
      alive = false
      unsub()
    }
  }, [])
  return items
}
