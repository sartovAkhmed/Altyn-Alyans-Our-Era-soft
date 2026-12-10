import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { gymMachines, teamCounts, teamLabel, teamOfSeat } from './helpers'
import type { Layout, LayoutTemplate } from './types'

type Props = { template: LayoutTemplate; layout?: Layout | null; seats?: string[]; taken?: string[]; names?: Record<string, string>; value: string | null; onChange: (code: string) => void }

const cell = (selected: boolean, taken: boolean): CSSProperties => ({
  minWidth: 56,
  minHeight: 56,
  borderRadius: 'var(--r-md)',
  border: `2px solid ${selected ? 'var(--c-orange)' : 'var(--c-light)'}`,
  background: taken ? 'var(--c-bed-free)' : selected ? 'var(--c-orange)' : 'var(--c-white)',
  color: taken ? 'var(--c-light)' : selected ? 'var(--c-white)' : 'var(--c-black)',
  fontSize: 18,
  fontWeight: 500,
  cursor: taken ? 'not-allowed' : 'pointer',
})

/** Simple big grids built from the server-provided seat codes: seat grid, team columns, or machine list. */
export function SeatPicker({ template, layout, seats = [], taken = [], names, value, onChange }: Props) {
  const { t } = useTranslation('worker')
  if (seats.length === 0) return <div className="muted">{t('picker.noLayout')}</div>
  const btn = (code: string, label: string, extra?: CSSProperties) => (
    <button key={code} type="button" disabled={taken.includes(code)} aria-pressed={value === code} style={{ ...cell(value === code, taken.includes(code)), ...extra }} onClick={() => onChange(code)}>
      {label}
    </button>
  )

  if (template === 'teams') {
    const groups = new Map<string, string[]>()
    for (const code of seats) {
      const team = teamOfSeat(code) ?? code
      groups.set(team, [...(groups.get(team) ?? []), code])
    }
    const counts = teamCounts(taken)
    return (
      <div className="col" style={{ gap: 16 }}>
        {[...groups.entries()].map(([team, codes]) => (
          <div key={team}>
            <div className="caps" style={{ fontSize: 14, marginBottom: 6 }}>
              {teamLabel(team, names, (c) => t('picker.unnamedTeam', { code: c }))} · {t('picker.players', { count: counts[team] ?? 0, size: codes.length })}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(56px, 1fr))', gap: 8 }}>
              {codes.map((c) => btn(c, c.slice(team.length + 1)))}
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (template === 'gym') {
    const names = new Map(gymMachines(layout, seats, (k) => t(`common:machineKinds.${k}`)).map((m) => [m.code, m.name]))
    return <div className="col">{seats.map((c) => btn(c, names.get(c) || c, { textAlign: 'left', padding: '0 16px' }))}</div>
  }

  return (
    <div role="group" aria-label={t('picker.seat')} style={{ display: 'grid', gridTemplateColumns: layout?.cols ? `repeat(${layout.cols}, minmax(56px, 1fr))` : 'repeat(auto-fill, minmax(56px, 1fr))', gap: 8 }}>
      {seats.map((c) => btn(c, c.replace(/^r(\d+)c(\d+)$/, '$1-$2')))}
    </div>
  )
}
