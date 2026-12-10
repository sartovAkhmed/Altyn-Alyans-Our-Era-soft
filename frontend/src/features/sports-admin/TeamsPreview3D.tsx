// Read-only 3D field for the admin (SP21): the object shows an example, the section shows its real teams x players.
import { Suspense, lazy, useMemo } from 'react'
import { Loading } from '@/brand/components'
import { seatCodes, teamsLayout } from '../sports-worker/helpers'
import type { ArenaSport } from '../sports-worker/sportArena'
import '../sports-worker/sport3d.css'

const Arena3D = lazy(() => import('../sports-worker/Arena3D').then((m) => ({ default: m.Arena3D })))

const noop = () => undefined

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
