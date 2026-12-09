import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, EmptyState, ErrorBox, Field, Loading, Select } from '@/brand/components'
import { useBuildingDepartments, useBuildings, useDepartments, useStructureMutations, type BuildingDepartment } from './api'

type Draft = { building: number | ''; department: number | ''; category: string; shift: string; sex: string; is_guest: boolean }
const EMPTY: Draft = { building: '', department: '', category: '', shift: '', sex: '', is_guest: false }

/** S1: which people belong to which building (editable mapping). */
export default function Mapping() {
  const { t } = useTranslation('structure')
  const rows = useBuildingDepartments()
  const buildings = useBuildings()
  const departments = useDepartments()
  const { create, remove } = useStructureMutations('building-departments')
  const [d, setD] = useState<Draft>(EMPTY)

  const bName = (id: number) => buildings.data?.find((b) => b.id === id)?.code ?? id
  const dName = (r: BuildingDepartment) => (r.department ? (departments.data?.find((x) => x.id === r.department)?.name ?? r.department) : t('anyValue'))

  return (
    <Card title={t('mappingTitle')}>
      <div className="muted" style={{ marginBottom: 8 }}>{t('mappingHint')}</div>
      <ErrorBox error={rows.error ?? create.error ?? remove.error} />
      {rows.isLoading && <Loading />}
      {rows.data?.length === 0 && <EmptyState>{t('common:empty')}</EmptyState>}
      <table className="table">
        <thead>
          <tr><th>{t('common:building')}</th><th>{t('department')}</th><th>{t('categoryL')}</th><th>{t('shiftL')}</th><th>{t('sexL')}</th><th>{t('guests')}</th><th /></tr>
        </thead>
        <tbody>
          {rows.data?.map((r) => (
            <tr key={r.id}>
              <td><b>{bName(r.building)}</b></td>
              <td>{dName(r)}</td>
              <td>{r.category ? t(`common:category.${r.category}`) : t('anyValue')}</td>
              <td>{r.shift ? t(`common:shift.${r.shift}`) : t('anyValue')}</td>
              <td>{r.sex ? t(`common:sex.${r.sex}`) : t('anyValue')}</td>
              <td>{r.is_guest ? t('common:yes') : ''}</td>
              <td><Button size="sm" variant="ghost" onClick={() => remove.mutate(r.id)}>{t('common:delete')}</Button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="row wrap"
        style={{ alignItems: 'flex-end', marginTop: 16 }}
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate({ ...d, building: Number(d.building), department: d.department === '' ? null : Number(d.department) }, { onSuccess: () => setD(EMPTY) })
        }}
      >
        <Field label={t('common:building')}>
          <Select className="select" required value={d.building} onChange={(e) => setD({ ...d, building: e.target.value ? Number(e.target.value) : '' })}>
            <option value="" />
            {buildings.data?.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
          </Select>
        </Field>
        <Field label={t('department')}>
          <Select className="select" value={d.department} onChange={(e) => setD({ ...d, department: e.target.value ? Number(e.target.value) : '' })}>
            <option value="">{t('anyValue')}</option>
            {departments.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </Field>
        <Field label={t('categoryL')}>
          <Select className="select" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })}>
            <option value="">{t('anyValue')}</option>
            <option value="ITR">{t('common:category.ITR')}</option>
            <option value="WORKER">{t('common:category.WORKER')}</option>
          </Select>
        </Field>
        <Field label={t('shiftL')}>
          <Select className="select" value={d.shift} onChange={(e) => setD({ ...d, shift: e.target.value })}>
            <option value="">{t('anyValue')}</option>
            <option value="DAY">{t('common:shift.DAY')}</option>
            <option value="NIGHT">{t('common:shift.NIGHT')}</option>
          </Select>
        </Field>
        <Field label={t('sexL')}>
          <Select className="select" value={d.sex} onChange={(e) => setD({ ...d, sex: e.target.value })}>
            <option value="">{t('anyValue')}</option>
            <option value="M">{t('common:sex.M')}</option>
            <option value="F">{t('common:sex.F')}</option>
          </Select>
        </Field>
        <label className="row"><input type="checkbox" checked={d.is_guest} onChange={(e) => setD({ ...d, is_guest: e.target.checked })} /> {t('guests')}</label>
        <Button type="submit" loading={create.isPending}>{t('common:create')}</Button>
      </form>
    </Card>
  )
}
