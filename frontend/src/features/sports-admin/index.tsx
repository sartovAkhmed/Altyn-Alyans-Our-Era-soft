// Sports admin (desktop) mounted at /sports/*: objects, activity types, sections, schedule templates, sessions.
import { useTranslation } from 'react-i18next'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { PageHeader } from '@/brand/components'
import ActivityTypes from './ActivityTypes'
import Objects from './Objects'
import Sections from './Sections'
import Sessions from './Sessions'
import Templates from './Templates'
import InstructorPage from '@/features/instructor'

const TABS = ['objects', 'types', 'sections', 'schedule', 'sessions', 'attendance'] as const

export default function SportsAdminPage() {
  const { t } = useTranslation('sportsAdmin')
  return (
    <div className="sa">
      <PageHeader title={t('pageTitle')} subtitle={t('setupOrder')} />
      {/* Setup is a real sequence: each tab needs the one before it. */}
      <nav className="sa-steps" aria-label={t('setupOrderTitle')}>
        {TABS.map((k, i) => (
          <NavLink key={k} to={`/sports/${k}`} className="sa-step">
            <span className="sa-step-n">{i + 1}</span>
            <span className="sa-step-text">
              <span className="sa-step-name">{t(`tabs.${k}`)}</span>
              <span className="sa-step-hint">{t(`tabHints.${k}`)}</span>
            </span>
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Navigate to="/sports/objects" replace />} />
        <Route path="objects" element={<Objects />} />
        <Route path="types" element={<ActivityTypes />} />
        <Route path="sections" element={<Sections />} />
        <Route path="schedule" element={<Templates />} />
        <Route path="sessions" element={<Sessions />} />
        <Route path="attendance/*" element={<InstructorPage />} />
        <Route path="*" element={<Navigate to="/sports/objects" replace />} />
      </Routes>
    </div>
  )
}
