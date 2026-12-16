import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button, ErrorBox, Loading, Modal } from '@/brand/components'
import { dayKey, addDays, formatTime, todayKey } from '@/features/sports-worker/format'
import { WorkerTop } from '@/features/sports-worker/ui'
import { useCancelRequest, useRequests } from './hooks'
import { splitRequests, stepsFor } from './helpers'
import type { ServiceRequest } from './types'

/** "Сегодня 08:15", "Вчера 21:40" or "5 дек". */
function useWhen() {
  const { t, i18n } = useTranslation('requests')
  return (iso: string, withTime = true) => {
    const d = dayKey(iso)
    const today = todayKey()
    if (d === today) return withTime ? `${t('today')} ${formatTime(iso, i18n.language)}` : t('today')
    if (d === addDays(today, -1)) return withTime ? `${t('yesterday')} ${formatTime(iso, i18n.language)}` : t('yesterday')
    return new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T12:00:00Z`))
  }
}

function StatusPill({ status }: { status: ServiceRequest['status'] }) {
  const { t } = useTranslation('requests')
  const inWork = status === 'in_progress'
  return (
    <span style={{ fontSize: 15, fontWeight: 500, padding: '4px 12px', borderRadius: 999, whiteSpace: 'nowrap', background: inWork ? 'var(--c-primary)' : 'var(--c-surface)', color: inWork ? 'var(--c-white)' : 'var(--c-black)' }}>
      {t(`status.${status}`)}
    </span>
  )
}

function ActiveCard({ r, onCancel }: { r: ServiceRequest; onCancel: () => void }) {
  const { t } = useTranslation('requests')
  const when = useWhen()
  const steps = stepsFor(r.status)
  return (
    <div className="worker-list" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, borderRadius: 20 }}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
        <div className="grow" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontWeight: 500, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{r.description}</span>
          <span className="muted" style={{ fontSize: 16 }}>{t(`category.${r.category}`)} · {when(r.created_at)} · {r.location}</span>
        </div>
        <StatusPill status={r.status} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }} role="progressbar" aria-valuemin={0} aria-valuemax={3} aria-valuenow={steps}>
        {[0, 1, 2].map((k) => (
          <span key={k} style={{ height: 5, borderRadius: 999, background: k < steps ? 'var(--c-primary)' : 'var(--c-bed-free)' }} />
        ))}
      </div>
      {r.resolution_comment && <div className="muted" style={{ fontSize: 16 }}>{r.resolution_comment}</div>}
      {r.status === 'accepted' && (
        <button type="button" className="text-alarm" style={{ alignSelf: 'flex-start', background: 'none', border: 0, padding: 0, minHeight: 44, fontSize: 16, fontWeight: 500, cursor: 'pointer' }} onClick={onCancel}>
          {t('cancel')}
        </button>
      )}
    </div>
  )
}

/** "Заявки" tab: active requests with progress, finished ones below (docs/design, screen 3). */
export default function Requests() {
  const { t } = useTranslation('requests')
  const when = useWhen()
  const q = useRequests()
  const cancel = useCancelRequest()
  const [target, setTarget] = useState<ServiceRequest | null>(null)

  if (q.isLoading) return <Loading />
  const { active, finished } = splitRequests(q.data ?? [])
  return (
    <>
      <WorkerTop title={t('title')}>
        <Link to="new" className="btn" style={{ textDecoration: 'none', gap: 10 }}>
          <span style={{ fontSize: 24, lineHeight: 1 }}>+</span>
          {t('new')}
        </Link>
      </WorkerTop>
      <div className="worker-body">
        {q.error && !q.data && <ErrorBox error={q.error} />}
        <span className="caps" style={{ padding: '0 4px' }}>{t('active')}</span>
        {active.length === 0 && (
          <div className="worker-empty">
            <strong>{t('emptyActive')}</strong>
            <span>{t('emptyHint')}</span>
          </div>
        )}
        {active.map((r) => <ActiveCard key={r.id} r={r} onCancel={() => setTarget(r)} />)}
        {finished.length > 0 && (
          <>
            <span className="caps" style={{ padding: '8px 4px 0' }}>{t('finished')}</span>
            <div className="worker-list">
              {finished.map((r) => (
                <div key={r.id} className="worker-list-row">
                  <div className="grow" style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{r.description}</span>
                    <span className="muted" style={{ fontSize: 16 }}>{when(r.done_at ?? r.updated_at, false)} · {r.location}</span>
                  </div>
                  <span style={{ fontWeight: 500, whiteSpace: 'nowrap', color: r.status === 'done' ? 'var(--c-norm)' : 'var(--c-gray)' }}>{t(`status.${r.status}`)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title={t('cancelTitle')}
        footer={
          <>
            <Button variant="secondary" size="lg" onClick={() => setTarget(null)}>{t('back')}</Button>
            <Button variant="danger" size="lg" loading={cancel.isPending} onClick={() => target && cancel.mutate(target.id, { onSuccess: () => setTarget(null) })}>
              {t('cancelConfirm')}
            </Button>
          </>
        }
      >
        {target && <p style={{ overflowWrap: 'anywhere' }}>{target.description}</p>}
        {cancel.error && <ErrorBox error={cancel.error} />}
      </Modal>
    </>
  )
}
