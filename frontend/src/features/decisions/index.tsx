// "Требует решения" and proposals (SPEC 7, RULES 1.4 step 7): disputed cases separately, bulk confirm for the rest.
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Button, EmptyState, ErrorBox, Field, Loading, Modal, PageHeader } from '@/brand/components'
import {
  PersonCard,
  StructureSelect,
  StayStatusBadge,
  formatDate,
  formatRange,
  loadSavedSelection,
  matchesQuery,
  personKey,
  useCancelStay,
  useConfirmBulk,
  useConfirmStay,
  usePendingDecisions,
  useResolveDecision,
  useRuleText,
  useStays,
  type PendingDecision,
  type Stay,
  type StructureValue,
} from '@/features/housing-shared'
import './decisions.css'

const KIND_ORDER = ['no_bed', 'own_bed_busy', 'conflict', 'repair', 'guest_shortage', 'newcomer', 'warning']

export function groupByKind(list: PendingDecision[]): [string, PendingDecision[]][] {
  const m = new Map<string, PendingDecision[]>()
  for (const d of list) m.set(d.kind, [...(m.get(d.kind) ?? []), d])
  const rank = (k: string) => (KIND_ORDER.includes(k) ? KIND_ORDER.indexOf(k) : KIND_ORDER.length)
  return [...m.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
}

function mapLink(d: { person: { type: string; id: number } | null; date_from?: string | null }, decisionId?: number) {
  const p = new URLSearchParams()
  if (d.person) p.set('person', personKey(d.person as { type: 'employee' | 'guest'; id: number }))
  if (decisionId) p.set('decision', String(decisionId))
  if (d.date_from) p.set('date', d.date_from)
  return `/floor-map?${p.toString()}`
}

function ReasonModal({
  title,
  label,
  danger,
  loading,
  error,
  onClose,
  onSubmit,
}: {
  title: string
  label: string
  danger?: boolean
  loading: boolean
  error: unknown
  onClose: () => void
  onSubmit: (text: string) => void
}) {
  const { t } = useTranslation('decisions')
  const [text, setText] = useState('')
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} disabled={!text.trim()} onClick={() => onSubmit(text.trim())}>
            {t('common:confirm')}
          </Button>
        </>
      }
    >
      <Field label={label}>
        <textarea className="textarea" rows={3} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      </Field>
      <ErrorBox error={error} />
    </Modal>
  )
}

