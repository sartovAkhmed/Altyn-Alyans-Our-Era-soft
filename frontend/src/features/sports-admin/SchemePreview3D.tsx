// Read-only 3D schemes for the admin forms: the object's field example (SP21) and every template in the section form.
import { Suspense, lazy, useMemo } from 'react'
import { Loading } from '@/brand/components'
import { useTranslation } from 'react-i18next'
import { gridLayout, gymMachines, seatCodes, sportOf, teamsLayout } from '../sports-worker/helpers'
import type { Layout, LayoutTemplate } from '../sports-worker/types'
import type { ArenaSport } from '../sports-worker/sportArena'
import '../sports-worker/sport3d.css'

const Arena3D = lazy(() => import('../sports-worker/Arena3D').then((m) => ({ default: m.Arena3D })))

const noop = () => undefined

/** A new scheme starts with something to see in 3D (the admin changes it right there): 3 x 6 seats, four machines,
 *  a football field. Cards keep the number of lockers. */
export function starterLayout(template: LayoutTemplate): Layout | null {
  if (template === 'seats') return gridLayout(3, 6)
  if (template === 'gym') return { machines: (['treadmill', 'bike', 'bench', 'rack'] as const).map((kind, i) => ({ code: `M${i + 1}`, name: '', kind })) }
  if (template === 'teams') return { sport: 'football' }
  return null
}

/** Teams of the example on the object's form: the section decides the real number. */
export const EXAMPLE_TEAMS = 2

/** Players per team in the example: the field's capacity split between the example teams (1..14). */
export const exampleTeamSize = (capacity: number) => Math.max(1, Math.min(14, Math.floor((capacity || 10) / EXAMPLE_TEAMS)))

export function TeamsPreview3D({ sport, teams, size }: { sport: ArenaSport; teams: number; size: number }) {
  const seats = useMemo(() => (teams > 0 && size > 0 ? seatCodes('teams', teamsLayout(teams, size)) : []), [teams, size])
  if (seats.length === 0) return null
  return (
    <Suspense fallback={<Loading />}>
      <Arena3D sport={sport} seats={seats} taken={[]} mine={null} value={null} onChange={noop} />
    </Suspense>
  )
}

const Lockers3D = lazy(() => import('../sports-worker/Lockers3D').then((m) => ({ default: m.Lockers3D })))
const Seats3D = lazy(() => import('../sports-worker/Seats3D').then((m) => ({ default: m.Seats3D })))
const Gym3D = lazy(() => import('../sports-worker/Gym3D').then((m) => ({ default: m.Gym3D })))

/** Read-only 3D scheme of any template, as the worker will see it (section form). Teams: the section's teams x players. */
export function SchemePreview3D({ template, layout, capacity, teams = 0, size = 0 }: { template: LayoutTemplate; layout: Layout | null; capacity: number; teams?: number; size?: number }) {
  const { t } = useTranslation('sportsAdmin')
  if (template === 'teams') return <TeamsPreview3D sport={sportOf(layout)} teams={teams} size={size} />
  if (template === 'cards') return capacity > 0 ? <Suspense fallback={<Loading />}><Lockers3D capacity={capacity} booked={0} /></Suspense> : null
  const seats = seatCodes(template, layout)
  if (seats.length === 0) return null
  return (
    <Suspense fallback={<Loading />}>
      {template === 'seats'
        ? <Seats3D seats={seats} cols={layout?.cols} taken={[]} mine={null} value={null} onChange={noop} />
        : <Gym3D machines={gymMachines(layout, seats, (k) => t(`common:machineKinds.${k}`))} taken={[]} mine={null} value={null} onChange={noop} />}
    </Suspense>
  )
}
