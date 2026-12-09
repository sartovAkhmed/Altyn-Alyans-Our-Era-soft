import { useTranslation } from 'react-i18next'
import { Button, Field } from '@/brand/components'
import { gridLayout, layoutCapacity, sportOf, teamsLayout } from '../sports-worker/helpers'
import type { Layout, LayoutTemplate } from '../sports-worker/types'

type Props = { template: LayoutTemplate; layout: Layout | null; capacity: number; objectName?: string; onChange: (layout: Layout | null, capacity: number) => void }

const num = (v: string) => Math.max(0, Math.min(200, Number(v) || 0))

/** Simple layout editor per template: seats grid (rows x cols), teams (count x size), gym machines list, cards (capacity). */
export function LayoutEditor({ template, layout, capacity, objectName = '', onChange }: Props) {
  const { t } = useTranslation('sportsAdmin')
  const l = layout ?? {}
  const set = (next: Layout) => onChange(next, layoutCapacity(template, next))

  if (template === 'cards') {
    return (
      <Field label={t('layout.capacity')}>
        <input className="input" type="number" min={1} value={capacity || ''} onChange={(e) => onChange(null, num(e.target.value))} />
      </Field>
    )
  }
  if (template === 'seats') {
    const rows = l.rows ?? 0
    const cols = l.cols ?? 0
    const setGrid = (r: number, c: number) => set(gridLayout(r, c))
    return (
      <div className="col">
        <div className="row">
          <Field label={t('layout.rows')}><input className="input" type="number" min={1} value={rows || ''} onChange={(e) => setGrid(num(e.target.value), cols)} /></Field>
          <Field label={t('layout.cols')}><input className="input" type="number" min={1} value={cols || ''} onChange={(e) => setGrid(rows, num(e.target.value))} /></Field>
        </div>
        <div className="muted">{t('layout.total', { count: capacity })}</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, cols)}, 20px)`, gap: 3 }}>
          {Array.from({ length: rows * cols }, (_, i) => <span key={i} style={{ width: 20, height: 20, borderRadius: 4, background: 'var(--c-bed-free)', border: '1px solid var(--c-light)' }} />)}
        </div>
      </div>
    )
  }
  if (template === 'teams') {
    const teams = l.teams?.length ?? 0
    const size = l.teams?.[0]?.size ?? 0
    const sport = sportOf(objectName, l)
    const setTeams = (n: number, s: number) => set({ ...teamsLayout(n, s), sport })
    return (
      <div className="col">
        <Field label={t('layout.sport')}>
          <div className="seg-sm" role="group" aria-label={t('layout.sport')}>
            {(['football', 'volleyball'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={sport === k} className={sport === k ? 'on' : ''} onClick={() => set({ ...l, sport: k })}>{t(`layout.sports.${k}`)}</button>
            ))}
          </div>
        </Field>
        <div className="row">
          <Field label={t('layout.teams')}><input className="input" type="number" min={1} value={teams || ''} onChange={(e) => setTeams(num(e.target.value), size)} /></Field>
          <Field label={t('layout.size')}><input className="input" type="number" min={1} value={size || ''} onChange={(e) => setTeams(teams, num(e.target.value))} /></Field>
        </div>
        <div className="muted">{t('layout.total', { count: capacity })}</div>
      </div>
    )
  }
  const machines = l.machines ?? []
  return (
    <div className="col">
      {machines.map((m, i) => (
        <div className="row" key={i}>
          <input className="input" style={{ width: 110 }} value={m.code} placeholder={t('layout.code')} onChange={(e) => set({ ...l, machines: machines.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)) })} />
          <input className="input grow" value={m.name} placeholder={t('layout.machine')} onChange={(e) => set({ ...l, machines: machines.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
          <Button variant="ghost" size="sm" onClick={() => set({ ...l, machines: machines.filter((_, j) => j !== i) })}>×</Button>
        </div>
      ))}
      <div><Button variant="secondary" size="sm" onClick={() => set({ ...l, machines: [...machines, { code: `M${machines.length + 1}`, name: '' }] })}>{t('layout.addMachine')}</Button></div>
      <div className="muted">{t('layout.total', { count: capacity })}</div>
    </div>
  )
}
