import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, ErrorBox, Field, Loading, PageHeader } from '@/brand/components'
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

  const fileName = report ? `${report.title}.${format}` : ''
  const labelOf = (k: string) => report?.fields.find((f) => f.key === k)?.label ?? k
  const filterInput = (k: string) => {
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
    if (k === 'female_only') return <label key={k} className="row" style={{ minHeight: 44 }}><input type="checkbox" checked={!!filters[k]} onChange={(e) => setF(k, e.target.checked)} /> {label}</label>
    return <Field key={k} label={label}><input className="input" value={(filters[k] as string) ?? ''} onChange={(e) => setF(k, e.target.value)} /></Field>
  }

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <ErrorBox error={reports.error ?? templates.error} />
      {reports.isLoading && <Loading />}
      {report && (
        <div className="ex-layout">
          {/* The builder is a real sequence: report, columns, filters, file format. */}
          <ol className="ex-steps">
            <li className="ex-step">
              <div className="ex-step-head"><span className="ex-n">1</span><h2>{t('report')}</h2></div>
              <select className="select" value={report.code} onChange={(e) => { setReport(e.target.value); setFilters({}) }} aria-label={t('report')}>
                {reports.data?.map((r) => <option key={r.code} value={r.code}>{r.title}</option>)}
              </select>
            </li>
            <li className="ex-step">
              <div className="ex-step-head">
                <span className="ex-n">2</span><h2>{t('fields')}</h2>
                <span className="grow" />
                <Button size="sm" variant="ghost" onClick={() => setFields({ ...fieldsSel, [report.code]: report.fields.map((f) => f.key) })}>{t('selectAll')}</Button>
                <Button size="sm" variant="ghost" onClick={() => setFields({ ...fieldsSel, [report.code]: [] })}>{t('clear')}</Button>
              </div>
              <div className="chips">
                {report.fields.map((f) => (
                  <button key={f.key} type="button" className="chip" aria-pressed={selected.includes(f.key)} onClick={() => toggle(f.key)}>{f.label}</button>
                ))}
              </div>
            </li>
            {report.filters.length > 0 && (
              <li className="ex-step">
                <div className="ex-step-head"><span className="ex-n">3</span><h2>{t('filtersTitle')}</h2></div>
                <div className="toolbar" style={{ marginBottom: 0 }}>{report.filters.map(filterInput)}</div>
              </li>
            )}
            <li className="ex-step">
              <div className="ex-step-head"><span className="ex-n">{report.filters.length > 0 ? 4 : 3}</span><h2>{t('format')}</h2></div>
              <div className="seg" role="radiogroup" aria-label={t('format')}>
                {(['xlsx', 'csv', 'pdf'] as ExportFormat[]).map((fm) => (
                  <button key={fm} type="button" role="radio" aria-checked={format === fm} onClick={() => setFormat(fm)}>
                    <b>{fm.toUpperCase()}</b>
                    <span>{t(`formatHint.${fm}`)}</span>
                  </button>
                ))}
              </div>
            </li>
          </ol>

          <aside className="ex-side">
            <div className="ex-preview">
              <div className="caps">{t('preview')}</div>
              <div className="ex-file">
                <span className="ex-file-ext">{format.toUpperCase()}</span>
                <span className="ex-file-name">{fileName}</span>
              </div>
              {ordered.length > 0 ? (
                <div className="ex-sheet" aria-label={t('columnsN', { n: ordered.length })}>
                  <div className="ex-sheet-row head">{ordered.map((k) => <span key={k}>{labelOf(k)}</span>)}</div>
                  {[0, 1, 2].map((r) => <div key={r} className="ex-sheet-row">{ordered.map((k) => <span key={k}><i /></span>)}</div>)}
                </div>
              ) : (
                <div className="ex-sheet-empty">{t('pickFields')}</div>
              )}
              <div className="muted" style={{ fontSize: 13 }}>{t('columnsN', { n: ordered.length })}</div>
              <ErrorBox error={run.error} />
              <Button size="lg" loading={run.isPending} disabled={ordered.length === 0} onClick={() => request && run.mutate(request)}>{t('download')}</Button>
            </div>

            <div className="ex-templates">
              <div className="caps">{t('templates')}</div>
              <div className="row">
                <input className="input" placeholder={t('templateName')} value={name} onChange={(e) => setName(e.target.value)} />
                <Button
                  variant="secondary"
                  style={{ minHeight: 'var(--h-control)' }}
                  disabled={!name.trim() || ordered.length === 0}
                  loading={saveTpl.isPending}
                  onClick={() => request && saveTpl.mutate({ ...request, format, name: name.trim(), id: templates.data?.find((x) => x.name === name.trim())?.id })}
                >
                  {t('common:save')}
                </Button>
              </div>
              <ErrorBox error={saveTpl.error ?? delTpl.error} />
              {templates.data?.length === 0 && <div className="muted" style={{ fontSize: 14 }}>{t('noTemplatesHint')}</div>}
              <div className="kv">
                {templates.data?.map((tpl) => (
                  <div key={tpl.id} className="kv-row" style={{ alignItems: 'center' }}>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 500 }}>{tpl.name}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{reports.data?.find((r) => r.code === tpl.report)?.title ?? tpl.report} · {tpl.format.toUpperCase()}</div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => load(tpl)}>{t('load')}</Button>
                    <Button size="sm" variant="ghost" onClick={() => delTpl.mutate(tpl.id)}>{t('common:delete')}</Button>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
