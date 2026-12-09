// Admin page "Заявки": the camp's service requests for the commandant and superadmin (RQ3: statuses move forward only).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, Modal, PageHeader } from '@/brand/components'
import { useAuth } from '@/app/auth'
import { formatDateTime } from '@/features/sports-worker/format'
import { RequestPhoto } from './RequestPhoto'
import { nextStatuses } from './helpers'
import { useRequests, useSetRequestStatus } from './hooks'
import type { RequestStatus, ServiceRequest } from './types'

const FILTERS: (RequestStatus | '')[] = ['', 'accepted', 'in_progress', 'done', 'cancelled']
const TONE: Record<RequestStatus, 'yellow' | 'orange' | 'norm' | undefined> = { accepted: 'orange', in_progress: 'yellow', done: 'norm', cancelled: undefined }

export default function ServiceRequestsPage() {
  const { t, i18n } = useTranslation('requests')
  const { me } = useAuth()
  const [filter, setFilter] = useState<RequestStatus | ''>('')
  const q = useRequests(filter || undefined)
  const setStatus = useSetRequestStatus()
  const [action, setAction] = useState<{ r: ServiceRequest; status: RequestStatus } | null>(null)
  const [comment, setComment] = useState('')
  const [photoOf, setPhotoOf] = useState<ServiceRequest | null>(null)
  const rows = q.data ?? []

  const close = () => {
    setAction(null)
    setComment('')
    setStatus.reset()
  }

  return (
    <div className="col" style={{ gap: 16 }}>
      <PageHeader title={t('admin.title')} subtitle={t('admin.subtitle')} />
      <div className="tabs" role="tablist" style={{ alignSelf: 'flex-start', background: 'var(--c-white)', padding: 4, borderRadius: 'var(--r-md)' }}>
        {FILTERS.map((f) => (
          <button key={f || 'all'} type="button" className="tab" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>
            {f ? t(`status.${f}`) : t('admin.all')}
          </button>
        ))}
      </div>
      {q.isLoading && <Loading />}
      {q.error && !q.data && <ErrorBox error={q.error} />}
      {q.data && rows.length === 0 && (
        <Card>
          <EmptyState>
            <div style={{ color: 'var(--c-black)', fontSize: 18, marginBottom: 4 }}>{t('admin.empty')}</div>
            {t('admin.emptyHint')}
          </EmptyState>
        </Card>
      )}
      {rows.length > 0 && (
        <Card>
          <table className="table">
            <thead>
              <tr>
                <th>{t('admin.created')}</th>
                <th>{t('admin.author')}</th>
                <th>{t('admin.place')}</th>
                <th>{t('admin.category')}</th>
                <th>{t('admin.description')}</th>
                <th>{t('admin.status')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(r.created_at, i18n.language)}</td>
                  <td>{r.author_name}{me?.role === 'superadmin' && r.camp_name && <div className="muted" style={{ fontSize: 13 }}>{r.camp_name}</div>}</td>
                  <td>{r.location}</td>
                  <td>{t(`category.${r.category}`)}</td>
                  <td style={{ maxWidth: 360, overflowWrap: 'anywhere' }}>
                    {r.description}
                    {r.resolution_comment && <div className="muted" style={{ fontSize: 13 }}>{r.resolution_comment}</div>}
                  </td>
                  <td><Badge tone={TONE[r.status]}>{t(`status.${r.status}`)}</Badge></td>
                  <td>
                    <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
                      {r.has_photo && <Button size="sm" variant="secondary" onClick={() => setPhotoOf(r)}>{t('admin.photo')}</Button>}
                      {nextStatuses(r.status).map((s) => (
                        <Button key={s} size="sm" variant={s === 'done' ? 'primary' : 'secondary'} onClick={() => setAction({ r, status: s })}>
                          {t(`admin.to.${s}`)}
                        </Button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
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
