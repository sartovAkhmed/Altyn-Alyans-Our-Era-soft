import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useNotifications } from './api'

/** Worker app: bell with the unread count, leads to /m/notifications. 56px target for gloves. */
export function WorkerBell({ dark = true }: { dark?: boolean }) {
  const { t } = useTranslation('notifications')
  const q = useNotifications(true, true)
  const n = q.data?.length ?? 0
  return (
    <Link to="/m/notifications" className={`w-bell ${dark ? 'on-dark' : ''}`} aria-label={n ? t('unreadN', { count: n }) : t('title')}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
      </svg>
      {n > 0 && <span className="w-bell-n">{n > 99 ? '99+' : n}</span>}
    </Link>
  )
}
