import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '@/app/auth'
import { Button, Card, EmptyState, ErrorBox, FeedDay, groupByDay, Loading, PageHeader, useDayLabel } from '@/brand/components'
import { useMarkRead, useNotifications, useReadAll } from './api'
import { notificationLink, notificationText } from './format'

export default function NotificationsPage() {
  const { t, i18n } = useTranslation('notifications')
  const dayLabel = useDayLabel()
  const [unread, setUnread] = useState(false)
  const { me } = useAuth()
  const q = useNotifications(unread)
  const mark = useMarkRead()
  const readAll = useReadAll()
  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <div className="row">
            <label className="row">
              <input type="checkbox" checked={unread} onChange={(e) => setUnread(e.target.checked)} /> {t('onlyUnread')}
            </label>
            <Button variant="secondary" onClick={() => readAll.mutate()} loading={readAll.isPending}>
              {t('readAll')}
            </Button>
          </div>
        }
      />
      <ErrorBox error={q.error ?? mark.error ?? readAll.error} />
      {q.isLoading && <Loading />}
      {q.data?.length === 0 && <EmptyState>{t('none')}</EmptyState>}
      {q.data && q.data.length > 0 && (
        <Card>
          {groupByDay(q.data, (n) => n.created_at).map((g) => (
            <FeedDay key={g.key} label={dayLabel(g.date)} count={g.items.length}>
              {g.items.map((n) => {
                const link = notificationLink(n, me?.role)
                return (
                  <div key={n.id} className={`feed-row ${n.read_at ? 'read' : 'unread'}`}>
                    <time className="feed-time">{new Date(n.created_at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}</time>
                    <span className="feed-dot" aria-label={n.read_at ? undefined : t('new')} />
                    <div className="feed-body"><div className="feed-line">{notificationText(t, n)}</div></div>
                    <div className="row" style={{ gap: 6 }}>
                      {link && <Link className="feed-toggle" to={link} onClick={() => !n.read_at && mark.mutate(n.id)}>{t('open')}</Link>}
                      {!n.read_at && <button type="button" className="feed-toggle" onClick={() => mark.mutate(n.id)}>{t('markRead')}</button>}
                    </div>
                  </div>
                )
              })}
            </FeedDay>
          ))}
        </Card>
      )}
    </>
  )
}
