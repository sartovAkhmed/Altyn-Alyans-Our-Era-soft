import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '@/app/auth'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, PageHeader } from '@/brand/components'
import { useMarkRead, useNotifications, useReadAll } from './api'
import { notificationLink, notificationText } from './format'

export default function NotificationsPage() {
  const { t } = useTranslation('notifications')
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
      <div className="col">
        {q.data?.map((n) => {
          const link = notificationLink(n, me?.role)
          return (
            <Card key={n.id}>
              <div className="row wrap">
                {!n.read_at && <Badge tone="orange">{t('new')}</Badge>}
                <div className="grow">
                  <div>{notificationText(t, n)}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {new Date(n.created_at).toLocaleString()}
                  </div>
                </div>
                {link && <Link to={link}>{t('open')}</Link>}
                {!n.read_at && (
                  <Button size="sm" variant="secondary" onClick={() => mark.mutate(n.id)}>
                    {t('markRead')}
                  </Button>
                )}
              </div>
            </Card>
          )
        })}
      </div>
    </>
  )
}
