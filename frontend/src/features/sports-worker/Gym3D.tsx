import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArenaFrame } from './ArenaFrame'
import { createGymArena, type GymHandle, type GymMachine } from './gymArena'

type Props = { machines: GymMachine[]; taken: string[]; mine: string | null; value: string | null; onChange: (code: string) => void; overlay?: ReactNode; tall?: boolean }

const webglOk = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/** 3D gym: each machine on a coloured mat; tapping a white mat picks that machine. */
export function Gym3D({ machines, taken, mine, value, onChange, overlay, tall }: Props) {
  const { t } = useTranslation('worker')
  const ref = useRef<HTMLCanvasElement>(null)
  const gym = useRef<GymHandle | null>(null)
  const pick = useRef(onChange)
  pick.current = onChange
  const [ok] = useState(webglOk)

  useEffect(() => {
    if (!ok || !ref.current) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const g = createGymArena(ref.current, { reduceMotion, onPick: (code) => pick.current(code) })
    gym.current = g
    return () => {
      g.dispose()
      gym.current = null
    }
  }, [ok])

  useEffect(() => {
    gym.current?.update({ machines, taken, mine, selected: value })
  }, [machines, taken, mine, value, ok])

  if (!ok || machines.length === 0) return null
  return <ArenaFrame canvasRef={ref} view={gym} label={t('picker.gym3d')} hint={t('picker.hintGym3d')} overlay={overlay} tall={tall} />
}
