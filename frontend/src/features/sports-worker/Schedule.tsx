import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Badge, Button, ErrorBox, Loading, Modal } from '@/brand/components'
import { useQueueItems } from '@/offline/useCachedQuery'
import Bookings from './Bookings'
import { BookSheet } from './BookSheet'
import { addDays, formatTime, todayKey } from './format'
import { cancelState, groupByDay, sessionState } from './helpers'
import { useAvailable, useCancelBooking, useInterest, useMyBookings } from './hooks'
import type { SessionItem } from './types'
import { WorkerTop } from './ui'

const RANGE_DAYS = 14

function dayChip(key: string, lang: string) {
  const d = new Date(`${key}T12:00:00Z`)
  return {
    wd: new Intl.DateTimeFormat(lang, { timeZone: 'UTC', weekday: 'short' }).format(d),
    n: new Intl.DateTimeFormat(lang, { timeZone: 'UTC', day: 'numeric' }).format(d),
  }
}

/** Day strip scrolls sideways with touch, mouse wheel and mouse drag (desktop has no horizontal gesture). */
/** `ready`: the strip is only in the DOM after the sessions have loaded, so listeners attach then. */
function useStripScroll(ready: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!ready || !el) return
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    let startX = 0
    let startLeft = 0
    let dragging = false
    let moved = false
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      dragging = true
      moved = false
      startX = e.clientX
      startLeft = el.scrollLeft
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      const dx = e.clientX - startX
      if (Math.abs(dx) > 4) moved = true
      el.scrollLeft = startLeft - dx
    }
    const onUp = () => {
      dragging = false
    }
    // A drag must not select the day under the cursor.
    const onClick = (e: MouseEvent) => {
      if (moved) {
        e.stopPropagation()
        e.preventDefault()
        moved = false
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    el.addEventListener('click', onClick, true)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      el.removeEventListener('click', onClick, true)
    }
  }, [ready])
  return ref
}

/** Sport screen: day strip + sessions of the chosen day, and the person's own bookings below (docs/design, screen 2). */
export default function Schedule() {
  const { t, i18n } = useTranslation('worker')
  const from = useMemo(() => todayKey(), [])
  const days = useMemo(() => Array.from({ length: RANGE_DAYS }, (_, i) => addDays(from, i)), [from])
  const [day, setDay] = useState(from)
  const q = useAvailable(from, addDays(from, RANGE_DAYS))
  const strip = useStripScroll(!q.isLoading)
  const mine = useMyBookings()
  const queue = useQueueItems()
  const [open, setOpen] = useState<SessionItem | null>(null)
  const [cancelling, setCancelling] = useState<SessionItem | null>(null)
  const interest = useInterest()
  const cancel = useCancelBooking()
  const queuedIds = queue.filter((i) => i.status === 'pending').map((i) => i.session)

  if (q.isLoading) return <Loading />
  if (q.error && !q.data) return <ErrorBox error={q.error} />
  const groups = groupByDay(q.data ?? [])
  const byDay = new Map(groups.map((g) => [g.day, g.items]))
  const items = byDay.get(day) ?? []
  const windowOf = (s: SessionItem) => mine.data?.find((b) => b.id === s.my_booking?.id)?.session_info?.cancel_window_minutes ?? 60

  return (
    <>
      <WorkerTop title={t('sport.title')}>
        <div className="worker-days" role="tablist" ref={strip}>
          {days.map((k) => {
            const c = dayChip(k, i18n.language)
            return (
              <button key={k} type="button" role="tab" aria-selected={k === day} className={`worker-day ${k === day ? 'on' : ''} ${byDay.has(k) ? '' : 'empty'}`} onClick={() => setDay(k)}>
                <span className="caps" style={{ color: 'inherit' }}>{c.wd}</span>
                <span style={{ fontSize: 20, fontWeight: 500 }}>{c.n}</span>
              </button>
            )
          })}
        </div>
      </WorkerTop>
      <div className="worker-body">
        {items.length === 0 && <div className="muted" style={{ padding: '8px 4px' }}>{t('sport.emptyDay')}</div>}
        {items.map((s) => {
          const st = sessionState(s, queuedIds)
          const cs = cancelState({}, s.starts_at, windowOf(s))
          return (
            <div key={s.id} className={`worker-session ${st === 'booked' ? 'mine' : ''}`}>
              <div className="grow" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: 22, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{formatTime(s.starts_at, i18n.language)}–{formatTime(s.ends_at, i18n.language)}</span>
                <span style={{ color: 'var(--c-dark)' }}>{s.section.name}</span>
                <span className="muted" style={{ fontSize: 15 }}>{s.object.name}</span>
                {s.warning && st !== 'booked' && <span style={{ color: 'var(--c-orange)', fontSize: 15 }}>{s.warning.rule_code}: {s.warning.text || t('warnSp7')}</span>}
                {st === 'blocked' && <span className="muted" style={{ fontSize: 15 }}>{s.block?.rule_code}: {s.block?.text}</span>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                {st === 'open' && (
                  <>
                    <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--c-norm)' }}>{t('schedule.free', { count: Math.max(0, s.free) })}</span>
                    <Button onClick={() => setOpen(s)}>{t('schedule.book')}</Button>
                  </>
                )}
                {st === 'booked' && (
                  <>
                    <Badge tone="norm">{t('status.booked')}</Badge>
                    {cs.allowed ? (
                      <button type="button" className="btn-link text-alarm" style={{ background: 'none', border: 0, minHeight: 32, fontSize: 14, fontWeight: 500, cursor: 'pointer' }} onClick={() => setCancelling(s)}>{t('sport.cancel')}</button>
                    ) : (
                      <span style={{ color: 'var(--c-orange)', fontSize: 13, textAlign: 'right' }}>SP8</span>
                    )}
                  </>
                )}
                {st === 'pending' && <Badge tone="yellow">{t('status.pending')}</Badge>}
                {st === 'full' && (
                  <>
                    <span className="text-alarm" style={{ fontSize: 14, fontWeight: 500 }}>SP3: {t('sport.noSeats')}</span>
                    {s.interested || (interest.isSuccess && interest.variables === s.id) ? (
                      <Badge tone="yellow">{t('interestedDone')}</Badge>
                    ) : (
                      <Button variant="secondary" style={{ border: '1.5px solid var(--c-orange)' }} loading={interest.isPending && interest.variables === s.id} onClick={() => interest.mutate(s.id)}>{t('sport.queue')}</Button>
                    )}
                  </>
                )}
              </div>
            </div>
          )
        })}
        {interest.error && <ErrorBox error={interest.error} />}
        <Link to="recurring" style={{ textDecoration: 'none' }}><Button variant="secondary" style={{ width: '100%' }}>{t('schedule.recurring')}</Button></Link>
        <Bookings embedded />
      </div>
      {open && <BookSheet session={open} onClose={() => setOpen(null)} />}
      <Modal
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        title={t('bookings.cancelTitle')}
        footer={
          <>
            <Button variant="secondary" size="lg" onClick={() => setCancelling(null)}>{t('sheet.back')}</Button>
            <Button
              variant="danger"
              size="lg"
              loading={cancel.isPending}
              onClick={() => cancelling?.my_booking && cancel.mutate(cancelling.my_booking.id, { onSuccess: () => setCancelling(null) })}
            >
              {t('bookings.cancelConfirm')}
            </Button>
          </>
        }
      >
        {cancelling && <p>{cancelling.section.name}, {formatTime(cancelling.starts_at, i18n.language)}</p>}
        {cancel.error && <ErrorBox error={cancel.error} />}
      </Modal>
    </>
  )
}
