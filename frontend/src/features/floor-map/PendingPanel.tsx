import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, EmptyState, ErrorBox, Loading } from '@/brand/components'
import { formatRange, matchesQuery, PersonCard, type PendingDecision } from '@/features/housing-shared'

export function decisionKey(d: PendingDecision) {
  return d.person ? `${d.person.type}:${d.person.id}` : `decision:${d.id}`
}

/** Left panel: "Требует решения" for the camp. Click selects a person; checkboxes in group mode. */
export function PendingPanel({
  decisions,
  loading,
  error,
  activeKey,
  groupMode,
  groupKeys,
  onSelect,
  onToggle,
}: {
  decisions: PendingDecision[]
  loading: boolean
  error: unknown
  activeKey: string | null
  groupMode: boolean
  groupKeys: Set<string>
  onSelect: (d: PendingDecision) => void
  onToggle: (d: PendingDecision) => void
}) {
  const { t } = useTranslation('floorMap')
  const [q, setQ] = useState('')
  const list = useMemo(
    () => decisions.filter((d) => d.person && (!q || matchesQuery(d.person, q) || d.reason?.text?.toLowerCase().includes(q.toLowerCase()))),
    [decisions, q],
  )
  return (
    <div className="card fm-panel">
      <div className="row">
        <h3 className="grow" style={{ margin: 0 }}>
          {t('pending.title')}
        </h3>
        <Badge tone={decisions.length ? 'orange' : undefined}>{decisions.length}</Badge>
      </div>
      <input className="input" placeholder={t('pending.search')} value={q} onChange={(e) => setQ(e.target.value)} />
      {groupMode && <div className="muted" style={{ fontSize: 13 }}>{t('pending.groupHint')}</div>}
      {loading && <Loading />}
      <ErrorBox error={error} />
      {!loading && !list.length && <EmptyState>{t('pending.empty')}</EmptyState>}
      {list.map((d) => {
        const key = decisionKey(d)
        const checked = groupKeys.has(key)
        return (
          <div
            key={d.id}
            className={`fm-decision ${activeKey === key || checked ? 'active' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => (groupMode ? onToggle(d) : onSelect(d))}
            onKeyDown={(e) => e.key === 'Enter' && (groupMode ? onToggle(d) : onSelect(d))}
          >
            {groupMode && <input type="checkbox" checked={checked} readOnly aria-label={d.person!.full_name} />}
            <div className="grow" style={{ minWidth: 0 }}>
              <PersonCard person={d.person!} compact />
              <div className="row wrap" style={{ marginTop: 4 }}>
                <Badge>{t(`housing:decisionKind.${d.kind}`, { defaultValue: d.kind })}</Badge>
                {d.rule_code && <Badge tone="alarm">{d.rule_code}</Badge>}
                {d.date_from && <span className="muted" style={{ fontSize: 12 }}>{formatRange(d.date_from, d.date_to)}</span>}
              </div>
              {d.reason?.text && <div className="fm-decision-reason">{d.reason.text}</div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
