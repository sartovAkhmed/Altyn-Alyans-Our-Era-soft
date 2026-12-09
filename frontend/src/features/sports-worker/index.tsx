// Worker app mounted at /m/* inside WorkerLayout (bottom tabs). Nested routes: index, schedule, bookings, profile.
import { lazy } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Button } from '@/brand/components'
import { dismissSummary, useAutoSync, useSyncState } from '@/offline/sync'
import Bookings from './Bookings'
import MyBed from './MyBed'
import Profile from './Profile'
import Schedule from './Schedule'

const Recurring = lazy(() => import('./Recurring'))

function SyncBanner() {
  const { t } = useTranslation('worker')
  const { lastSummary } = useSyncState()
  if (!lastSummary || lastSummary.sent === 0) return null
  return (
    <div className={`alert ${lastSummary.rejected.length ? 'alert-alarm' : 'alert-norm'}`} style={{ marginBottom: 16 }}>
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
        <Route path="schedule" element={<Schedule />} />
        <Route path="schedule/recurring" element={<Recurring />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/m" replace />} />
      </Routes>
    </>
  )
}
