// «Корпуса и подразделения» (rule S1): per camp, every building as a card with the groups that should live there.
// A rule reads as a phrase («Рудник · дневная смена · мужчины»); click it to edit, × to delete, «+ кто живёт» to add.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, EmptyState, ErrorBox, Field, Loading, Modal, Select, Toggle } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { SettingsBar, usePlace } from './SettingsBar'
import { useBuildingDepartments, useBuildings, useCamps, useDepartments, useStructureMutations, type Building, type BuildingDepartment } from './api'

type Draft = { id?: number; building: number; department: number | ''; category: string; shift: string; sex: string; is_guest: boolean }

export default function Mapping() {
  const { t } = useTranslation('structure')
  const camps = useCamps()
  const place = usePlace(camps.data)
  const camp = place.camp
  const rows = useBuildingDepartments()
  const buildings = useBuildings(camp?.id, !!camp)
  const departments = useDepartments()
  const { create, update, remove } = useStructureMutations('building-departments')
  const [draft, setDraft] = useState<Draft | null>(null)

  const dep = (id: number | null) => (id ? (departments.data?.find((x) => x.id === id)?.name ?? `#${id}`) : '')
  /** Rule as a phrase: only the parts that narrow it down. */
  const phrase = (r: Pick<BuildingDepartment, 'department' | 'category' | 'shift' | 'sex' | 'is_guest'>) => {
    const parts = [
      r.is_guest ? t('mapGuests') : '',
      dep(r.department),
      r.category ? t(`common:category.${r.category}`) : '',
      r.shift ? t(`mapShift.${r.shift}`) : '',
      r.sex ? t(`mapSex.${r.sex}`) : '',
    ].filter(Boolean)
    return parts.length ? parts.join(' · ') : t('mapEveryone')
  }
  const byBuilding = (b: Building) => (rows.data ?? []).filter((r) => r.building === b.id)
  const save = () => {
    if (!draft) return
    const body = { building: draft.building, department: draft.department === '' ? null : draft.department, category: draft.category, shift: draft.shift, sex: draft.sex, is_guest: draft.is_guest }
    if (draft.id) update.mutate({ id: draft.id, ...body }, { onSuccess: () => setDraft(null) })
    else create.mutate(body, { onSuccess: () => setDraft(null) })
  }
  const del = async (r: BuildingDepartment, b: Building) => {
    if (await confirmDialog({ title: t('mapDeleteQ', { what: phrase(r), code: b.code }), text: t('mapDeleteText'), ok: t('common:delete'), danger: true })) remove.mutate(r.id)
  }
  const draftBuilding = buildings.data?.find((b) => b.id === draft?.building)

  return (
    <div className="col st">
      <SettingsBar
        where={camp && (
          <span className="addr">
            <Select variant="address" aria-label={t('camp')} value={camp.id} onChange={(e) => place.set({ camp: Number(e.target.value) })}>
              {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </span>
        )}
        meta={<span className="set-stats"><b className="map-rule">S1</b> {t('mapIntro')}</span>}
      />
      <ErrorBox error={rows.error ?? buildings.error ?? remove.error} />
      {(rows.isLoading || buildings.isLoading) && <Loading />}
      {buildings.data?.length === 0 && <EmptyState>{t('noBuildings')}</EmptyState>}

      <div className="map-grid">
        {buildings.data?.map((b) => {
          const list = byBuilding(b)
          return (
            <section key={b.id} className="map-card">
              <header className="map-card-head">
                <span className="st-building-code">{b.code}</span>
                <div className="grow">
                  <div className="map-card-title">{t('whoLives')}</div>
                  <div className="map-card-sub">{list.length ? t('mapRulesN', { count: list.length }) : t('mapNoRules')}</div>
                </div>
                {b.is_guest_default && <span className="badge badge-orange">{t('guestDefault')}</span>}
              </header>
              <div className="map-rules">
                {list.map((r) => (
                  <span key={r.id} className={`map-chip ${r.is_guest ? 'guest' : ''}`}>
                    <button type="button" className="map-chip-text" title={t('edit')}
                      onClick={() => setDraft({ id: r.id, building: r.building, department: r.department ?? '', category: r.category, shift: r.shift, sex: r.sex, is_guest: r.is_guest })}>
                      {phrase(r)}
                    </button>
                    <button type="button" className="map-chip-x" aria-label={`${t('common:delete')}: ${phrase(r)}`} onClick={() => void del(r, b)}>×</button>
                  </span>
                ))}
                <button type="button" className="map-add" onClick={() => setDraft({ building: b.id, department: '', category: '', shift: '', sex: '', is_guest: false })}>+ {t('mapAdd')}</button>
              </div>
            </section>
          )
        })}
      </div>

      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? t('mapEditT', { code: draftBuilding?.code ?? '' }) : t('mapNewT', { code: draftBuilding?.code ?? '' })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDraft(null)}>{t('common:cancel')}</Button>
            <Button loading={create.isPending || update.isPending} onClick={save}>{draft?.id ? t('common:save') : t('mapAddBtn')}</Button>
          </>
        }
      >
        {draft && (
          <div className="col" style={{ gap: 16 }}>
            <div className="map-preview">
              <span className="caps">{t('mapPreview', { code: draftBuilding?.code ?? '' })}</span>
              <b>{phrase({ ...draft, department: draft.department === '' ? null : draft.department })}</b>
            </div>
            <Toggle checked={draft.is_guest} onChange={(v) => setDraft({ ...draft, is_guest: v })} label={t('mapGuestsToggle')} />
            <Field label={t('department')}>
              <Select className="select" value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value ? Number(e.target.value) : '' })}>
                <option value="">{t('anyValue')}</option>
                {departments.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </Field>
            <Seg label={t('categoryL')} value={draft.category} onChange={(v) => setDraft({ ...draft, category: v })}
              options={[['', t('anyValue')], ['ITR', t('common:category.ITR')], ['WORKER', t('common:category.WORKER')]]} />
            <Seg label={t('shiftL')} value={draft.shift} onChange={(v) => setDraft({ ...draft, shift: v })}
              options={[['', t('anyValue')], ['DAY', t('common:shift.DAY')], ['NIGHT', t('common:shift.NIGHT')]]} />
            <Seg label={t('sexL')} value={draft.sex} onChange={(v) => setDraft({ ...draft, sex: v })}
              options={[['', t('anyValue')], ['M', t('common:sex.M')], ['F', t('common:sex.F')]]} />
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('mappingHint')}</p>
            <ErrorBox error={create.error ?? update.error} />
          </div>
        )}
      </Modal>
    </div>
  )
}

function Seg({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="seg-sm" role="group" aria-label={label} style={{ alignSelf: 'flex-start' }}>
        {options.map(([v, l]) => <button key={v || 'any'} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
      </div>
    </div>
  )
}
