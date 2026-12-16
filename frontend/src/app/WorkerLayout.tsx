import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router-dom'
import { Assistant } from '@/features/assistant'

const icon = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

/** Mobile shell for shift workers and guests: big fonts (>=18px), big buttons (>=56px). Screens render their own header. */
export function WorkerLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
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
  const fullscreen = pathname.endsWith('/qr')
  return (
    <div className="worker-shell" style={fullscreen ? { background: 'var(--c-black)' } : undefined}>
      {!online && (
        <div style={{ background: 'var(--c-dark)', color: 'var(--c-white)', padding: '10px 16px' }}>{t('offline')}</div>
      )}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>{children}</div>
      {!fullscreen && (
        <div className="worker-tabbar">
          <nav className="worker-tabs">
            <NavLink to="/m" end>
              <svg {...icon}><rect x="5" y="6" width="14" height="16" rx="2" /><path d="M10 2h4v4h-4zM9 16h6M12 10v2" /></svg>
              {t('nav.pass')}
            </NavLink>
            <NavLink to="/m/sport">
              <svg {...icon}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
              {t('nav.sport')}
            </NavLink>
            <NavLink to="/m/requests">
              <svg {...icon}><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></svg>
              {t('nav.requests')}
            </NavLink>
            <NavLink to="/m/profile">
              <svg {...icon}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
              {t('nav.profile')}
            </NavLink>
          </nav>
        </div>
      )}
      {!fullscreen && <Assistant variant="worker" />}
    </div>
  )
}
