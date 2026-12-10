import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button, Card, DateInput, EmptyState, ErrorBox, FeedDay, Field, groupByDay, Loading, PageHeader, Select, useDayLabel } from '@/brand/components'
import { initials } from '@/features/housing-shared'
import { PAGE_SIZE, useAudit, type AuditEntry } from './api'
import { AUDIT_ACTIONS, AUDIT_OBJECTS, actionLabel, objectLabel, objectLink, objectName } from './codes'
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
  const dayLabel = useDayLabel()
  const pages = Math.max(1, Math.ceil((q.data?.count ?? 0) / PAGE_SIZE))

  return (
    <>
      <PageHeader title={t('title')} subtitle={<>{t('subtitle')}{q.data ? <> · {t('total', { n: q.data.count })}</> : null}</>} />
      <div className="toolbar">
          <Field label={t('objectType')}><Select className="select" value={f.object_type} onChange={(e) => set('object_type', e.target.value)}>
            <option value="">{t('objectTypeAll')}</option>
            {AUDIT_OBJECTS.map((o) => <option key={o} value={o}>{objectLabel(o, null)}</option>)}
          </Select></Field>
          <Field label={t('objectId')}><input className="input" value={f.object_id} placeholder={t('objectIdHint')} style={{ maxWidth: 140 }} onChange={(e) => set('object_id', e.target.value)} /></Field>
          <Field label={t('action')}><Select className="select" value={f.action} onChange={(e) => set('action', e.target.value)}>
            <option value="">{t('actionAll')}</option>
            {[...AUDIT_ACTIONS].sort((a, b) => actionLabel(a).localeCompare(actionLabel(b), i18n.language)).map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
          </Select></Field>
          <Field label={t('common:from')}><DateInput value={f.from} onChange={(e) => set('from', e.target.value)} /></Field>
          <Field label={t('common:to')}><DateInput value={f.to} onChange={(e) => set('to', e.target.value)} /></Field>
          <Field label={t('reasonSearch')}><input className="input" value={f.q} onChange={(e) => set('q', e.target.value)} /></Field>
        </div>
      <ErrorBox error={q.error} />
      {q.isLoading && <Loading />}
      {q.data?.results.length === 0 && <EmptyState>{t('common:empty')}</EmptyState>}
      {q.data && q.data.results.length > 0 && (
        <Card>
          {groupByDay(q.data.results, (e) => e.at).map((g) => (
            <FeedDay key={g.key} label={dayLabel(g.date)} count={g.items.length}>
              {g.items.map((e) => (
                <div key={e.id} className={`feed-row ${open === e.id ? 'open' : ''}`}>
                  <time className="feed-time">{new Date(e.at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}</time>
                  <span className="avatar" aria-hidden>{e.actor_name ? initials(e.actor_name) : '⚙'}</span>
                  <div className="feed-body">
                    <div className="feed-line">
                      <b>{actionLabel(e.action)}</b>
                      <ObjectChip entry={e} />
                    </div>
                    <div className="feed-sub">
                      {e.actor_name ?? t('system')}
                      {e.reason && <> · <q>{e.reason}</q></>}
                    </div>
                    {open === e.id && <div className="feed-diff"><DiffView before={e.before} after={e.after} /></div>}
                  </div>
                  <button type="button" className="feed-toggle" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>{t('diff')}</button>
                </div>
              ))}
            </FeedDay>
          ))}
          <div className="pager">
            <span>{t('common:shownOf', { from: (page - 1) * PAGE_SIZE + 1, to: Math.min(page * PAGE_SIZE, q.data.count), total: q.data.count })}</span>
            <div className="row">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="←">←</Button>
              <span>{page} / {pages}</span>
              <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="→">→</Button>
            </div>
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

/** The object by its human name; objects that have a place in the camp open on the floor map. */
function ObjectChip({ entry }: { entry: AuditEntry }) {
  const { t } = useTranslation('audit')
  const name = objectName(entry)
  const to = objectLink(entry.object_ref)
  if (!to) return <span className="feed-obj">{name}</span>
  return (
    <Link className="feed-obj feed-obj-link" to={to} title={t('openOnMap')}>
      {name} →
    </Link>
  )
}
