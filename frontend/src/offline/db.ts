// IndexedDB (idb) storage: `cache` keeps last good GET responses, `queue` keeps offline bookings (SP18).
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

export type QueueStatus = 'pending' | 'rejected'

export type QueueItem = {
  client_id: string
  session: number
  seat_code?: string | null
  /** SP19: name for an empty team, given by its first player. */
  team_name?: string | null
  created_at: string
  status: QueueStatus
  rule_code?: string | null
  text?: string | null
  /** Display data captured at booking time so the item renders offline. */
  meta?: { starts_at?: string; ends_at?: string; section_name?: string; object_name?: string }
}

export type CacheEntry = { key: string; value: unknown; at: number }

interface OfflineDB extends DBSchema {
  cache: { key: string; value: CacheEntry }
  queue: { key: string; value: QueueItem }
}

let dbPromise: Promise<IDBPDatabase<OfflineDB>> | null = null

export function getDb() {
  dbPromise ??= openDB<OfflineDB>('vakhta-offline', 1, {
    upgrade(db) {
      db.createObjectStore('cache', { keyPath: 'key' })
      db.createObjectStore('queue', { keyPath: 'client_id' })
    },
  })
  return dbPromise
}

export async function cacheSet(key: string, value: unknown) {
  try {
    await (await getDb()).put('cache', { key, value, at: Date.now() })
  } catch {
    /* storage unavailable: offline cache is best effort */
  }
}

export async function cacheGet<T>(key: string): Promise<{ value: T; at: number } | null> {
  try {
    const e = await (await getDb()).get('cache', key)
    return e ? { value: e.value as T, at: e.at } : null
  } catch {
    return null
  }
}

/** Wipes everything stored for offline use (called on logout). */
export async function clearOfflineData() {
  try {
    const db = await getDb()
    await db.clear('cache')
    await db.clear('queue')
  } catch {
    /* ignore */
  }
  notifyQueueChanged()
}

type Listener = () => void
const listeners = new Set<Listener>()
export function subscribeQueue(fn: Listener) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function notifyQueueChanged() {
  listeners.forEach((l) => l())
}
