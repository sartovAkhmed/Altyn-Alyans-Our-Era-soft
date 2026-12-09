import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { LangSwitcher } from '@/app/LangSwitcher'
import { useAuth } from '@/app/auth'
import { Badge, Button, Card } from '@/brand/components'
import { clearOfflineData } from '@/offline/db'
import { pendingCount } from '@/offline/queue'
import { runSync, useSyncState } from '@/offline/sync'
import { useOnline, useQueueItems } from '@/offline/useCachedQuery'

export default function Profile() {
  const { t, i18n } = useTranslation('worker')
  const { me, logout } = useAuth()
  const online = useOnline()
  const queue = useQueueItems()
  const sync = useSyncState()
  const qc = useQueryClient()
  const pending = pendingCount(queue)
  return (
    <div className="col" style={{ gap: 16 }}>
      <h1 style={{ margin: 0 }}>{t('profile.title')}</h1>
      <Card>
        <div style={{ fontSize: 22, fontWeight: 500 }}>{me?.full_name}</div>
        <div className="muted">{me?.camp_name}</div>
      </Card>
      <Card title={t('profile.language')}>
        <LangSwitcher large />
      </Card>
      <Card title={t('profile.sync')}>
        <div className="row" style={{ marginBottom: 8 }}>
          <Badge tone={online ? 'norm' : 'orange'}>{online ? t('profile.online') : t('profile.offline')}</Badge>
          {pending > 0 && <Badge tone="yellow">{t('profile.pending', { count: pending })}</Badge>}
        </div>
        <div className="muted" style={{ fontSize: 16, marginBottom: 12 }}>
          {sync.lastAt ? t('profile.lastSync', { time: new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }).format(sync.lastAt) }) : t('profile.neverSynced')}
          {sync.error && <div className="text-alarm">{t('profile.syncError')}</div>}
        </div>
        <Button variant="secondary" style={{ width: '100%' }} loading={sync.running} disabled={!online || pending === 0} onClick={() => void runSync(qc)}>
          {t('profile.syncNow')}
        </Button>
      </Card>
      <Button
        variant="danger"
        size="lg"
        onClick={() => {
          void clearOfflineData().finally(logout)
        }}
      >
        {t('profile.logout')}
      </Button>
    </div>
  )
}
