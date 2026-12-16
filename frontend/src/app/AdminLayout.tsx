import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Loading, Logo } from '@/brand/components'
import { usePendingDecisions } from '@/features/housing-shared/api'
import { Assistant } from '@/features/assistant'
import { LangSwitcher } from './LangSwitcher'
import { useAuth, type Role } from './auth'

// Ctrl+K global search (Q47) lives in features/search.
const CommandPalette = lazy(() => import('@/features/search'))
const NotificationBell = lazy(() => import('@/features/notifications/Bell'))

type NavItem = { to: string; key: string; roles: Role[]; icon: ReactNode; match?: string[] }
type NavGroup = { key: string | null; items: NavItem[] }

const HOUSING: Role[] = ['superadmin', 'commandant']
const i = (d: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
)

// Sections follow the commandant's day: overview, housing work, people and data, sport, control.
const GROUPS: NavGroup[] = [
  { key: null, items: [{ to: '/dashboard', key: 'dashboard', roles: [...HOUSING, 'hr'], icon: i(<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>) }] },
  {
    key: 'housing',
    items: [
      { to: '/floor-map', key: 'housing', match: ['/floor-map', '/dorm-3d'], roles: HOUSING, icon: i(<><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></>) },
      { to: '/decisions', key: 'decisions', roles: HOUSING, icon: i(<><path d="M12 3l9 16H3z" /><path d="M12 10v4M12 17h.01" /></>) },
      { to: '/timeline', key: 'timeline', roles: HOUSING, icon: i(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M7 14h6M7 17h10" /></>) },
      { to: '/guests', key: 'guests', roles: HOUSING, icon: i(<><path d="M4 21v-2a4 4 0 0 1 4-4h4" /><circle cx="10" cy="8" r="4" /><path d="M17 14v6M14 17h6" /></>) },
      { to: '/requests', key: 'requests', roles: HOUSING, icon: i(<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />) },
      { to: '/game', key: 'game', roles: [...HOUSING, 'hr', 'sport_admin', 'instructor'], icon: i(<><rect x="2" y="7" width="20" height="11" rx="5" /><path d="M7 11v3M5.5 12.5h3M15 12h.01M18 13.5h.01" /></>) },
    ],
  },
  {
    key: 'people',
    items: [
      { to: '/imports', key: 'imports', roles: [...HOUSING, 'hr'], icon: i(<><path d="M12 3v12M7 10l5 5 5-5" /><path d="M4 17v3h16v-3" /></>) },
      { to: '/staff', key: 'staff', roles: [...HOUSING, 'hr'], icon: i(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6" /></>) },
      { to: '/exports', key: 'exports', roles: [...HOUSING, 'hr', 'sport_admin'], icon: i(<><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M12 18v-6M9 15l3 3 3-3" /></>) },
    ],
  },
  {
    key: 'sport',
    items: [
      { to: '/sports', key: 'sports', roles: ['superadmin', 'sport_admin'], icon: i(<><circle cx="12" cy="12" r="9" /><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18M3 12h18" /></>) },
      { to: '/instructor', key: 'instructor', roles: ['instructor'], icon: i(<><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></>) },
    ],
  },
  {
    key: 'control',
    items: [
      { to: '/audit', key: 'audit', roles: HOUSING, icon: i(<><path d="M12 8v4l3 2" /><circle cx="12" cy="12" r="9" /></>) },
      { to: '/structure', key: 'settings', match: ['/structure', '/rules'], roles: HOUSING, icon: i(<><path d="M4 6h10M4 12h16M4 18h7" /><circle cx="17" cy="6" r="2" /><circle cx="14" cy="18" r="2" /></>) },
    ],
  },
]

/** Open cases for the commandant, shown as a counter next to «Требует решения». */
function DecisionsCount() {
  const q = usePendingDecisions(null)
  const n = q.data?.length ?? 0
  return n > 0 ? <span className="nav-count">{n}</span> : null
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')

export function AdminLayout() {
  const { t } = useTranslation()
  const { me, logout } = useAuth()
  const { pathname } = useLocation()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)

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
  // Narrow screens: the menu closes after navigation.
  useEffect(() => setNavOpen(false), [pathname])

  if (!me) return null
  const name = me.full_name || me.username
  const canSearch = HOUSING.includes(me.role)
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((n) => n.roles.includes(me.role)) })).filter((g) => g.items.length)
  return (
    <div className={`app-shell ${navOpen ? 'nav-open' : ''}`}>
      <nav className="sidebar" aria-label={t('menu')}>
        <div className="sidebar-logo" aria-label={t('appName')}>
          <Logo variant="onDark" height={44} />
        </div>
        <div className="sidebar-nav">
          {groups.map((g) => (
            <div key={g.key ?? 'top'} className="nav-group">
              {g.key && <div className="nav-group-title">{t(`navGroup.${g.key}`)}</div>}
              {g.items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  title={t(`navHint.${n.key}`)}
                  className={({ isActive }) => (isActive || n.match?.some((m) => pathname.startsWith(m)) ? 'active' : '')}
                >
                  <span className="nav-icon">{n.icon}</span>
                  <span className="grow">{t(`nav.${n.key}`)}</span>
                  {n.key === 'decisions' && <DecisionsCount />}
                </NavLink>
              ))}
            </div>
          ))}
        </div>
        <div className="sidebar-user">
          <span className="sidebar-avatar" aria-hidden>{initials(name)}</span>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="sidebar-user-name">{name}</div>
            <div className="sidebar-user-role">{t(`roles.${me.role}`)}{me.camp_name ? ` · ${me.camp_name}` : ''}</div>
          </div>
          <button type="button" className="sidebar-logout" onClick={logout} aria-label={t('logout')} title={t('logout')}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" /></svg>
          </button>
        </div>
      </nav>
      <div className="nav-scrim" onClick={() => setNavOpen(false)} aria-hidden />
      <div className="main">
        <header className="topbar">
          <button type="button" className="topbar-burger" onClick={() => setNavOpen(true)} aria-label={t('menu')}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          {canSearch && (
            <button type="button" className="topbar-search" onClick={() => setPaletteOpen(true)} aria-label={t('searchHint')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <span className="grow">{t('searchHint')}</span>
              <kbd>Ctrl K</kbd>
            </button>
          )}
          <div className="grow" />
          <LangSwitcher />
          <Suspense fallback={null}>
            <NotificationBell />
          </Suspense>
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
      <Assistant variant="admin" />
    </div>
  )
}
