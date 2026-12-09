// Sync of the offline queue with the server: on app start and on the `online` event.
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import { api } from '@/api/client'
import { subscribeQueue } from './db'
import { listQueue, pendingCount, syncQueue, type SyncResponse, type SyncSummary } from './queue'

export type SyncState = { running: boolean; lastAt: number | null; lastSummary: SyncSummary | null; error: boolean }

let state: SyncState = { running: false, lastAt: null, lastSummary: null, error: false }
const subs = new Set<() => void>()
function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  subs.forEach((s) => s())
}

export const sendSync = (items: Parameters<Parameters<typeof syncQueue>[0]>[0]) => api.post<SyncResponse>('bookings/sync', { items })

/** Runs a sync now (no-op when offline or nothing pending). Invalidates cached queries when something changed. */
export async function runSync(qc?: QueryClient) {
  if (!navigator.onLine || state.running) return null
  if (pendingCount(await listQueue()) === 0) return null
  setState({ running: true, error: false })
  try {
    const summary = await syncQueue(sendSync)
    setState({ running: false, lastAt: Date.now(), lastSummary: summary })
    void qc?.invalidateQueries({ queryKey: ['cached'] })
    return summary
  } catch {
    setState({ running: false, error: true })
    return null
  }
}

export function dismissSummary() {
  setState({ lastSummary: null })
}

export function useSyncState() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => {
        subs.delete(cb)
      }
    },
    () => state,
  )
}

/** Mount once in the worker app. */
export function useAutoSync() {
  const qc = useQueryClient()
  useEffect(() => {
    const go = () => void runSync(qc)
    go()
    window.addEventListener('online', go)
    const unsub = subscribeQueue(() => {
      if (navigator.onLine) go()
    })
    return () => {
      window.removeEventListener('online', go)
      unsub()
    }
  }, [qc])
}
