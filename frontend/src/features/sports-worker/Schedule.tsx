import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Badge, Button, ErrorBox, Loading } from '@/brand/components'
import { useQueueItems } from '@/offline/useCachedQuery'
import { BookSheet } from './BookSheet'
import { addDays, formatDay, formatTime, todayKey } from './format'
import { groupByDay, sessionState } from './helpers'
import { useAvailable, useInterest } from './hooks'
import type { SessionItem } from './types'

const RANGE_DAYS = 14

export default function Schedule() {
  const { t, i18n } = useTranslation('worker')
  const from = useMemo(() => todayKey(), [])
  const q = useAvailable(from, addDays(from, RANGE_DAYS))
  const queue = useQueueItems()
  const [open, setOpen] = useState<SessionItem | null>(null)
  const interest = useInterest()
  const queuedIds = queue.filter((i) => i.status === 'pending').map((i) => i.session)

  if (q.isLoading) return <Loading />
  if (q.error && !q.data) return <ErrorBox error={q.error} />
  const groups = groupByDay(q.data ?? [])

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row">
        <h1 className="grow" style={{ margin: 0 }}>{t('schedule.title')}</h1>
        <Link to="recurring"><Button variant="secondary">{t('schedule.recurring')}</Button></Link>
      </div>
      {groups.length === 0 && <div className="muted">{t('schedule.empty')}</div>}
      {groups.map((g) => (
        <section key={g.day} className="col">
          <h3 className="caps" style={{ fontSize: 14 }}>{formatDay(g.day, i18n.language)}</h3>
          {g.items.map((s) => {
            const st = sessionState(s, queuedIds)
            return (
              <div key={s.id} className="card" style={{ border: '1px solid var(--c-light)' }}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <div className="grow">
                    <div style={{ fontSize: 22, fontWeight: 500 }}>{formatTime(s.starts_at, i18n.language)}–{formatTime(s.ends_at, i18n.language)}</div>
                    <div>{s.section.name}</div>
                    <div className="muted">{s.object.name}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 500, color: s.free <= 0 ? 'var(--c-alarm)' : 'var(--c-norm)' }}>{t('schedule.free', { count: Math.max(0, s.free) })}</div>
                    <div className="muted" style={{ fontSize: 16 }}>{s.booked}/{s.capacity}</div>
                  </div>
                </div>
                {s.warning && st !== 'booked' && (
                  <div style={{ color: 'var(--c-orange)', fontWeight: 500, margin: '8px 0' }}>{s.warning.rule_code}: {s.warning.text || t('warnSp7')}</div>
                )}
                <div style={{ marginTop: 12 }}>
                  {st === 'booked' && <Badge tone="norm">{t('status.booked')}</Badge>}
                  {st === 'pending' && <Badge tone="yellow">{t('status.pending')}</Badge>}
                  {st === 'blocked' && <div className="muted">{s.block?.rule_code}: {s.block?.text}</div>}
                  {st === 'full' && (
                    <div className="col">
                      <div className="text-alarm">SP3: {t('schedule.noSeats')}</div>
                      {s.interested || interest.isSuccess && interest.variables === s.id ? (
                        <Badge tone="yellow">{t('interestedDone')}</Badge>
                      ) : (
                        <Button variant="accent" style={{ width: '100%' }} loading={interest.isPending && interest.variables === s.id} onClick={() => interest.mutate(s.id)}>{t('wantToJoin')}</Button>
                      )}
                    </div>
                  )}
                  {st === 'open' && <Button style={{ width: '100%' }} onClick={() => setOpen(s)}>{t('schedule.book')}</Button>}
                </div>
              </div>
            )
          })}
        </section>
      ))}
      {interest.error && <ErrorBox error={interest.error} />}
      {open && <BookSheet session={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
