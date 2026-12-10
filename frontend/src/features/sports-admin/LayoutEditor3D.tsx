// The 3D scene is the layout editor (SP20): tap a team / seat / machine in 3D to select it, change it with the
// toolbar drawn over the scene. Every change redraws the scene at once. Booked places cannot be removed: those
// buttons are disabled here, and the server refuses with SP20 anyway.
import { Suspense, lazy, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loading } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { gymMachines, layoutCapacity, seatCodes, sportOf, TEAM_NAME_MAX, teamLabel, teamOfSeat } from '../sports-worker/helpers'
import { MACHINE_KINDS, type Layout, type LayoutTemplate, type MachineKind } from '../sports-worker/types'
import {
  addCol, addMachine, addRow, addTeam, gridSize, MAX_GRID, MAX_LOCKERS, MAX_TEAM_SIZE, MAX_TEAMS, removeCol, removedBooked,
  removeMachine, removeRow, removeSeat, removeTeam, resizeTeam, teamBooked, teamMinSize,
} from './layoutEdit'
import '../sports-worker/sport3d.css'

const Arena3D = lazy(() => import('../sports-worker/Arena3D').then((m) => ({ default: m.Arena3D })))
const Seats3D = lazy(() => import('../sports-worker/Seats3D').then((m) => ({ default: m.Seats3D })))
const Gym3D = lazy(() => import('../sports-worker/Gym3D').then((m) => ({ default: m.Gym3D })))
const Lockers3D = lazy(() => import('../sports-worker/Lockers3D').then((m) => ({ default: m.Lockers3D })))

type Props = {
  template: LayoutTemplate
  layout: Layout | null
  capacity: number
  /** Booked seat codes (session) — shown red and protected from removal. */
  taken?: string[]
  /** Active bookings (cards: the lockers cannot go below it). */
  booked?: number
  /** SP19 team names of the session. */
  names?: Record<string, string>
  onChange: (layout: Layout | null, capacity: number) => void
  /** Session mode: rename a team that has players (SP19). */
  onRename?: (team: string, name: string) => void
}

