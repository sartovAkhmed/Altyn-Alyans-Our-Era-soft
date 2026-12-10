// Offline booking queue (SPEC 4, SP18). Pure queue logic over IndexedDB; the network sender is injected.
import { getDb, notifyQueueChanged, type QueueItem } from './db'

export function newClientId(): string {
  const c = globalThis.crypto
  if (c && 'randomUUID' in c) return c.randomUUID()
  return `c-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export async function enqueueBooking(input: { session: number; seat_code?: string | null; team_name?: string | null; meta?: QueueItem['meta'] }, now = new Date()): Promise<QueueItem> {
  const item: QueueItem = {
    client_id: newClientId(),
    session: input.session,
    seat_code: input.seat_code ?? null,
    team_name: input.team_name ?? null,
    created_at: now.toISOString(),
    status: 'pending',
    meta: input.meta,
  }
  const db = await getDb()
  // Same session already queued: keep one entry per session (mirrors SP4 on the server).
  const existing = (await db.getAll('queue')).find((q) => q.session === item.session && q.status === 'pending')
  if (existing) return existing
  await db.put('queue', item)
  notifyQueueChanged()
  return item
}

export async function listQueue(): Promise<QueueItem[]> {
  const items = await (await getDb()).getAll('queue')
  return items.sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function removeFromQueue(clientId: string) {
  await (await getDb()).delete('queue', clientId)
  notifyQueueChanged()
}

export type SyncResult = {
  client_id: string
  status: 'booked' | 'pending' | 'rejected'
  booking?: unknown
  rule_code?: string | null
  text?: string | null
}
export type SyncResponse = { results: SyncResult[] }
export type SyncSender = (items: { client_id: string; session: number; seat_code?: string | null; team_name?: string | null; created_at: string }[]) => Promise<SyncResponse>
export type SyncSummary = { sent: number; booked: number; rejected: QueueItem[] }

let running: Promise<SyncSummary> | null = null

/** Sends all pending items. Booked items leave the queue; rejected stay with the reason until dismissed. */
export function syncQueue(send: SyncSender): Promise<SyncSummary> {
  running ??= doSync(send).finally(() => {
    running = null
  })
  return running
}

async function doSync(send: SyncSender): Promise<SyncSummary> {
  const db = await getDb()
  const pending = (await db.getAll('queue')).filter((q) => q.status === 'pending').sort((a, b) => a.created_at.localeCompare(b.created_at))
  if (!pending.length) return { sent: 0, booked: 0, rejected: [] }
  const res = await send(pending.map((q) => ({ client_id: q.client_id, session: q.session, seat_code: q.seat_code ?? undefined, team_name: q.team_name ?? undefined, created_at: q.created_at })))
  let booked = 0
  const rejected: QueueItem[] = []
  for (const r of res.results) {
    const item = pending.find((q) => q.client_id === r.client_id)
    if (!item) continue
    if (r.status !== 'rejected') {
      booked++
      await db.delete('queue', item.client_id)
    } else {
      const updated: QueueItem = { ...item, status: 'rejected', rule_code: r.rule_code ?? null, text: r.text ?? null }
      await db.put('queue', updated)
      rejected.push(updated)
    }
  }
  notifyQueueChanged()
  return { sent: pending.length, booked, rejected }
}

export const pendingCount = (items: QueueItem[]) => items.filter((i) => i.status === 'pending').length
