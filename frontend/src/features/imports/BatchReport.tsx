import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '@/app/auth'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, PageHeader } from '@/brand/components'
import { useApply, useConfirmBulk, useImport, usePatchRow, type ApplyResult, type ImportRow } from './api'
import { campApplyStatus, canApply, currentChoice, defaultTab, diffFields, filterRows, formatValue, hasDiff, issueText, statCards, tabCounts, type RowTab } from './helpers'

function RowEditor({ row, batchId, onClose }: { row: ImportRow; batchId: number; onClose: () => void }) {
  const { t } = useTranslation('imports')
  const patch = usePatchRow(batchId)
  const [raw, setRaw] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(row.raw).map(([k, v]) => [k, v == null ? '' : String(v)])))
  const [choices, setChoices] = useState<Record<string, 'system' | 'file'>>(() =>
    Object.fromEntries(Object.entries(diffFields(row)).map(([k, d]) => [k, currentChoice(d)])),
  )
  const diff = diffFields(row)
  const diffKeys = Object.keys(diff)

  return (
    <div className="col" style={{ padding: 12, background: 'var(--c-surface)', borderRadius: 'var(--r-md)' }}>
      {diffKeys.length > 0 && (
        <div>
          <div className="caps">{t('diffTitle')}</div>
          <table className="table">
            <thead>
              <tr>
                <th>{t('field')}</th>
                <th>{t('wasInSystem')}</th>
                <th>{t('cameInFile')}</th>
              </tr>
            </thead>
            <tbody>
              {diffKeys.map((k) => (
                <tr key={k}>
                  <td>{k}</td>
                  {(['system', 'file'] as const).map((side) => (
                    <td key={side} style={choices[k] === side ? { background: 'var(--c-primary-soft)' } : undefined}>
                      <label className="row">
                        <input type="radio" name={`${row.id}-${k}`} checked={choices[k] === side} onChange={() => setChoices({ ...choices, [k]: side })} />
                        {formatValue(diff[k][side])}
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <Button size="sm" loading={patch.isPending} onClick={() => patch.mutate({ rowId: row.id, diff_choices: choices }, { onSuccess: onClose })}>
            {t('saveChoice')}
          </Button>
        </div>
      )}
      <div className="caps">{t('fixTitle')}</div>
      <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
        {Object.keys(raw).map((k) => (
          <div className="field" key={k}>
            <label>{k}</label>
            <input className="input" value={raw[k]} onChange={(e) => setRaw({ ...raw, [k]: e.target.value })} />
          </div>
        ))}
      </div>
      <ErrorBox error={patch.error} />
      <div className="row">
        <Button size="sm" loading={patch.isPending} onClick={() => patch.mutate({ rowId: row.id, raw }, { onSuccess: onClose })}>
          {t('saveRevalidate')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t('common:cancel')}
        </Button>
      </div>
    </div>
  )
}

function ApplyResultView({ batchId, res }: { batchId: number; res: ApplyResult }) {
  const { t } = useTranslation('imports')
  const confirm = useConfirmBulk()
  const s = res.stats
  return (
    <Card title={t('applyResult')} className="alert-norm">
      <div className="grid-cards" style={{ marginBottom: 12 }}>
        {(['released', 'allocated', 'own_bed', 'pending', 'newcomers_created', 'already_housed', 'not_living', 'removed'] as const).filter((k) => k in s).map((k) => (
          <div key={k}>
            <div className="num" style={{ fontSize: 32 }}>{s[k]}</div>
            <div className="caps">{t(`applyStats.${k}`)}</div>
          </div>
        ))}
      </div>
      <div className="row wrap">
        <Button loading={confirm.isPending} disabled={confirm.isSuccess} onClick={() => confirm.mutate(batchId)}>
          {confirm.isSuccess ? t('confirmedN', { n: confirm.data?.confirmed }) : t('confirmAll')}
        </Button>
        <Link className="btn btn-secondary" to="/decisions">
          {t('toDecisions', { n: s.pending })}
        </Link>
      </div>
      <ErrorBox error={confirm.error} />
    </Card>
  )
}

export default function BatchReport() {
  const { t } = useTranslation('imports')
  const id = Number(useParams().id)
  const q = useImport(id)
  const { me } = useAuth()
  const apply = useApply(id)
  const [tabOverride, setTab] = useState<RowTab | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const b = q.data
  const rows = b?.rows ?? []
  const tab = tabOverride ?? (b ? defaultTab(b) : 'all')
  const campStatus = campApplyStatus(rows)
  const applicable = b ? canApply(b.status, campStatus, me?.camp_name ?? null) : false
  const counts = tabCounts(rows, !!b?.is_repeat)
  const shown = filterRows(rows, tab, !!b?.is_repeat)

  return (
    <>
      <PageHeader
        title={b ? b.file_name : t('title')}
        subtitle={b && `${t('shiftDate')}: ${b.shift_date ?? '—'} · ${t(`statuses.${b.status}`)}`}
        actions={
          <div className="row">
            <Link className="btn btn-secondary" to="/imports">
              {t('back')}
            </Link>
            {applicable && (
              <Button size="lg" variant="accent" loading={apply.isPending} onClick={() => apply.mutate()} disabled={apply.isSuccess}>
                {t('apply')}
              </Button>
            )}
          </div>
        }
      />
      <ErrorBox error={q.error} />
      {q.isLoading && <Loading />}
      {b && (
        <div className="col" style={{ gap: 16 }}>
          {campStatus.length > 0 && campStatus.some((c) => c.applied) && (
            <div className="row wrap">
              {campStatus.map((c) => <Badge key={c.camp} tone={c.applied ? 'norm' : 'primary'}>{c.applied ? t('appliedFor', { camp: c.camp }) : t('pendingFor', { camp: c.camp })}</Badge>)}
            </div>
          )}
          {b.is_repeat && <div className="alert">{b.is_identical ? t('identicalBanner') : t('repeatBanner')}</div>}
          {b.file_errors.length > 0 && (
            <div className="alert alert-alarm">
              <b>{t('fileErrors')}</b>
              <ul style={{ margin: '4px 0 0' }}>
                {b.file_errors.map((e, i) => (
                  <li key={i}>{issueText(e)}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
            {statCards(b.stats).map((c) => (
              <Card key={c.key}>
                <div className="num" style={{ fontSize: 36, color: c.tone === 'alarm' ? 'var(--c-alarm)' : c.tone === 'norm' ? 'var(--c-norm)' : c.tone === 'accent' ? 'var(--c-accent)' : undefined }}>{c.value}</div>
                <div className="caps">{t(`stats.${c.key}`)}</div>
              </Card>
            ))}
          </div>

          <ErrorBox error={apply.error} />
          {apply.data && <ApplyResultView batchId={id} res={apply.data} />}

          <div className="row wrap">
            {(['errors', 'warnings', 'changes', 'all'] as RowTab[]).map((k) => (
              <Button key={k} size="sm" variant={tab === k ? 'primary' : 'secondary'} onClick={() => setTab(k)}>
                {t(`tabs.${k}`)} ({counts[k]})
              </Button>
            ))}
          </div>

          {shown.length === 0 ? (
            <EmptyState>{t('noRows')}</EmptyState>
          ) : (
            <Card>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('sheet')}</th>
                    <th>#</th>
                    <th>{t('row')}</th>
                    <th>{t('status')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <Fragment key={r.id}>
                      <tr>
                        <td>{t(`sheets.${r.sheet}`)}</td>
                        <td>{r.row_no}</td>
                        <td>
                          {/* JSONB does not keep key order: show the key columns explicitly. */}
                          {(['tab_number', 'full_name', 'department', 'shift', 'date_from', 'date_to'] as const)
                            .map((k) => r.raw[k])
                            .filter((v) => v != null && v !== '')
                            .map(String)
                            .join(' · ')}
                          {r.is_newcomer && <> <Badge tone="accent">{t('newcomer')}</Badge></>}
                        </td>
                        <td>
                          {r.errors.map((e, i) => (
                            <div key={i} className="text-alarm">{issueText(e)}</div>
                          ))}
                          {r.warnings.map((e, i) => (
                            <div key={i} style={{ color: 'var(--c-accent)' }}>{issueText(e)}</div>
                          ))}
                          {hasDiff(r) && <Badge tone="primary">{t('changed')}</Badge>}
                          {!r.errors.length && !r.warnings.length && !hasDiff(r) && <Badge tone="norm">OK</Badge>}
                        </td>
                        <td>
                          {b.status === 'parsed' && (
                            <Button size="sm" variant="secondary" onClick={() => setOpen(open === r.id ? null : r.id)}>
                              {hasDiff(r) ? t('resolve') : t('fix')}
                            </Button>
                          )}
                        </td>
                      </tr>
                      {open === r.id && (
                        <tr>
                          <td colSpan={5}>
                            <RowEditor row={r} batchId={id} onClose={() => setOpen(null)} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}
    </>
  )
}
