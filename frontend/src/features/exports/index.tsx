import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, ErrorBox, Field, Loading, PageHeader } from '@/brand/components'
import { useBuildings, useCamps } from '@/features/structure/api'
import { useDeleteTemplate, useReports, useRunExport, useSaveTemplate, useTemplates, type ExportFormat, type ExportTemplate } from './api'
import { cleanFilters, validFields } from './helpers'

const DATE_KEYS = ['date', 'from', 'to', 'date_from', 'date_to']

export default function ExportsPage() {
  const { t } = useTranslation('exports')
  const reports = useReports()
  const templates = useTemplates()
  const camps = useCamps()
  const buildings = useBuildings()
  const run = useRunExport()
  const saveTpl = useSaveTemplate()
  const delTpl = useDeleteTemplate()
  const [reportSel, setReport] = useState('')
  const [fieldsSel, setFields] = useState<Record<string, string[]>>({})
  const [format, setFormat] = useState<ExportFormat>('xlsx')
  const [filters, setFilters] = useState<Record<string, unknown>>({})
  const [name, setName] = useState('')

  const report = reports.data?.find((r) => r.code === reportSel) ?? reports.data?.[0]
  const selected = report ? (fieldsSel[report.code] ?? report.fields.map((f) => f.key)) : []

  const toggle = (key: string) => {
    if (!report) return
    setFields({ ...fieldsSel, [report.code]: selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key] })
  }
  const load = (tpl: ExportTemplate) => {
    const rep = reports.data?.find((r) => r.code === tpl.report)
    setReport(tpl.report)
    setFields({ ...fieldsSel, [tpl.report]: rep ? validFields(tpl.fields, rep.fields) : tpl.fields })
    setFormat(tpl.format)
    setFilters(tpl.filters ?? {})
    setName(tpl.name)
  }
  const ordered = report ? report.fields.map((f) => f.key).filter((k) => selected.includes(k)) : []
  const request = report ? { report: report.code, fields: ordered, format, filters: cleanFilters(filters) } : null
  const setF = (k: string, v: unknown) => setFilters({ ...filters, [k]: v })

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <ErrorBox error={reports.error ?? templates.error} />
      {reports.isLoading && <Loading />}
      {report && (
        <div className="grid-cards" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)', alignItems: 'start' }}>
          <Card title={t('builder')}>
            <div className="col" style={{ gap: 16 }}>
              <Field label={t('report')}>
                <select className="select" value={report.code} onChange={(e) => { setReport(e.target.value); setFilters({}) }}>
                  {reports.data?.map((r) => <option key={r.code} value={r.code}>{r.title}</option>)}
                </select>
              </Field>
              <div>
                <div className="row" style={{ marginBottom: 4 }}>
                  <span className="caps grow">{t('fields')}</span>
                  <Button size="sm" variant="ghost" onClick={() => setFields({ ...fieldsSel, [report.code]: report.fields.map((f) => f.key) })}>{t('selectAll')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setFields({ ...fieldsSel, [report.code]: [] })}>{t('clear')}</Button>
                </div>
                <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 6 }}>
                  {report.fields.map((f) => (
                    <label key={f.key} className="row"><input type="checkbox" checked={selected.includes(f.key)} onChange={() => toggle(f.key)} /> {f.label}</label>
                  ))}
                </div>
              </div>
              {report.filters.length > 0 && (
                <div>
                  <div className="caps" style={{ marginBottom: 4 }}>{t('filtersTitle')}</div>
                  <div className="row wrap" style={{ alignItems: 'flex-end' }}>
                    {report.filters.map((k) => {
                      const label = t(`filters.${k}`, { defaultValue: k })
                      if (DATE_KEYS.includes(k)) return <Field key={k} label={label}><input className="input" type="date" value={(filters[k] as string) ?? ''} onChange={(e) => setF(k, e.target.value)} /></Field>
                      if (k === 'camp')
                        return (
                          <Field key={k} label={label}>
                            <select className="select" value={(filters[k] as string) ?? ''} onChange={(e) => setF(k, e.target.value)}>
                              <option value="">{t('common:all')}</option>
                              {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                          </Field>
                        )
                      if (k === 'building')
                        return (
                          <Field key={k} label={label}>
                            <select className="select" value={(filters[k] as string) ?? ''} onChange={(e) => setF(k, e.target.value)}>
                              <option value="">{t('common:all')}</option>
                              {buildings.data?.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
                            </select>
                          </Field>
                        )
                      if (k === 'female_only') return <label key={k} className="row"><input type="checkbox" checked={!!filters[k]} onChange={(e) => setF(k, e.target.checked)} /> {label}</label>
                      return <Field key={k} label={label}><input className="input" value={(filters[k] as string) ?? ''} onChange={(e) => setF(k, e.target.value)} /></Field>
                    })}
                  </div>
                </div>
              )}
              <Field label={t('format')}>
                <div className="row">
                  {(['xlsx', 'csv', 'pdf'] as ExportFormat[]).map((fm) => (
                    <label key={fm} className="row"><input type="radio" name="format" checked={format === fm} onChange={() => setFormat(fm)} /> {fm.toUpperCase()}</label>
                  ))}
                </div>
              </Field>
              <ErrorBox error={run.error} />
              <div>
                <Button size="lg" loading={run.isPending} disabled={ordered.length === 0} onClick={() => request && run.mutate(request)}>{t('download')}</Button>
              </div>
            </div>
          </Card>

          <Card title={t('templates')}>
            <div className="col">
              <div className="row">
                <input className="input" placeholder={t('templateName')} value={name} onChange={(e) => setName(e.target.value)} />
                <Button
                  variant="secondary"
                  disabled={!name.trim() || ordered.length === 0}
                  loading={saveTpl.isPending}
                  onClick={() => request && saveTpl.mutate({ ...request, format, name: name.trim(), id: templates.data?.find((x) => x.name === name.trim())?.id })}
                >
                  {t('common:save')}
                </Button>
              </div>
              <ErrorBox error={saveTpl.error ?? delTpl.error} />
              {templates.data?.length === 0 && <div className="muted">{t('noTemplates')}</div>}
              {templates.data?.map((tpl) => (
                <div key={tpl.id} className="row" style={{ borderBottom: '1px solid var(--c-bed-free)', paddingBottom: 6 }}>
                  <div className="grow">
                    <b>{tpl.name}</b>
                    <div className="muted" style={{ fontSize: 12 }}>{reports.data?.find((r) => r.code === tpl.report)?.title ?? tpl.report} · {tpl.format.toUpperCase()}</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => load(tpl)}>{t('load')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => delTpl.mutate(tpl.id)}>{t('common:delete')}</Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </>
  )
}
