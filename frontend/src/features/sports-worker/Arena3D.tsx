import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArenaFrame } from './ArenaFrame'
import { teamLabel } from './helpers'
import { createSportArena, teamsFromSeats, type ArenaHandle, type ArenaSport } from './sportArena'

/** names: SP19 team names (empty team = placeholder label); onTeam / overlay / tall: used by the layout editor. */
type Props = {
  sport: ArenaSport; seats: string[]; taken: string[]; mine: string | null; value: string | null; onChange: (code: string) => void
  names?: Record<string, string>; onTeam?: (code: string) => void; overlay?: ReactNode; tall?: boolean
}


const webglOk = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/** 3D field with one locker room per team; tapping a white locker picks that position. */
export function Arena3D({ sport, seats, taken, mine, value, onChange, names, onTeam, overlay, tall }: Props) {
  const { t } = useTranslation('worker')
  const ref = useRef<HTMLCanvasElement>(null)
  const arena = useRef<ArenaHandle | null>(null)
  const pick = useRef(onChange)
  pick.current = onChange
  const team = useRef(onTeam)
  team.current = onTeam
  const [ok] = useState(webglOk)

  const teams = useMemo(() => teamsFromSeats(seats, taken, mine, (code) => teamLabel(code, names, (c) => t('picker.unnamedTeam', { code: c }))), [seats, taken, mine, names, t])

  useEffect(() => {
    if (!ok || !ref.current) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const a = createSportArena(ref.current, { sport, reduceMotion, onPick: (code) => code && pick.current(code), onTeam: (code) => team.current?.(code) })
    arena.current = a
    return () => {
      a.dispose()
      arena.current = null
    }
  }, [ok, sport])

  useEffect(() => {
    arena.current?.update({ teams, selected: value })
  }, [teams, value, ok, sport])

  if (!ok || teams.length === 0) return null
  return <ArenaFrame canvasRef={ref} view={arena} label={t('picker.arena3d')} hint={t('picker.hint3d')} overlay={overlay} tall={tall} />
}
