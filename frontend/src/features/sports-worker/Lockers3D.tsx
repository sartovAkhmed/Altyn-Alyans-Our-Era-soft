import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArenaFrame } from './ArenaFrame'
import { createLockersArena, type LockersHandle } from './lockersArena'

type Props = {
  capacity: number
  booked: number
  mine: boolean
  /** Header line under the title, e.g. "18:00 - 19:00". */
  time?: string
  /** Tap on a free locker (books in the worker sheet). Without it the lockers are only shown. */
  onPick?: () => void
  overlay?: ReactNode
  tall?: boolean
}

const webglOk = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/** "Cards" sessions (free visit) as a row of numbered lockers: red taken, white free; tap a free one to book. */
export function Lockers3D({ capacity, booked, mine, time, onPick, overlay, tall }: Props) {
  const { t } = useTranslation('worker')
  const ref = useRef<HTMLCanvasElement>(null)
  const hall = useRef<LockersHandle | null>(null)
  const pick = useRef(onPick)
  pick.current = onPick
  const [ok] = useState(webglOk)

  useEffect(() => {
    if (!ok || !ref.current) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const h = createLockersArena(ref.current, { reduceMotion, onPick: () => pick.current?.() })
    hall.current = h
    return () => {
      h.dispose()
      hall.current = null
    }
  }, [ok])

  useEffect(() => {
    hall.current?.update({ capacity, booked, mine, interactive: !!onPick })
  }, [capacity, booked, mine, onPick, ok])

  const head = (
    <div className="lockers-head">
      <span className="lockers-title">{t('lockers.title')}</span>
      <span className="lockers-count">{Math.min(booked, capacity)}/{capacity}</span>
      {time && <span className="lockers-time">{time}</span>}
    </div>
  )
  if (!ok || capacity <= 0) return head
  return <ArenaFrame canvasRef={ref} view={hall} top={head} label={t('lockers.label')} hint={onPick ? t('lockers.hint') : t('lockers.hintView')} overlay={overlay} tall={tall} />
}
