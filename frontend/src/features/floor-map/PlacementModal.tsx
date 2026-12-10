import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { Button, DateInput, ErrorBox, Field, Modal } from '@/brand/components'
import {
  Bed3DInline,
  PersonCard,
  RuleCheckView,
  formatRange,
  needsReason,
  useAssignStay,
  useMoveStay,
  useStayCheck,
  type Person,
} from '@/features/housing-shared'

export type Placement = {
  mode: 'assign' | 'move'
  person: Person
  /** For move: the stay being moved. */
  stayId?: number
  date_from: string
  date_to: string
  bed: { id: number; code: string }
}

/** Confirmation before assign/move: shows the rule check result first (CLAUDE.md: commandant screens). */
export function PlacementModal({ placement, onClose, onDone }: { placement: Placement; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation('floorMap')
  const [dateFrom, setDateFrom] = useState(placement.date_from)
  const [dateTo, setDateTo] = useState(placement.date_to)
  const [reason, setReason] = useState('')
  const isMove = placement.mode === 'move'
  const check = useStayCheck({
    person: { type: placement.person.type, id: placement.person.id },
    bed_id: placement.bed.id,
    date_from: dateFrom,
    date_to: isMove ? placement.date_to : dateTo,
    stay_id: placement.stayId,
  })
  const assign = useAssignStay()
  const move = useMoveStay()
  const mutation = isMove ? move : assign
  const serverWantsReason = mutation.error instanceof ApiError && mutation.error.code === 'reason_required'
  const reasonRequired = needsReason(check.data) || serverWantsReason
  const hardBlocked = !!check.data && !check.data.ok
  const datesValid = !!dateFrom && !!dateTo && dateFrom < (isMove ? placement.date_to : dateTo)

  const submit = () => {
    const opts = { onSuccess: onDone }
    const r = reason.trim() || undefined
    if (isMove) move.mutate({ stay_id: placement.stayId!, bed_id: placement.bed.id, date_from: dateFrom, reason: r }, opts)
    else
      assign.mutate(
        { person: { type: placement.person.type, id: placement.person.id }, bed_id: placement.bed.id, date_from: dateFrom, date_to: dateTo, reason: r },
        opts,
      )
  }

  return (
    <Modal
      wide
      open
      onClose={onClose}
      title={isMove ? t('placement.moveTitle', { bed: placement.bed.code }) : t('placement.assignTitle', { bed: placement.bed.code })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button
            loading={mutation.isPending}
            disabled={!datesValid || check.isLoading || hardBlocked || (reasonRequired && !reason.trim())}
            onClick={submit}
          >
            {isMove ? t('placement.move') : t('placement.assign')}
          </Button>
        </>
      }
    >
      <div className="col" style={{ gap: 16 }}>
        <PersonCard person={placement.person} />
        <Bed3DInline bedId={placement.bed.id} date={dateFrom} height={260} />
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <Field label={isMove ? t('placement.moveFrom') : t('housing:dates.from')}>
            <DateInput value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </Field>
          {isMove ? (
            <div className="muted" style={{ paddingBottom: 10 }}>
              {t('housing:dates.to')}: {formatRange(placement.date_from, placement.date_to)}
            </div>
          ) : (
            <Field label={t('housing:dates.to')}>
              <DateInput value={dateTo} min={dateFrom} onChange={(e) => setDateTo(e.target.value)} />
            </Field>
          )}
        </div>
        <div>
          <div className="caps" style={{ marginBottom: 6 }}>
            {t('housing:check.title')}
          </div>
          <RuleCheckView result={check.data} loading={check.isLoading} error={check.error} />
        </div>
        {reasonRequired && !hardBlocked && (
          <Field label={t('housing:check.reasonRequired')}>
            <textarea
              className="textarea"
              rows={2}
              value={reason}
              placeholder={t('housing:check.reasonPlaceholder')}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}
        {mutation.error && !serverWantsReason && <ErrorBox error={mutation.error} />}
      </div>
    </Modal>
  )
}
