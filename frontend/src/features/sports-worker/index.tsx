// Worker and guest app mounted at /m/* inside WorkerLayout (bottom tabs: pass, sport, requests, profile). Nested routes: index, qr, sport, sport/recurring, requests, requests/new, profile.
import { lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Button } from '@/brand/components'
import { dismissSummary, useAutoSync, useSyncState } from '@/offline/sync'
import MyBed from './MyBed'
import Profile from './Profile'
import QrPass from './QrPass'
import Schedule from './Schedule'

const Recurring = lazy(() => import('./Recurring'))
const Requests = lazy(() => import('@/features/service-requests/Requests'))
const NewRequest = lazy(() => import('@/features/service-requests/NewRequest'))
const Notifications = lazy(() => import('@/features/notifications/WorkerNotifications'))

function SyncBanner() {
  const { t } = useTranslation('worker')
  const { lastSummary } = useSyncState()
  if (!lastSummary || lastSummary.sent === 0) return null
  return (
    <div className={`alert ${lastSummary.rejected.length ? 'alert-alarm' : 'alert-norm'}`} style={{ margin: 16 }}>
      <div>{t('sync.done', { booked: lastSummary.booked })}</div>
      {lastSummary.rejected.map((r) => (
        <div key={r.client_id}>{r.meta?.section_name ?? `#${r.session}`}: {r.rule_code ? `${r.rule_code}: ` : ''}{r.text ?? t('bookings.rejectedNoReason')}</div>
      ))}
      <Button variant="secondary" size="sm" style={{ marginTop: 8 }} onClick={dismissSummary}>{t('sheet.ok')}</Button>
    </div>
  )
}

export default function WorkerApp() {
  useAutoSync()
  return (
    <>
      <SyncBanner />
      <Routes>
        <Route index element={<MyBed />} />
        <Route path="qr" element={<QrPass />} />
        <Route path="sport" element={<Schedule />} />
        <Route path="sport/recurring" element={<Recurring />} />
        <Route path="schedule/*" element={<Navigate to="/m/sport" replace />} />
        <Route path="bookings" element={<Navigate to="/m/sport" replace />} />
        <Route path="requests" element={<Requests />} />
        <Route path="requests/new" element={<NewRequest />} />
        <Route path="profile" element={<Profile />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="*" element={<Navigate to="/m" replace />} />
      </Routes>
    </>
  )
}
