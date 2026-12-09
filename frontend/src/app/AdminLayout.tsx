import { Suspense, lazy, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router-dom'
import { Loading, Logo } from '@/brand/components'
import { LangSwitcher } from './LangSwitcher'
import { useAuth, type Role } from './auth'

// Ctrl+K global search (Q47) lives in features/search.
const CommandPalette = lazy(() => import('@/features/search'))
const NotificationBell = lazy(() => import('@/features/notifications/Bell'))

type NavItem = { to: string; key: string; roles: Role[] }

const NAV: NavItem[] = [
  { to: '/dashboard', key: 'dashboard', roles: ['superadmin', 'commandant', 'hr'] },
  { to: '/floor-map', key: 'floorMap', roles: ['superadmin', 'commandant'] },
  { to: '/dorm-3d', key: 'dorm3d', roles: ['superadmin', 'commandant'] },
  { to: '/decisions', key: 'decisions', roles: ['superadmin', 'commandant'] },
  { to: '/timeline', key: 'timeline', roles: ['superadmin', 'commandant'] },
  { to: '/imports', key: 'imports', roles: ['superadmin', 'commandant', 'hr'] },
  { to: '/guests', key: 'guests', roles: ['superadmin', 'commandant'] },
  { to: '/requests', key: 'requests', roles: ['superadmin', 'commandant'] },
  { to: '/structure', key: 'structure', roles: ['superadmin', 'commandant'] },
  { to: '/staff', key: 'staff', roles: ['superadmin', 'commandant', 'hr'] },
  { to: '/sports', key: 'sports', roles: ['superadmin', 'sport_admin'] },
  { to: '/instructor', key: 'instructor', roles: ['superadmin', 'sport_admin', 'instructor'] },
  { to: '/exports', key: 'exports', roles: ['superadmin', 'commandant', 'hr', 'sport_admin'] },
  { to: '/audit', key: 'audit', roles: ['superadmin', 'commandant'] },
  { to: '/rules', key: 'rules', roles: ['superadmin'] },
]

export function AdminLayout() {
  const { t } = useTranslation()
  const { me, logout } = useAuth()
  const [paletteOpen, setPaletteOpen] = useState(false)

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  if (!me) return null
  return (
    <div className="app-shell">
      <nav className="sidebar">
        <div className="sidebar-logo" aria-label={t('appName')}>
          <Logo variant="onDark" height={48} />
        </div>
        {NAV.filter((n) => n.roles.includes(me.role)).map((n) => (
          <NavLink key={n.to} to={n.to}>
            {t(`nav.${n.key}`)}
          </NavLink>
        ))}
      </nav>
      <div className="main">
        <header className="topbar">
          {['superadmin', 'commandant'].includes(me.role) && (
            <button className="btn btn-secondary btn-sm" onClick={() => setPaletteOpen(true)} style={{ minWidth: 260, justifyContent: 'space-between' }}>
              <span className="muted">{t('search')}…</span>
              <span className="caps">Ctrl+K</span>
            </button>
          )}
          <div className="grow" />
          <Suspense fallback={null}>
            <NotificationBell />
          </Suspense>
          <LangSwitcher />
          <div style={{ textAlign: 'right', lineHeight: 1.2 }}>
            <div>{me.full_name || me.username}</div>
            <div className="caps">
              {t(`roles.${me.role}`)}
              {me.camp_name ? ` · ${me.camp_name}` : ''}
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={logout}>
            {t('logout')}
          </button>
        </header>
        <main className="content">
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette onClose={() => setPaletteOpen(false)} />
        </Suspense>
      )}
    </div>
  )
}
