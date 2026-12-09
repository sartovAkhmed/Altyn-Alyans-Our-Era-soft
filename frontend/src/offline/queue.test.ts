import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from './db'
import { enqueueBooking, listQueue, removeFromQueue, syncQueue, type SyncSender } from './queue'

beforeEach(async () => {
  const db = await getDb()
  await db.clear('queue')
  await db.clear('cache')
})

describe('offline queue (SP18)', () => {
  it('enqueues with client_id and pending status', async () => {
    const it1 = await enqueueBooking({ session: 5, seat_code: 'A1' })
    expect(it1.client_id).toBeTruthy()
    const list = await listQueue()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ session: 5, seat_code: 'A1', status: 'pending' })
  })

  it('does not duplicate a pending booking for the same session', async () => {
    await enqueueBooking({ session: 5 })
    await enqueueBooking({ session: 5 })
    expect(await listQueue()).toHaveLength(1)
  })

  it('sync removes booked items and keeps rejected with reason', async () => {
    const a = await enqueueBooking({ session: 1 }, new Date('2026-12-12T10:00:00Z'))
    const b = await enqueueBooking({ session: 2 }, new Date('2026-12-12T10:00:01Z'))
    const send: SyncSender = vi.fn(async (items: Parameters<SyncSender>[0]) => {
      expect(items.map((i) => i.client_id)).toEqual([a.client_id, b.client_id])
      return {
        results: [
          { client_id: a.client_id, status: 'booked' as const },
          { client_id: b.client_id, status: 'rejected' as const, rule_code: 'SP3', text: 'Мест нет' },
        ],
      }
    })
    const summary = await syncQueue(send)
    expect(summary.booked).toBe(1)
    expect(summary.rejected[0]).toMatchObject({ client_id: b.client_id, rule_code: 'SP3' })
    const left = await listQueue()
    expect(left).toHaveLength(1)
    expect(left[0]).toMatchObject({ status: 'rejected', rule_code: 'SP3', text: 'Мест нет' })
  })

  it('network failure keeps items pending', async () => {
    await enqueueBooking({ session: 9 })
    await expect(syncQueue(async () => { throw new TypeError('offline') })).rejects.toThrow()
    expect((await listQueue())[0].status).toBe('pending')
  })

  it('rejected items are not sent again; can be dismissed', async () => {
    const a = await enqueueBooking({ session: 1 })
    await syncQueue(async () => ({ results: [{ client_id: a.client_id, status: 'rejected', rule_code: 'SP5', text: 'x' }] }))
    const send = vi.fn()
    expect((await syncQueue(send)).sent).toBe(0)
    expect(send).not.toHaveBeenCalled()
    await removeFromQueue(a.client_id)
    expect(await listQueue()).toHaveLength(0)
  })
})
