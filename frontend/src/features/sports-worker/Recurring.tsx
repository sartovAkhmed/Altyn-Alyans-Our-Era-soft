import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button, ErrorBox, Loading } from '@/brand/components'
import { useOnline } from '@/offline/useCachedQuery'
import { addDays, formatDateTime, todayKey, weekdayName } from './format'
import { WEEKDAYS } from './helpers'
import { useAvailable, useRecurring } from './hooks'

/** SP17: recurring booking, each day checked separately; failed days are listed with reasons. */
export default function Recurring() {
  const { t, i18n } = useTranslation('worker')
  const from = useMemo(() => todayKey(), [])
  const q = useAvailable(from, addDays(from, 28))
  const rec = useRecurring()
  const online = useOnline()
  const [section, setSection] = useState<number | null>(null)
  const [days, setDays] = useState<number[]>([])
  const [until, setUntil] = useState('')

  const sections = useMemo(() => {
    const m = new Map<number, string>()
    for (const s of q.data ?? []) m.set(s.section.id, s.section.name)
    return [...m.entries()]
  }, [q.data])

  if (q.isLoading) return <Loading />
  const result = rec.data
  return (
    <div className="worker-body" style={{ gap: 16 }}>
      <Link to=".." relative="path" style={{ textDecoration: 'none' }}>← {t('schedule.title')}</Link>
      <h1 style={{ margin: 0 }}>{t('recurring.title')}</h1>
      {!online && <div className="alert">{t('recurring.offline')}</div>}
      <div className="col">
        <div className="caps" style={{ fontSize: 14 }}>{t('recurring.section')}</div>
        <select className="select" style={{ minHeight: 56, fontSize: 18 }} value={section ?? ''} onChange={(e) => setSection(e.target.value ? Number(e.target.value) : null)}>
          <option value="">—</option>
          {sections.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      <div className="col">
        <div className="caps" style={{ fontSize: 14 }}>{t('recurring.weekdays')}</div>
        <div className="row wrap">
          {WEEKDAYS.map((d) => {
            const on = days.includes(d)
            return (
              <label key={d} style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 56, minWidth: 72, padding: '0 12px', borderRadius: 'var(--r-md)', border: `2px solid ${on ? 'var(--c-orange)' : 'var(--c-light)'}`, background: on ? 'var(--c-orange)' : 'var(--c-white)', color: on ? 'var(--c-white)' : 'var(--c-black)', cursor: 'pointer' }}>
                <input type="checkbox" checked={on} style={{ width: 22, height: 22 }} onChange={() => setDays(on ? days.filter((x) => x !== d) : [...days, d])} />
                {weekdayName(d, i18n.language)}
              </label>
            )
          })}
        </div>
      </div>
      <div className="col">
        <div className="caps" style={{ fontSize: 14 }}>{t('recurring.until')}</div>
        <input type="date" className="input" style={{ minHeight: 56, fontSize: 18 }} value={until} onChange={(e) => setUntil(e.target.value)} />
        <div className="muted" style={{ fontSize: 16 }}>{t('recurring.untilHint')}</div>
      </div>
      <Button size="lg" loading={rec.isPending} disabled={!online || !section || days.length === 0} onClick={() => section && rec.mutate({ section, weekdays: [...days].sort((a, b) => a - b), until: until || undefined })}>
        {t('recurring.submit')}
      </Button>
      {rec.error && <ErrorBox error={rec.error} />}
      {result && (
        <div className="col">
          <div className="alert alert-norm">{t('recurring.created', { count: result.created.length })}</div>
          {result.failed.length > 0 && (
            <div className="alert alert-alarm">
              <b>{t('recurring.failed', { count: result.failed.length })}</b>
              <ul style={{ paddingLeft: 20, margin: '8px 0 0' }}>
                {result.failed.map((f) => (
                  <li key={f.session_id}>{formatDateTime(f.starts_at, i18n.language)} — {f.rule_code}: {f.text}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
