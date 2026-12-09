import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createSportArena, teamsFromSeats, type ArenaHandle, type ArenaSport } from './sportArena'

type Props = { objectName: string; seats: string[]; taken: string[]; mine: string | null; value: string | null; onChange: (code: string) => void }

/** Volleyball gets a court with a net, everything else a football pitch. */
export const sportOf = (objectName: string): ArenaSport => (/волей|volley/i.test(objectName) ? 'volleyball' : 'football')

const webglOk = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/** 3D field with one locker room per team; tapping a white locker picks that position. */
export function Arena3D({ objectName, seats, taken, mine, value, onChange }: Props) {
  const { t } = useTranslation('worker')
  const ref = useRef<HTMLCanvasElement>(null)
  const arena = useRef<ArenaHandle | null>(null)
  const pick = useRef(onChange)
  pick.current = onChange
  const [ok] = useState(webglOk)
  const sport = sportOf(objectName)

  const teams = useMemo(() => teamsFromSeats(seats, taken, mine, (n) => t('picker.team', { n })), [seats, taken, mine, t])

  useEffect(() => {
    if (!ok || !ref.current) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const a = createSportArena(ref.current, { sport, reduceMotion, onPick: (code) => code && pick.current(code) })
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
  return (
    <div className="arena3d">
      <canvas ref={ref} aria-label={t('picker.arena3d')} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }} />
      <div className="arena3d-hint">{t('picker.hint3d')}</div>
    </div>
  )
}
