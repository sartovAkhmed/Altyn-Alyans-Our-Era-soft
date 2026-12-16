import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, ErrorBox, Loading, Modal } from '@/brand/components'
import type { QueueItem } from '@/offline/db'
import { useQueueItems } from '@/offline/useCachedQuery'
import { formatDateTime } from './format'
import { cancelState } from './helpers'
import { useCancelBooking, useDismissQueued, useMyBookings } from './hooks'
import type { Booking } from './types'

const TONE: Record<string, 'norm' | 'primary' | 'alarm' | undefined> = { booked: 'norm', pending: 'primary', cancelled: undefined, rejected: 'alarm', attended: 'norm', no_show: 'alarm' }

type Row = { key: string; starts_at: string; title: string; place: string; seat: string | null; status: string; booking?: Booking; queued?: QueueItem }

function toRows(bookings: Booking[], queue: QueueItem[]): Row[] {
  const rows: Row[] = bookings.map((b) => {
    const s = b.session_info
    return { key: `b${b.id}`, starts_at: s?.starts_at ?? '', title: s?.section.name ?? `#${b.session}`, place: s?.object.name ?? '', seat: b.seat_code ? (b.team_name ? `${b.team_name} · ${b.seat_code}` : b.seat_code) : null, status: b.attendance || b.status, booking: b }
  })
  for (const q of queue) {
    rows.push({ key: `q${q.client_id}`, starts_at: q.meta?.starts_at ?? q.created_at, title: q.meta?.section_name ?? `#${q.session}`, place: q.meta?.object_name ?? '', seat: q.seat_code ?? null, status: 'pending', queued: q })
  }
  return rows.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
}

/** `embedded`: shown under the Sport schedule (title is the section caption instead of a page heading). */
export default function Bookings({ embedded = false }: { embedded?: boolean }) {
  const { t, i18n } = useTranslation('worker')
  const q = useMyBookings()
  const queue = useQueueItems()
  const cancel = useCancelBooking()
  const dismiss = useDismissQueued()
  const [target, setTarget] = useState<Row | null>(null)

  if (q.isLoading) return <Loading />
  if (q.error && !q.data) return <ErrorBox error={q.error} />
  const rows = toRows(q.data ?? [], queue)

  const doCancel = () => {
    if (!target) return
    if (target.queued) dismiss.mutate(target.queued.client_id, { onSuccess: () => setTarget(null) })
    else if (target.booking) cancel.mutate(target.booking.id, { onSuccess: () => setTarget(null) })
  }

  return (
    <div className="col" style={{ gap: 12 }}>
      {embedded ? <h3 className="caps" style={{ fontSize: 14, margin: '8px 0 0' }}>{t('sport.myBookings')}</h3> : <h1 style={{ margin: 0 }}>{t('bookings.title')}</h1>}
      {rows.length === 0 && <div className="muted">{t('bookings.empty')}</div>}
      {rows.map((r) => {
        const rejected = r.queued?.status === 'rejected'
        const windowMin = r.booking?.session_info?.cancel_window_minutes ?? 60
        const cs = r.booking && r.starts_at ? cancelState({}, r.starts_at, windowMin) : { allowed: true, deadline: new Date() }
        const active = !rejected && (r.status === 'booked' || r.status === 'pending')
        return (
          <div key={r.key} className="card" style={{ padding: '14px 16px', borderRadius: 20, boxShadow: rejected ? 'inset 0 0 0 1px var(--c-alarm)' : 'none', opacity: r.status === 'cancelled' ? 0.6 : 1 }}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div className="grow">
                <div style={{ fontSize: 20, fontWeight: 500 }}>{r.starts_at && formatDateTime(r.starts_at, i18n.language)}</div>
                <div>{r.title}</div>
                <div className="muted">{r.place}{r.seat ? ` · ${t('bookings.place')}: ${r.seat}` : ''}</div>
              </div>
              {rejected ? <Badge tone="alarm">{t('status.rejected')}</Badge> : <Badge tone={TONE[r.status]}>{t(`status.${r.status}`)}</Badge>}
            </div>
            {rejected && <div className="text-alarm" style={{ marginTop: 8 }}>{r.queued?.rule_code ? `${r.queued.rule_code}: ` : ''}{r.queued?.text ?? t('bookings.rejectedNoReason')}</div>}
            {rejected && r.queued && <Button variant="secondary" style={{ width: '100%', marginTop: 12 }} onClick={() => dismiss.mutate(r.queued!.client_id)}>{t('bookings.dismiss')}</Button>}
            {r.status === 'pending' && !rejected && <div className="muted" style={{ marginTop: 8 }}>{t('bookings.pendingHint')}</div>}
            {active && !rejected && (
              <div style={{ marginTop: 12 }}>
                {cs.allowed ? (
                  <Button variant="secondary" style={{ width: '100%' }} onClick={() => setTarget(r)}>{t('bookings.cancel')}</Button>
                ) : (
                  <>
                    <Button variant="secondary" style={{ width: '100%' }} disabled>{t('bookings.cancel')}</Button>
                    <div style={{ color: 'var(--c-accent)', marginTop: 8 }}>SP8: {t('bookings.tooLate', { min: windowMin, time: formatDateTime(cs.deadline.toISOString(), i18n.language) })}</div>
                  </>
                )}
              </div>
            )}
          </div>
        )
      })}
      {cancel.error && <ErrorBox error={cancel.error} />}
      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title={t('bookings.cancelTitle')}
        footer={
          <>
            <Button variant="secondary" size="lg" onClick={() => setTarget(null)}>{t('sheet.back')}</Button>
            <Button variant="danger" size="lg" loading={cancel.isPending} onClick={doCancel}>{t('bookings.cancelConfirm')}</Button>
          </>
        }
      >
        {target && <p>{target.title}, {target.starts_at && formatDateTime(target.starts_at, i18n.language)}</p>}
      </Modal>
    </div>
  )
}
