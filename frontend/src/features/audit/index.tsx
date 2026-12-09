import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, EmptyState, ErrorBox, Field, Loading, PageHeader } from '@/brand/components'
import { PAGE_SIZE, useAudit } from './api'
import { AUDIT_ACTIONS, AUDIT_OBJECTS, actionLabel, objectLabel } from './codes'
import { diffSnapshots, formatDiffValue } from './diff'

export default function AuditPage() {
  const { t, i18n } = useTranslation('audit')
  const [f, setF] = useState({ object_type: '', object_id: '', action: '', from: '', to: '', q: '' })
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<number | null>(null)
  const q = useAudit({ ...f, page })
  const set = (k: keyof typeof f, v: string) => {
    setF({ ...f, [k]: v })
    setPage(1)
  }
  const pages = Math.max(1, Math.ceil((q.data?.count ?? 0) / PAGE_SIZE))

  return (
    <>
      <PageHeader title={t('title')} subtitle={<>{t('subtitle')}{q.data ? <> · {t('total', { n: q.data.count })}</> : null}</>} />
      <Card>
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <Field label={t('objectType')}><select className="select" value={f.object_type} onChange={(e) => set('object_type', e.target.value)}>
            <option value="">{t('objectTypeAll')}</option>
            {AUDIT_OBJECTS.map((o) => <option key={o} value={o}>{objectLabel(o, null)}</option>)}
          </select></Field>
          <Field label={t('objectId')}><input className="input" value={f.object_id} placeholder={t('objectIdHint')} style={{ maxWidth: 140 }} onChange={(e) => set('object_id', e.target.value)} /></Field>
          <Field label={t('action')}><select className="select" value={f.action} onChange={(e) => set('action', e.target.value)}>
            <option value="">{t('actionAll')}</option>
            {[...AUDIT_ACTIONS].sort((a, b) => actionLabel(a).localeCompare(actionLabel(b), i18n.language)).map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
          </select></Field>
          <Field label={t('common:from')}><input className="input" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></Field>
          <Field label={t('common:to')}><input className="input" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></Field>
          <Field label={t('reasonSearch')}><input className="input" value={f.q} onChange={(e) => set('q', e.target.value)} /></Field>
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
              <tr><th>{t('when')}</th><th>{t('who')}</th><th>{t('action')}</th><th>{t('object')}</th><th>{t('common:reason')}</th><th /></tr>
            </thead>
            <tbody>
              {q.data.results.map((e) => (
                <Fragment key={e.id}>
                  <tr>
                    <td style={{ whiteSpace: 'nowrap' }}>{new Date(e.at).toLocaleString(i18n.language, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
                    <td>{e.actor_name ?? t('system')}</td>
                    <td><span title={e.action}>{actionLabel(e.action)}</span></td>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{objectLabel(e.object_type, e.object_id)}</td>
                    <td>{e.reason}</td>
                    <td><Button size="sm" variant="secondary" onClick={() => setOpen(open === e.id ? null : e.id)}>{t('diff')}</Button></td>
                  </tr>
                  {open === e.id && (
                    <tr>
                      <td colSpan={6}>
                        <DiffView before={e.before} after={e.after} />
                      </td>
                    </tr>
                  )}
                </Fragment>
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
    </>
  )
}

function DiffView({ before, after }: { before: unknown; after: unknown }) {
  const { t } = useTranslation('audit')
  const lines = diffSnapshots(before, after)
  if (lines.length === 0) return <div className="muted">{t('noDiff')}</div>
  return (
    <table className="table" style={{ background: 'var(--c-surface)' }}>
      <thead><tr><th>{t('field')}</th><th>{t('was')}</th><th>{t('became')}</th></tr></thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.key}>
            <td>{l.key}</td>
            <td className={l.kind !== 'added' ? 'text-alarm' : 'muted'}>{formatDiffValue(l.before)}</td>
            <td className={l.kind !== 'removed' ? 'text-norm' : 'muted'}>{formatDiffValue(l.after)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
