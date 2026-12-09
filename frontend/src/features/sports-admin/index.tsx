// Sports admin (desktop) mounted at /sports/*: objects, activity types, sections, schedule templates, sessions.
import { useTranslation } from 'react-i18next'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import ActivityTypes from './ActivityTypes'
import Objects from './Objects'
import Sections from './Sections'
import Sessions from './Sessions'
import Templates from './Templates'

const TABS = ['objects', 'types', 'sections', 'schedule', 'sessions'] as const

export default function SportsAdminPage() {
  const { t } = useTranslation('sportsAdmin')
  return (
    <div>
      <div className="row wrap" style={{ marginBottom: 16, borderBottom: '1px solid var(--c-bed-free)' }}>
        {TABS.map((k) => (
          <NavLink key={k} to={k} style={({ isActive }) => ({ padding: '10px 14px', textDecoration: 'none', fontWeight: 500, color: isActive ? 'var(--c-black)' : 'var(--c-gray)', borderBottom: `3px solid ${isActive ? 'var(--c-yellow)' : 'transparent'}` })}>
            {t(`tabs.${k}`)}
          </NavLink>
        ))}
      </div>
      <div className="alert" style={{ marginBottom: 20, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <b>{t('setupOrderTitle')}</b>
        <span>{t('setupOrder')}</span>
      </div>
      <Routes>
        <Route index element={<Navigate to="objects" replace />} />
        <Route path="objects" element={<Objects />} />
        <Route path="types" element={<ActivityTypes />} />
        <Route path="sections" element={<Sections />} />
        <Route path="schedule" element={<Templates />} />
        <Route path="sessions" element={<Sessions />} />
        <Route path="*" element={<Navigate to="objects" replace />} />
      </Routes>
    </div>
  )
}
