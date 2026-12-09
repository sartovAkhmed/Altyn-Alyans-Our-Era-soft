import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'
import { Logo } from '@/brand/components'

/** Mobile shell for shift workers and guests: big fonts (>=18px), big buttons (>=56px). */
export function WorkerLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return (
    <div className="worker-shell">
      {!online && (
        <div style={{ background: 'var(--c-dark)', color: 'var(--c-white)', padding: '10px 16px' }}>{t('offline')}</div>
      )}
      <header className="worker-header">
        <Logo variant="onLight" height={32} />
      </header>
      <div style={{ flex: 1, padding: 16 }}>{children}</div>
      <nav className="worker-tabs">
        <NavLink to="/m" end>
          {t('nav.myBed')}
        </NavLink>
        <NavLink to="/m/schedule">{t('nav.schedule')}</NavLink>
        <NavLink to="/m/bookings">{t('nav.myBookings')}</NavLink>
        <NavLink to="/m/profile">{t('nav.profile')}</NavLink>
      </nav>
    </div>
  )
}