export function LayoutEditor3D({ template, layout, capacity, taken = [], booked = 0, names, onChange, onRename }: Props) {
  const { t } = useTranslation('sportsAdmin')
  const [sel, setSel] = useState<string | null>(null)
  const [rename, setRename] = useState<string | null>(null)
  const [kind, setKind] = useState<MachineKind>('treadmill')
  const l = layout ?? {}
  const set = (next: Layout) => onChange(next, layoutCapacity(template, next))
  const ask = (title: string) => confirmDialog({ title, text: t('ed.removeText'), ok: t('ed.remove'), danger: true })
  const step = (label: string, value: number, onMinus: () => void, onPlus: () => void, minusOff: boolean, plusOff: boolean, minusHint?: string) => (
    <div className="layout-ed-box">
      <span>{label}</span>
      <button type="button" className="layout-ed-btn" aria-label={`${label} −`} title={minusOff ? minusHint : undefined} disabled={minusOff} onClick={onMinus}>−</button>
      <span className="layout-ed-num">{value}</span>
      <button type="button" className="layout-ed-btn" aria-label={`${label} +`} disabled={plusOff} onClick={onPlus}>+</button>
    </div>
  )
  const sp20 = `SP20: ${t('ed.sp20')}`
  // No places yet (a new object): the toolbar alone, the scene appears with the first place.
  const show = (scene: ReactNode, overlay: ReactNode) =>
    seatCodes(template, l).length === 0 ? <div className="layout-ed-static">{overlay}</div> : <Suspense fallback={<Loading />}>{scene}</Suspense>

  if (template === 'cards') {
    const overlay = <div className="layout-ed">{step(t('ed.lockers'), capacity, () => onChange(null, capacity - 1), () => onChange(null, capacity + 1), capacity <= Math.max(1, booked), capacity >= MAX_LOCKERS, sp20)}</div>
    return (
      <Suspense fallback={<Loading />}>
        <Lockers3D capacity={capacity} booked={booked} taken={taken} overlay={overlay} tall />
      </Suspense>
    )
  }

  if (template === 'teams') {
    const teams = l.teams ?? []
    const team = teams.find((x) => x.code === sel) ?? null
    const label = (code: string) => teamLabel(code, names, (c) => t('worker:picker.unnamedTeam', { code: c }))
    const players = team ? teamBooked(team.code, taken) : 0
    const overlay = (
      <div className="layout-ed">
        <div className="layout-ed-box">
          <button type="button" className="layout-ed-btn" disabled={teams.length >= MAX_TEAMS} title={teams.length >= MAX_TEAMS ? t('ed.maxTeams', { n: MAX_TEAMS }) : undefined}
            onClick={() => { const next = addTeam(l); set(next); setSel(next.teams?.at(-1)?.code ?? null) }}>
            + {t('ed.addTeam')}
          </button>
          <span className="muted">{t('ed.teamsCount', { count: teams.length })}</span>
        </div>
        {team && (
          <div className="layout-ed-box on">
            <span className="layout-ed-title" title={label(team.code)}>{label(team.code)}</span>
            <button type="button" className="layout-ed-btn" aria-label={t('ed.fewer')} disabled={team.size <= Math.max(1, teamMinSize(team.code, taken))} title={teamMinSize(team.code, taken) >= team.size ? sp20 : undefined} onClick={() => set(resizeTeam(l, team.code, -1))}>−</button>
            <span className="layout-ed-num">{team.size}</span>
            <button type="button" className="layout-ed-btn" aria-label={t('ed.more')} disabled={team.size >= MAX_TEAM_SIZE} onClick={() => set(resizeTeam(l, team.code, 1))}>+</button>
            <span>{t('ed.players', { booked: players })}</span>
            {onRename && players > 0 && rename === null && (
              <button type="button" className="layout-ed-btn" onClick={() => setRename(names?.[team.code] ?? '')}>{t('ed.rename')}</button>
            )}
            {onRename && rename !== null && (
              <>
                <input className="input" autoFocus maxLength={TEAM_NAME_MAX} value={rename} aria-label={t('ed.rename')} onChange={(e) => setRename(e.target.value)} />
                <button type="button" className="layout-ed-btn" disabled={!rename.trim()} onClick={() => { onRename(team.code, rename); setRename(null) }}>OK</button>
                <button type="button" className="layout-ed-btn" onClick={() => setRename(null)}>×</button>
              </>
            )}
            <button type="button" className="layout-ed-btn danger" disabled={players > 0 || teams.length <= 1} title={players > 0 ? sp20 : undefined}
              onClick={async () => { if (await ask(t('ed.removeTeamQ', { name: label(team.code) }))) { set(removeTeam(l, team.code)); setSel(null) } }}>
              {t('ed.removeTeam')}
            </button>
          </div>
        )}
        {!team && <div className="layout-ed-box muted">{t('ed.pickTeam')}</div>}
      </div>
    )
    return show(
        <Arena3D sport={sportOf(l)} seats={seatCodes('teams', l)} taken={taken} mine={null} value={sel ? `${sel}-` : null} names={names}
          onChange={(code) => { setSel(teamOfSeat(code)); setRename(null) }} onTeam={(code) => { setSel(code); setRename(null) }} overlay={overlay} tall />,
      overlay,
    )
  }

  if (template === 'seats') {
    const { rows, cols } = gridSize(l)
    const lastRow = removeRow(l), lastCol = removeCol(l)
    const seatFree = sel && seatCodes('seats', l).includes(sel) && !taken.includes(sel) ? sel : null
    const overlay = (
      <div className="layout-ed">
        {step(t('layout.rows'), rows, () => set(lastRow.layout), () => set(addRow(l)), rows <= 1 || removedBooked(lastRow.removed, taken).length > 0, rows >= MAX_GRID, sp20)}
        {step(t('layout.cols'), cols, () => set(lastCol.layout), () => set(addCol(l)), cols <= 1 || removedBooked(lastCol.removed, taken).length > 0, cols >= MAX_GRID, sp20)}
        {seatFree ? (
          <div className="layout-ed-box on">
            <span className="layout-ed-title">{t('ed.seat', { code: seatFree })}</span>
            <button type="button" className="layout-ed-btn danger" onClick={async () => { if (await ask(t('ed.removeSeatQ', { code: seatFree }))) { set(removeSeat(l, seatFree)); setSel(null) } }}>{t('ed.remove')}</button>
          </div>
        ) : <div className="layout-ed-box muted">{t('ed.pickSeat')}</div>}
      </div>
    )
    return show(<Seats3D seats={seatCodes('seats', l)} cols={l.cols} taken={taken} mine={null} value={seatFree} onChange={setSel} overlay={overlay} tall />, overlay)
  }

  const machines = gymMachines(l, seatCodes('gym', l), (k) => t(`common:machineKinds.${k}`))
  const picked = machines.find((m) => m.code === sel && !taken.includes(m.code)) ?? null
  const overlay = (
    <div className="layout-ed">
      <div className="layout-ed-box">
        <select className="select" aria-label={t('layout.kind')} value={kind} onChange={(e) => setKind(e.target.value as MachineKind)}>
          {MACHINE_KINDS.map((k) => <option key={k} value={k}>{t(`common:machineKinds.${k}`)}</option>)}
        </select>
        <button type="button" className="layout-ed-btn" onClick={() => set(addMachine(l, kind))}>+ {t('ed.addMachine')}</button>
      </div>
      {picked ? (
        <div className="layout-ed-box on">
          <span className="layout-ed-title">{picked.name}</span>
          <button type="button" className="layout-ed-btn danger" disabled={machines.length <= 1} onClick={async () => { if (await ask(t('ed.removeMachineQ', { name: picked.name }))) { set(removeMachine(l, picked.code)); setSel(null) } }}>{t('ed.remove')}</button>
        </div>
      ) : <div className="layout-ed-box muted">{t('ed.pickMachine')}</div>}
    </div>
  )
  return show(<Gym3D machines={machines} taken={taken} mine={null} value={picked?.code ?? null} onChange={setSel} overlay={overlay} tall />, overlay)
}
