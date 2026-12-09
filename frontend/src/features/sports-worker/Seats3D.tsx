import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createSeatsArena, type SeatsHandle } from './seatsArena'

type Props = { seats: string[]; cols?: number; taken: string[]; mine: string | null; value: string | null; onChange: (code: string) => void }

const webglOk = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/** 3D hall with tiered rows; tapping a white chair picks that seat. */
export function Seats3D({ seats, cols, taken, mine, value, onChange }: Props) {
  const { t } = useTranslation('worker')
  const ref = useRef<HTMLCanvasElement>(null)
  const hall = useRef<SeatsHandle | null>(null)
  const pick = useRef(onChange)
  pick.current = onChange
  const [ok] = useState(webglOk)

  useEffect(() => {
    if (!ok || !ref.current) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const h = createSeatsArena(ref.current, { reduceMotion, onPick: (code) => pick.current(code) })
    hall.current = h
    return () => {
      h.dispose()
      hall.current = null
    }
  }, [ok])

  useEffect(() => {
    hall.current?.update({ seats, cols, taken, mine, selected: value, rowLabel: (n) => String(n) })
  }, [seats, cols, taken, mine, value, ok])

  if (!ok || seats.length === 0) return null
  return (
    <div className="arena3d">
      <canvas ref={ref} aria-label={t('picker.seats3d')} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }} />
      <div className="arena3d-hint">{t('picker.hintSeats3d')}</div>
    </div>
  )
}
