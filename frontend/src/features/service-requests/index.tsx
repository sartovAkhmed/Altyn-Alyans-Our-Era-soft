// Admin page "Заявки": the camp's service requests for the commandant and superadmin (RQ3: statuses move forward only).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, ErrorBox, Loading, Modal, PageHeader } from '@/brand/components'
import { useAuth } from '@/app/auth'
import { Bed3DButton } from '@/features/housing-shared'
import { formatDateTime } from '@/features/sports-worker/format'
import { RequestPhoto } from './RequestPhoto'
import { nextStatuses } from './helpers'
import { useRequests, useSetRequestStatus } from './hooks'
import type { RequestStatus, ServiceRequest } from './types'

const COLUMNS: RequestStatus[] = ['accepted', 'in_progress', 'done']

export default function ServiceRequestsPage() {
  const { t, i18n } = useTranslation('requests')
  const { me } = useAuth()
  const q = useRequests(undefined)
  const setStatus = useSetRequestStatus()
  const [action, setAction] = useState<{ r: ServiceRequest; status: RequestStatus } | null>(null)
  const [comment, setComment] = useState('')
  const [photoOf, setPhotoOf] = useState<ServiceRequest | null>(null)
  const rows = q.data ?? []
  const cancelled = rows.filter((r) => r.status === 'cancelled')

  const close = () => {
    setAction(null)
    setComment('')
    setStatus.reset()
  }

  return (
    <div className="col" style={{ gap: 16 }}>
      <PageHeader title={t('admin.title')} subtitle={t('admin.subtitle')} />
      {q.isLoading && <Loading />}
      {q.error && !q.data && <ErrorBox error={q.error} />}
      {q.data && (
        <div className="board">
          {COLUMNS.map((col) => {
            const items = rows.filter((r) => r.status === col)
            return (
              <section key={col} className={`board-col ${col}`} aria-label={t(`status.${col}`)}>
                <header className="board-head">
                  <i aria-hidden />
                  <span>{t(`status.${col}`)}</span>
                  <b>{items.length}</b>
                </header>
                {items.length === 0 && <p className="board-empty">{t(`admin.colEmpty.${col}`)}</p>}
                {items.map((r) => (
                  <article key={r.id} className="req">
                    <div className="req-top">
                      <span className="req-cat">{t(`category.${r.category}`)}</span>
                      <span className="req-time">{formatDateTime(r.created_at, i18n.language)}</span>
                    </div>
                    <p className="req-text">{r.description}</p>
                    {r.resolution_comment && <p className="req-note">{r.resolution_comment}</p>}
                    <div className="req-meta">
                      <span className="bed-chip">{r.location}</span>
                      {r.location && <Bed3DButton roomCode={r.location} camp={r.camp} />}
                      <span className="muted">{r.author_name}{me?.role === 'superadmin' && r.camp_name ? ` · ${r.camp_name}` : ''}</span>
                    </div>
                    {(r.has_photo || nextStatuses(r.status).length > 0) && (
                      <div className="req-actions">
                        {r.has_photo && <Button size="sm" variant="secondary" onClick={() => setPhotoOf(r)}>{t('admin.photo')}</Button>}
                        {nextStatuses(r.status).map((st) => (
                          <Button key={st} size="sm" variant={st === 'cancelled' ? 'secondary' : 'primary'} onClick={() => setAction({ r, status: st })}>
                            {t(`admin.to.${st}`)}
                          </Button>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </section>
            )
          })}
        </div>
      )}
      {cancelled.length > 0 && (
        <details className="board-cancelled">
          <summary>{t('admin.cancelledN', { count: cancelled.length })}</summary>
          <ul>
            {cancelled.map((r) => (
              <li key={r.id}><span className="bed-chip none">{r.location}</span> {r.description} <span className="muted">· {r.author_name}</span></li>
            ))}
          </ul>
        </details>
      )}
      <Modal
        open={!!action}
        onClose={close}
        title={action ? t(`admin.to.${action.status}`) : ''}
        footer={
          <>
            <Button variant="secondary" onClick={close}>{t('back')}</Button>
            <Button loading={setStatus.isPending} onClick={() => action && setStatus.mutate({ id: action.r.id, status: action.status, comment }, { onSuccess: close })}>
              {t('admin.confirm')}
            </Button>
          </>
        }
      >
        {action && <p style={{ overflowWrap: 'anywhere' }}>{action.r.location}: {action.r.description}</p>}
        <label className="col">
          <span className="caps">{t('admin.comment')}</span>
          <textarea className="input" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
        {setStatus.error && <ErrorBox error={setStatus.error} />}
      </Modal>
      <Modal open={!!photoOf} onClose={() => setPhotoOf(null)} title={photoOf ? `${photoOf.location}: ${t(`category.${photoOf.category}`)}` : ''} footer={<Button variant="secondary" onClick={() => setPhotoOf(null)}>{t('admin.close')}</Button>}>
        {photoOf && <RequestPhoto id={photoOf.id} alt={photoOf.description} />}
      </Modal>
    </div>
  )
}
