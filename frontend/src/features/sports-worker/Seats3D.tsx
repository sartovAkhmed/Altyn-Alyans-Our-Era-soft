import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArenaFrame } from './ArenaFrame'
import { createSeatsArena, type SeatsHandle } from './seatsArena'

type Props = { seats: string[]; cols?: number; taken: string[]; mine: string | null; value: string | null; onChange: (code: string) => void; overlay?: ReactNode; tall?: boolean }

const webglOk = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/** 3D hall with tiered rows; tapping a white chair picks that seat. */
export function Seats3D({ seats, cols, taken, mine, value, onChange, overlay, tall }: Props) {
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
  return <ArenaFrame canvasRef={ref} view={hall} label={t('picker.seats3d')} hint={t('picker.hintSeats3d')} overlay={overlay} tall={tall} />
}
