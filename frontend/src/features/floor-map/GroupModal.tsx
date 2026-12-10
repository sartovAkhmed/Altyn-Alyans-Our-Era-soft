import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { Badge, Button, Field, Modal, Spinner } from '@/brand/components'
import {
  Bed3DButton,
  ViolationList,
  WarningList,
  formatRange,
  needsReason,
  useAssignStay,
  useStayCheck,
  type CheckResult,
  type Person,
} from '@/features/housing-shared'

export type GroupPair = { person: Person; date_from: string; date_to: string; bed: { id: number; code: string } }

type RowState = { check?: CheckResult; done?: boolean; error?: string }

function PairRow({ pair, state, onCheck }: { pair: GroupPair; state: RowState; onCheck: (r: CheckResult) => void }) {
  const { t } = useTranslation('floorMap')
  const q = useStayCheck({ person: { type: pair.person.type, id: pair.person.id }, bed_id: pair.bed.id, date_from: pair.date_from, date_to: pair.date_to })
  useEffect(() => {
    if (q.data) onCheck(q.data)
  }, [q.data, onCheck])
  return (
    <tr>
      <td>
        <div style={{ fontWeight: 500 }}>{pair.person.full_name}</div>
        <div className="muted" style={{ fontSize: 13 }}>
          {formatRange(pair.date_from, pair.date_to)}
        </div>
      </td>
      <td><span className="hs-code-badge">{pair.bed.code}</span> <Bed3DButton bedId={pair.bed.id} code={pair.bed.code} date={pair.date_from} /></td>
      <td>
        {q.isLoading && <Spinner />}
        {q.error && <span className="text-alarm">{q.error instanceof ApiError ? q.error.display : String(q.error)}</span>}
        {q.data && (q.data.ok ? <Badge tone="norm">{t('group.ok')}</Badge> : <ViolationList items={q.data.violations} />)}
        {q.data && q.data.warnings.length > 0 && <WarningList items={q.data.warnings} />}
        {state.done && <Badge tone="norm">{t('group.assigned')}</Badge>}
        {state.error && <div className="text-alarm">{state.error}</div>}
      </td>
    </tr>
  )
}

/** Group mode: several people → several beds, each checked before confirmation. */
export function GroupModal({ pairs, onClose, onDone }: { pairs: GroupPair[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation('floorMap')
  const [rows, setRows] = useState<Record<number, RowState>>({})
  const [reason, setReason] = useState('')
  const [running, setRunning] = useState(false)
  const assign = useAssignStay()

  const setCheck = (i: number) => (r: CheckResult) => setRows((s) => (s[i]?.check === r ? s : { ...s, [i]: { ...s[i], check: r } }))
  const checks = pairs.map((_, i) => rows[i]?.check)
  const allChecked = checks.every(Boolean)
  const anyBlocked = checks.some((c) => c && !c.ok)
  const reasonRequired = checks.some((c) => needsReason(c))

  const submit = async () => {
    setRunning(true)
    let failed = false
    for (const [i, p] of pairs.entries()) {
      if (rows[i]?.done) continue
      try {
        await assign.mutateAsync({
          person: { type: p.person.type, id: p.person.id },
          bed_id: p.bed.id,
          date_from: p.date_from,
          date_to: p.date_to,
          reason: reason.trim() || undefined,
        })
        setRows((s) => ({ ...s, [i]: { ...s[i], done: true, error: undefined } }))
      } catch (e) {
        failed = true
        setRows((s) => ({ ...s, [i]: { ...s[i], error: e instanceof ApiError ? e.display : String(e) } }))
      }
    }
    setRunning(false)
    if (!failed) onDone()
  }

  return (
    <Modal
      wide
      open
      onClose={onClose}
      title={t('group.title', { count: pairs.length })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button loading={running} disabled={!allChecked || anyBlocked || (reasonRequired && !reason.trim())} onClick={() => void submit()}>
            {t('group.assignAll')}
          </Button>
        </>
      }
    >
      <table className="table">
        <thead>
          <tr>
            <th>{t('group.person')}</th>
            <th>{t('housing:person.bed')}</th>
            <th>{t('housing:check.title')}</th>
          </tr>
        </thead>
        <tbody>
          {pairs.map((p, i) => (
            <PairRow key={`${p.person.type}:${p.person.id}`} pair={p} state={rows[i] ?? {}} onCheck={setCheck(i)} />
          ))}
        </tbody>
      </table>
      {anyBlocked && <div className="alert alert-alarm" style={{ marginTop: 12 }}>{t('group.blocked')}</div>}
      {reasonRequired && !anyBlocked && (
        <div style={{ marginTop: 12 }}>
          <Field label={t('housing:check.reasonRequired')}>
            <textarea className="textarea" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  )
}
