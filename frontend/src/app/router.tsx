// Central router. Each feature owns its folder and exports a default page component from
// src/features/<feature>/index.tsx. Features with sub-pages use nested <Routes> inside (path "x/*").
import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Loading } from '@/brand/components'
import { homeFor, useAuth, type Role } from './auth'
import { AdminLayout } from './AdminLayout'
import { WorkerLayout } from './WorkerLayout'

const LoginPage = lazy(() => import('@/features/auth'))
const DashboardPage = lazy(() => import('@/features/dashboard'))
const FloorMapPage = lazy(() => import('@/features/floor-map'))
const Dorm3DPage = lazy(() => import('@/features/dorm-3d'))
const DecisionsPage = lazy(() => import('@/features/decisions'))
const TimelinePage = lazy(() => import('@/features/timeline'))
const ImportsPage = lazy(() => import('@/features/imports'))
const GuestsPage = lazy(() => import('@/features/guests'))
const StructurePage = lazy(() => import('@/features/structure'))
const StaffPage = lazy(() => import('@/features/staff'))
const RulesPage = lazy(() => import('@/features/rules'))
const SportsAdminPage = lazy(() => import('@/features/sports-admin'))
const InstructorPage = lazy(() => import('@/features/instructor'))
const ExportsPage = lazy(() => import('@/features/exports'))
const AuditPage = lazy(() => import('@/features/audit'))
const ServiceRequestsPage = lazy(() => import('@/features/service-requests'))
const NotificationsPage = lazy(() => import('@/features/notifications'))
const WorkerApp = lazy(() => import('@/features/sports-worker'))
const GamePage = lazy(() => import('@/features/game'))

export const ADMIN_ROLES: Role[] = ['superadmin', 'commandant', 'hr', 'sport_admin', 'instructor']
const HOUSING: Role[] = ['superadmin', 'commandant']

function Guard({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  // Remember where the person was going: after signing in they land there, not on the home page.
  if (!me) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (!roles.includes(me.role)) return <Navigate to={homeFor(me.role)} replace />
  return <>{children}</>
}

function Home() {
  const { me, loading } = useAuth()
  if (loading) return <Loading />
  return <Navigate to={me ? homeFor(me.role) : '/login'} replace />
}

export function AppRoutes() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<Home />} />
        <Route
          element={
            <Guard roles={ADMIN_ROLES}>
              <AdminLayout />
            </Guard>
          }
        >
          <Route path="dashboard" element={<Guard roles={[...HOUSING, 'hr']}><DashboardPage /></Guard>} />
          <Route path="floor-map" element={<Guard roles={HOUSING}><FloorMapPage /></Guard>} />
          <Route path="dorm-3d" element={<Guard roles={HOUSING}><Dorm3DPage /></Guard>} />
          <Route path="decisions" element={<Guard roles={HOUSING}><DecisionsPage /></Guard>} />
          <Route path="timeline" element={<Guard roles={HOUSING}><TimelinePage /></Guard>} />
          <Route path="imports/*" element={<Guard roles={[...HOUSING, 'hr']}><ImportsPage /></Guard>} />
          <Route path="guests/*" element={<Guard roles={HOUSING}><GuestsPage /></Guard>} />
          <Route path="structure/*" element={<Guard roles={HOUSING}><StructurePage /></Guard>} />
          <Route path="staff/*" element={<Guard roles={[...HOUSING, 'hr']}><StaffPage /></Guard>} />
          <Route path="rules" element={<Guard roles={['superadmin']}><RulesPage /></Guard>} />
          <Route path="game" element={<Guard roles={['superadmin', 'commandant', 'hr', 'sport_admin', 'instructor']}><GamePage /></Guard>} />
          <Route path="sports/*" element={<Guard roles={['superadmin', 'sport_admin']}><SportsAdminPage /></Guard>} />
          <Route path="instructor/*" element={<Guard roles={['superadmin', 'sport_admin', 'instructor']}><InstructorPage /></Guard>} />
          <Route path="exports" element={<Guard roles={['superadmin', 'commandant', 'hr', 'sport_admin']}><ExportsPage /></Guard>} />
          <Route path="audit" element={<Guard roles={HOUSING}><AuditPage /></Guard>} />
          <Route path="requests" element={<Guard roles={HOUSING}><ServiceRequestsPage /></Guard>} />
          <Route path="notifications" element={<NotificationsPage />} />
        </Route>
        <Route
          path="/m/*"
          element={
            <Guard roles={['worker', 'guest']}>
              <WorkerLayout>
                <WorkerApp />
              </WorkerLayout>
            </Guard>
          }
        />
        <Route path="*" element={<Home />} />
      </Routes>
    </Suspense>
  )
}
