// Worker app screen /m/notifications: big rows (>=18px), tap opens the related screen and marks it read.
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Button, ErrorBox, Loading } from '@/brand/components'
import { WorkerTop } from '@/features/sports-worker/ui'
import { useMarkRead, useNotifications, useReadAll } from './api'
import { notificationLink, notificationText } from './format'

export default function WorkerNotifications() {
  const { t, i18n } = useTranslation('notifications')
  const navigate = useNavigate()
  const q = useNotifications(false, true)
  const mark = useMarkRead()
  const readAll = useReadAll()
  const items = q.data ?? []
  const unread = items.filter((n) => !n.read_at).length
  return (
    <>
      <WorkerTop title={t('title')} bell={false}>
        {unread > 0 && (
          <Button style={{ alignSelf: 'flex-start', minHeight: 56, fontSize: 18 }} loading={readAll.isPending} onClick={() => readAll.mutate()}>{t('readAll')}</Button>
        )}
      </WorkerTop>
      <div className="worker-body">
        {q.isLoading && <Loading />}
        <ErrorBox error={q.error} />
        {q.data && items.length === 0 && <p className="w-empty">{t('noneWorker')}</p>}
        <div className="w-notes">
          {items.map((n) => {
            const link = notificationLink(n, 'worker')
            return (
              <button
                key={n.id}
                type="button"
                className={`w-note ${n.read_at ? '' : 'unread'}`}
                onClick={() => {
                  if (!n.read_at) mark.mutate(n.id)
                  if (link) navigate(link)
                }}
              >
                <span className="w-note-dot" aria-hidden />
                <span className="w-note-body">
                  <span className="w-note-text">{notificationText(t, n)}</span>
                  <span className="w-note-time">{new Date(n.created_at).toLocaleString(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                </span>
                {link && <span className="w-note-go" aria-hidden>→</span>}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}
