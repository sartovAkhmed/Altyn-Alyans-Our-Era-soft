import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Field } from '@/brand/components'
import { useAuth } from '@/app/auth'
import { useBuildings, useCamps, useFloors } from './api'
import './housing.css'

export type StructureValue = { camp: number | null; building: number | null; floor: number | null }

const STORAGE_KEY = 'altyn.housing.selection'

export function loadSavedSelection(): StructureValue {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { camp: null, building: null, floor: null, ...(JSON.parse(raw) as Partial<StructureValue>) }
  } catch {
    /* ignore */
  }
  return { camp: null, building: null, floor: null }
}

export function saveSelection(v: StructureValue) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(v))
  } catch {
    /* ignore */
  }
}

const num = (s: string) => (s ? Number(s) : null)

/**
 * Camp → building → floor selects. Auto-selects the user's camp / first option so a page is never empty.
 * `levels` limits the depth (e.g. timeline needs only camp + building with "all buildings").
 */
export function StructureSelect({
  value,
  onChange,
  levels = 'floor',
  allowAllBuildings = false,
  autoSelect = true,
  variant = 'fields',
}: {
  value: StructureValue
  onChange: (v: StructureValue) => void
  levels?: 'camp' | 'building' | 'floor'
  allowAllBuildings?: boolean
  /** Off while the page resolves the selection itself (e.g. locating a person from a link). */
  autoSelect?: boolean
  /** "address": one line «Лагерь / Корпус / Этаж» without field labels, used as the page title. */
  variant?: 'fields' | 'address'
}) {
  const { t } = useTranslation('housing')
  const { me } = useAuth()
  const camps = useCamps()
  const buildings = useBuildings(levels === 'camp' ? null : value.camp)
  const floors = useFloors(levels === 'floor' ? value.building : null)

  // Auto-select sensible defaults.
  useEffect(() => {
    // A floor given directly (e.g. from a link) wins: the page fills camp/building from the floor map.
    if (!autoSelect || value.camp != null || value.floor != null || !camps.data?.length) return
    const own = camps.data.find((c) => c.id === me?.camp)
    onChange({ camp: (own ?? camps.data[0]).id, building: null, floor: null })
  }, [autoSelect, camps.data, value.camp, value.floor, me?.camp, onChange])
  useEffect(() => {
    if (!autoSelect || levels === 'camp' || allowAllBuildings || value.building != null || value.floor != null || !buildings.data?.length) return
    onChange({ ...value, building: buildings.data[0].id, floor: null })
  }, [autoSelect, buildings.data, value, levels, allowAllBuildings, onChange])
  useEffect(() => {
    if (!autoSelect || levels !== 'floor' || value.floor != null || !floors.data?.length) return
    onChange({ ...value, floor: floors.data[0].id })
  }, [autoSelect, floors.data, value, levels, onChange])

  if (variant === 'address') {
    return (
      <div className="addr" role="group" aria-label={t('select.where')}>
        <select className="addr-select" aria-label={t('select.camp')} value={value.camp ?? ''} onChange={(e) => onChange({ camp: num(e.target.value), building: null, floor: null })}>
          {value.camp == null && <option value="">{t('select.camp')}</option>}
          {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {levels !== 'camp' && (
          <>
            <span className="addr-sep" aria-hidden>/</span>
            <select className="addr-select" aria-label={t('select.building')} value={value.building ?? ''} onChange={(e) => onChange({ ...value, building: num(e.target.value), floor: null })}>
              <option value="">{allowAllBuildings ? t('common:all') : t('select.building')}</option>
              {buildings.data?.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
            </select>
          </>
        )}
        {levels === 'floor' && (
          <>
            <span className="addr-sep" aria-hidden>/</span>
            <select className="addr-select" aria-label={t('select.floor')} value={value.floor ?? ''} onChange={(e) => onChange({ ...value, floor: num(e.target.value) })}>
              {value.floor == null && <option value="">{t('select.floor')}</option>}
              {floors.data?.map((f) => (
                <option key={f.id} value={f.id}>
                  {t('select.floorN', { n: f.number })}
                  {f.is_female ? ` ${t('select.female')}` : ''}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="hs-select-row">
      <Field label={t('select.camp')}>
        <select
          className="select"
          value={value.camp ?? ''}
          onChange={(e) => onChange({ camp: num(e.target.value), building: null, floor: null })}
        >
          {value.camp == null && <option value="">{t('select.choose')}</option>}
          {camps.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      {levels !== 'camp' && (
        <Field label={t('select.building')}>
          <select
            className="select"
            value={value.building ?? ''}
            onChange={(e) => onChange({ ...value, building: num(e.target.value), floor: null })}
          >
            <option value="">{allowAllBuildings ? t('common:all') : t('select.choose')}</option>
            {buildings.data?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
                {b.name ? ` — ${b.name}` : ''}
              </option>
            ))}
          </select>
        </Field>
      )}
      {levels === 'floor' && (
        <Field label={t('select.floor')}>
          <select className="select" value={value.floor ?? ''} onChange={(e) => onChange({ ...value, floor: num(e.target.value) })}>
            {value.floor == null && <option value="">{t('select.choose')}</option>}
            {floors.data?.map((f) => (
              <option key={f.id} value={f.id}>
                {t('select.floorN', { n: f.number })}
                {f.is_female ? ` ${t('select.female')}` : ''}
              </option>
            ))}
          </select>
        </Field>
      )}
    </div>
  )
}
