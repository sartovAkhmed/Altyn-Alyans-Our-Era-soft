import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Loading, PageHeader } from '@/brand/components'
import { useCamps, useDepartments } from '@/features/structure/api'
import { PAGE_SIZE, useEmployees, type Employee } from './api'
import { EmployeeModal } from './EmployeeModal'
import { overriddenFields, pageCount } from './helpers'

export default function StaffPage() {
  const { t } = useTranslation('staff')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<Record<string, string>>({ is_active: 'true' })
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Employee | 'new' | null>(null)
  const camps = useCamps()
  const departments = useDepartments()
  const q = useEmployees({ search, ...filters, page })
  const setF = (k: string, v: string) => {
    setFilters((f) => ({ ...f, [k]: v }))
    setPage(1)
  }
  const pages = pageCount(q.data?.count ?? 0, PAGE_SIZE)

  return (
    <>
      <PageHeader title={t('title')} subtitle={<>{t('hint')}{q.data ? <> · {t('total', { n: q.data.count })}</> : null}</>} actions={<Button onClick={() => setOpen('new')}>{t('newEmployee')}</Button>} />
      <Card>
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <Field label={t('common:search')}><input className="input" value={search} placeholder={t('searchHint')} onChange={(e) => { setSearch(e.target.value); setPage(1) }} /></Field>
          <Field label={t('common:camp')}>
            <select className="select" value={filters.camp ?? ''} onChange={(e) => setF('camp', e.target.value)}>
              <option value="">{t('common:all')}</option>
              {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label={t('department')}>
            <select className="select" value={filters.department ?? ''} onChange={(e) => setF('department', e.target.value)}>
              <option value="">{t('common:all')}</option>
              {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label={t('shift')}>
            <select className="select" value={filters.shift ?? ''} onChange={(e) => setF('shift', e.target.value)}>
              <option value="">{t('common:all')}</option>
              <option value="DAY">{t('common:shift.DAY')}</option>
              <option value="NIGHT">{t('common:shift.NIGHT')}</option>
            </select>
          </Field>
          <Field label={t('sex')}>
            <select className="select" value={filters.sex ?? ''} onChange={(e) => setF('sex', e.target.value)}>
              <option value="">{t('common:all')}</option>
              <option value="M">{t('common:sex.M')}</option>
              <option value="F">{t('common:sex.F')}</option>
            </select>
          </Field>
          <Field label={t('category')}>
            <select className="select" value={filters.category ?? ''} onChange={(e) => setF('category', e.target.value)}>
              <option value="">{t('common:all')}</option>
              <option value="ITR">{t('common:category.ITR')}</option>
              <option value="WORKER">{t('common:category.WORKER')}</option>
            </select>
          </Field>
          <Field label={t('active')}>
            <select className="select" value={filters.is_active ?? ''} onChange={(e) => setF('is_active', e.target.value)}>
              <option value="">{t('common:all')}</option>
              <option value="true">{t('common:yes')}</option>
              <option value="false">{t('common:no')}</option>
            </select>
          </Field>
        </div>
      </Card>
      <div style={{ height: 16 }} />
      <ErrorBox error={q.error} />
      {q.isLoading && <Loading />}
      {q.data?.results.length === 0 && <EmptyState>{t('common:empty')}</EmptyState>}
      {q.data && q.data.results.length > 0 && (
        <Card>
          <table className="table">
            <thead>
              <tr><th>{t('tabNumber')}</th><th>{t('fullName')}</th><th>{t('department')}</th><th>{t('shift')}</th><th>{t('rotationGroup')}</th><th>{t('bed')}</th><th /></tr>
            </thead>
            <tbody>
              {q.data.results.map((e) => (
                <tr key={e.id} style={{ cursor: 'pointer', opacity: e.is_active ? 1 : 0.55 }} onClick={() => setOpen(e)}>
                  <td>{e.tab_number}</td>
                  <td>
                    {e.full_name} <span className="muted">{e.sex}</span>
                    {overriddenFields(e).length > 0 && <> <Badge tone="yellow">{t('manualOverrides')}</Badge></>}
                    {!e.is_active && <> <Badge tone="alarm">{t('inactiveShort')}</Badge></>}
                  </td>
                  <td>{e.department}</td>
                  <td>{t(`common:shift.${e.shift}`)}</td>
                  <td>{e.rotation_group}</td>
                  <td>{e.bed_code ?? '—'}</td>
                  <td><Button size="sm" variant="secondary">{t('common:edit')}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>←</Button>
            <span>{page} / {pages}</span>
            <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>→</Button>
          </div>
        </Card>
      )}
      {open && <EmployeeModal key={open === 'new' ? 'new' : open.id} employee={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </>
  )
}
