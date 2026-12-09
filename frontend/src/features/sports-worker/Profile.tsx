import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { LangSwitcher } from '@/app/LangSwitcher'
import { useAuth } from '@/app/auth'
import { Badge, Button, Logo } from '@/brand/components'
import { clearOfflineData } from '@/offline/db'
import { pendingCount } from '@/offline/queue'
import { runSync, useSyncState } from '@/offline/sync'
import { useOnline, useQueueItems } from '@/offline/useCachedQuery'
import { useMyBed } from './hooks'
import { WorkerTop, initials } from './ui'

export default function Profile() {
  const { t, i18n } = useTranslation('worker')
  const { me, logout } = useAuth()
  const bedQ = useMyBed()
  const person = bedQ.data?.me
  const online = useOnline()
  const queue = useQueueItems()
  const sync = useSyncState()
  const qc = useQueryClient()
  const pending = pendingCount(queue)
  const subtitle =
    person?.type === 'guest'
      ? [t('pass.guest'), person.organization].filter(Boolean).join(' · ')
      : [person?.tab_number && `${t('pass.tabNo')} ${person.tab_number}`, person?.shift && t(`shiftName.${person.shift}`, { defaultValue: person.shift }), person?.rotation_group].filter(Boolean).join(' · ')
  return (
    <>
      <WorkerTop title={t('profile.title')}>
        <div className="row" style={{ gap: 14 }}>
          <span style={{ width: 64, height: 64, borderRadius: 999, background: 'var(--c-yellow)', color: 'var(--c-black)', fontSize: 22, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{initials(me?.full_name)}</span>
          <div className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span style={{ fontSize: 22, fontWeight: 500 }}>{me?.full_name}</span>
            <span style={{ fontSize: 15, color: 'var(--c-light)' }}>{subtitle}</span>
          </div>
        </div>
      </WorkerTop>
      <div className="worker-body">
        <div className="worker-list">
          <div className="row" style={{ minHeight: 64 }}>
            <span className="grow">{t('profile.language')}</span>
            <LangSwitcher large />
          </div>
        </div>
        <div className="worker-list" style={{ padding: '14px 16px' }}>
          <div className="caps" style={{ marginBottom: 8 }}>{t('profile.sync')}</div>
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
        </div>
        <div className="grow" />
        <Button
          variant="secondary"
          size="lg"
          style={{ border: '1px solid var(--c-light)' }}
          onClick={() => {
            void clearOfflineData().finally(logout)
          }}
        >
          {t('profile.logout')}
        </Button>
        <div className="row" style={{ justifyContent: 'center', gap: 8, padding: '4px 0 6px', fontSize: 13, color: 'var(--c-gray)' }}>
          <span style={{ opacity: 0.5, display: 'flex' }}><Logo variant="onYellow" height={16} /></span>
          Альянс Алтын{me?.camp_name ? ` · ${me.camp_name}` : ''}
        </div>
      </div>
    </>
  )
}