function DecisionsTab({ camp }: { camp: number | null }) {
  const { t } = useTranslation('decisions')
  const ruleText = useRuleText()
  const [kind, setKind] = useState('')
  const [rule, setRule] = useState('')
  const [q, setQ] = useState('')
  const [resolving, setResolving] = useState<PendingDecision | null>(null)
  const pending = usePendingDecisions(camp)
  const resolve = useResolveDecision()
  const all = useMemo(() => pending.data ?? [], [pending.data])
  const kinds = useMemo(() => [...new Set(all.map((d) => d.kind))], [all])
  const rules = useMemo(() => [...new Set(all.map((d) => d.rule_code).filter(Boolean))].sort(), [all])
  const list = all.filter(
    (d) =>
      (!kind || d.kind === kind) &&
      (!rule || d.rule_code === rule) &&
      (!q || (d.person && matchesQuery(d.person, q)) || d.reason?.text?.toLowerCase().includes(q.toLowerCase())),
  )
  const groups = groupByKind(list)

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row wrap" style={{ alignItems: 'flex-end' }}>
        <Field label={t('filters.kind')}>
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">{t('common:all')}</option>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {t(`housing:decisionKind.${k}`, { defaultValue: k })}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('filters.rule')}>
          <select className="select" value={rule} onChange={(e) => setRule(e.target.value)}>
            <option value="">{t('common:all')}</option>
            {rules.map((r) => (
              <option key={r} value={r}>
                {r} — {ruleText(r)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('filters.search')}>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('filters.searchPlaceholder')} />
        </Field>
      </div>
      {pending.isLoading && <Loading />}
      <ErrorBox error={pending.error} />
      {!pending.isLoading && !list.length && <EmptyState>{t('empty')}</EmptyState>}
      {groups.map(([k, items]) => (
        <section key={k} className="card">
          <div className="row" style={{ marginBottom: 8 }}>
            <h3 className="grow" style={{ margin: 0 }}>
              {t(`housing:decisionKind.${k}`, { defaultValue: k })}
            </h3>
            <Badge tone="orange">{items.length}</Badge>
          </div>
          {items.map((d) => (
            <div key={d.id} className="dc-item">
              <div className="grow" style={{ minWidth: 0 }}>
                {d.person ? <PersonCard person={d.person} compact /> : <span className="muted">—</span>}
                <div className="row wrap" style={{ marginTop: 6 }}>
                  {d.rule_code && (
                    <span title={ruleText(d.rule_code)}>
                      <Badge tone="alarm">{d.rule_code}</Badge>
                    </span>
                  )}
                  <span>{d.reason?.text || (d.rule_code ? ruleText(d.rule_code) : '')}</span>
                </div>
                <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                  {d.date_from && <>{formatRange(d.date_from, d.date_to)} · </>}
                  {t('created', { date: formatDate(d.created_at?.slice(0, 10)) })}
                  {d.import_batch && <> · {t('importBatch', { id: d.import_batch })}</>}
                </div>
              </div>
              <div className="row wrap dc-actions">
                {d.person && (
                  <Link className="btn btn-sm" to={mapLink(d, d.id)}>
                    {t('openOnMap')}
                  </Link>
                )}
                <Button size="sm" variant="secondary" onClick={() => setResolving(d)}>
                  {t('resolve')}
                </Button>
              </div>
            </div>
          ))}
        </section>
      ))}
      {resolving && (
        <ReasonModal
          title={t('resolveTitle', { name: resolving.person?.full_name ?? '' })}
          label={t('resolution')}
          loading={resolve.isPending}
          error={resolve.error}
          onClose={() => {
            setResolving(null)
            resolve.reset()
          }}
          onSubmit={(resolution) => resolve.mutate({ id: resolving.id, resolution }, { onSuccess: () => setResolving(null) })}
        />
      )}
    </div>
  )
}

function ProposalsTab({ camp }: { camp: number | null }) {
  const { t } = useTranslation('decisions')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [q, setQ] = useState('')
  const [cancelling, setCancelling] = useState<Stay | null>(null)
  const [confirmAllOpen, setConfirmAllOpen] = useState(false)
  const stays = useStays({ camp, status: 'proposed' }, camp != null)
  const confirm = useConfirmStay()
  const bulk = useConfirmBulk()
  const cancel = useCancelStay()
  const list = (stays.data ?? []).filter((s) => !q || matchesQuery(s.person, q) || s.bed.code.toLowerCase().includes(q.toLowerCase()))
  const allSelected = list.length > 0 && list.every((s) => selected.has(s.id))

  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row wrap" style={{ alignItems: 'flex-end' }}>
        <Field label={t('filters.search')}>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('filters.searchPlaceholder')} />
        </Field>
        <div className="grow" />
        <Button
          variant="secondary"
          disabled={!selected.size}
          loading={bulk.isPending && !!bulk.variables?.ids}
          onClick={() => bulk.mutate({ ids: [...selected] }, { onSuccess: () => setSelected(new Set()) })}
        >
          {t('confirmSelected', { count: selected.size })}
        </Button>
        <Button disabled={camp == null || !(stays.data ?? []).length} onClick={() => setConfirmAllOpen(true)}>
          {t('confirmAll')}
        </Button>
      </div>
      {bulk.isSuccess && <div className="alert alert-norm">{t('confirmedCount', { count: bulk.data.confirmed })}</div>}
      <ErrorBox error={bulk.error ?? confirm.error} />
      {stays.isLoading && <Loading />}
      <ErrorBox error={stays.error} />
      {!stays.isLoading && !list.length && <EmptyState>{t('noProposals')}</EmptyState>}
      {list.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input
                    type="checkbox"
                    checked={allSelected}
                    aria-label={t('selectAll')}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(list.map((s) => s.id)))}
                  />
                </th>
                <th>{t('cols.person')}</th>
                <th>{t('cols.bed')}</th>
                <th>{t('cols.dates')}</th>
                <th>{t('cols.reason')}</th>
                <th>{t('cols.score')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id}>
                  <td>
                    <input type="checkbox" checked={selected.has(s.id)} onChange={() => toggle(s.id)} aria-label={s.person.full_name} />
                  </td>
                  <td>
                    <PersonCard person={s.person} compact />
                  </td>
                  <td className="hs-code-badge">
                    {s.bed.code}
                    <div>
                      <StayStatusBadge status={s.status} />
                      {s.contested && <Badge tone="alarm">{t('housing:contested')}</Badge>}
                    </div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatRange(s.date_from, s.date_to)}</td>
                  <td>
                    <div>{s.reason?.text}</div>
                    <div className="row wrap" style={{ marginTop: 4 }}>
                      {s.rules_applied?.map((r) => (
                        <span key={r.code} title={r.text}>
                          <Badge tone={r.points >= 0 ? 'norm' : 'alarm'}>
                            {r.code} {r.points > 0 ? '+' : ''}
                            {r.points}
                          </Badge>
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>{s.score ?? '—'}</td>
                  <td>
                    <div className="row wrap dc-actions">
                      <Button size="sm" loading={confirm.isPending && confirm.variables === s.id} onClick={() => confirm.mutate(s.id)}>
                        {t('common:confirm')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setCancelling(s)}>
                        {t('cancelProposal')}
                      </Button>
                      <Link className="btn btn-sm btn-secondary" to={mapLink({ person: s.person, date_from: s.date_from })}>
                        {t('openOnMap')}
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cancelling && (
        <ReasonModal
          title={t('cancelTitle', { name: cancelling.person.full_name })}
          label={t('cancelReason')}
          danger
          loading={cancel.isPending}
          error={cancel.error}
          onClose={() => {
            setCancelling(null)
            cancel.reset()
          }}
          onSubmit={(reason) => cancel.mutate({ id: cancelling.id, reason }, { onSuccess: () => setCancelling(null) })}
        />
      )}
      <Modal
        open={confirmAllOpen}
        onClose={() => setConfirmAllOpen(false)}
        title={t('confirmAll')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmAllOpen(false)}>
              {t('common:cancel')}
            </Button>
            <Button loading={bulk.isPending} onClick={() => bulk.mutate({ camp }, { onSuccess: () => setConfirmAllOpen(false) })}>
              {t('confirmAll')}
            </Button>
          </>
        }
      >
        <p>{t('confirmAllText')}</p>
      </Modal>
    </div>
  )
}

export default function DecisionsPage() {
  const { t } = useTranslation('decisions')
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'proposals' ? 'proposals' : 'decisions'
  const [structure, setStructure] = useState<StructureValue>(() => ({ ...loadSavedSelection(), building: null, floor: null }))
  const pending = usePendingDecisions(structure.camp)

  return (
    <div>
      <PageHeader title={t('title')} subtitle={t('subtitle')} actions={<StructureSelect value={structure} onChange={setStructure} levels="camp" />} />
      <div className="dc-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'decisions'} className={tab === 'decisions' ? 'active' : ''} onClick={() => setParams({})}>
          {t('tabs.decisions')}
          {pending.data && <Badge tone={pending.data.length ? 'orange' : undefined}>{pending.data.length}</Badge>}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'proposals'}
          className={tab === 'proposals' ? 'active' : ''}
          onClick={() => setParams({ tab: 'proposals' })}
        >
          {t('tabs.proposals')}
        </button>
      </div>
      {tab === 'decisions' ? <DecisionsTab camp={structure.camp} /> : <ProposalsTab camp={structure.camp} />}
    </div>
  )
}
