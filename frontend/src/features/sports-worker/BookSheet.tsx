import { useReducer } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, ErrorBox, Modal } from '@/brand/components'
import { Button } from '@/brand/components'
import { ApiError } from '@/api/client'
import { formatDay, dayKey, formatTime } from './format'
import { canConfirm, flowReducer, gymMachines, needsPicker, sportOf, type FlowState } from './helpers'
import { errorText, useBook, useInterest, useSessionDetail } from './hooks'
import { SeatPicker } from './SeatPicker'
import { Arena3D } from './Arena3D'
import { Gym3D } from './Gym3D'
import { Seats3D } from './Seats3D'
import type { SessionItem } from './types'

/** Confirm sheet. Tap 1 (card button) opens it; tap 2 ("Записаться") confirms. */
export function BookSheet({ session, onClose }: { session: SessionItem; onClose: () => void }) {
  const { t, i18n } = useTranslation('worker')
  const [flow, dispatch] = useReducer(flowReducer, session.id, (id): FlowState => flowReducer({ step: 'idle' }, { type: 'open', sessionId: id }))
  const book = useBook()
  const interest = useInterest()
  const tpl = session.section.layout_template
  const detail = useSessionDetail(needsPicker(tpl) ? session.id : null)

  const seat = flow.step === 'confirm' || flow.step === 'submitting' || flow.step === 'error' ? flow.seat : null

  const submit = () => {
    dispatch({ type: 'submit' })
    book.mutate(
      { session, seat_code: seat },
      {
        onSuccess: (r) => dispatch({ type: 'success', queued: r.queued }),
        onError: (e) => dispatch({ type: 'fail', ruleCode: e instanceof ApiError ? e.ruleCode : undefined, message: e instanceof ApiError ? e.message : errorText(e) }),
      },
    )
  }

  const title = `${session.section.name}`
  const when = `${formatDay(dayKey(session.starts_at), i18n.language)}, ${formatTime(session.starts_at, i18n.language)}–${formatTime(session.ends_at, i18n.language)}`

  if (flow.step === 'done') {
    return (
      <Modal open onClose={onClose} title={flow.queued ? t('sheet.queuedTitle') : t('sheet.doneTitle')} footer={<Button size="lg" onClick={onClose}>{t('sheet.ok')}</Button>}>
        <p>{title}, {when}</p>
        {flow.queued && <div className="alert">{t('sheet.queuedText')}</div>}
      </Modal>
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>{t('sheet.back')}</Button>
          <Button size="lg" loading={flow.step === 'submitting'} disabled={!canConfirm(tpl, seat)} onClick={submit}>
            {t('sheet.book')}
          </Button>
        </>
      }
    >
      <div className="col" style={{ gap: 12 }}>
        <div>{when}</div>
        <div className="muted">{session.object.name}</div>
        {session.warning && <div className="alert" style={{ borderLeftColor: 'var(--c-orange)', color: 'var(--c-orange)' }}>{session.warning.rule_code}: {session.warning.text || t('warnSp7')}</div>}
        {needsPicker(tpl) && (
          <>
            <div className="caps" style={{ fontSize: 14 }}>{t(`picker.title.${tpl}`)}</div>
            {detail.isLoading && <div className="muted">{t('loading')}</div>}
            {detail.error && <ErrorBox error={detail.error} />}
            {detail.data && tpl === 'teams' && (
              <Arena3D sport={sportOf(detail.data.layout)} seats={detail.data.seats ?? []} taken={detail.data.taken_seats ?? []} mine={session.my_booking?.seat_code ?? null} value={seat} onChange={(code) => dispatch({ type: 'pick', seat: code })} />
            )}
            {detail.data && tpl === 'seats' && (
              <Seats3D seats={detail.data.seats ?? []} cols={detail.data.layout?.cols} taken={detail.data.taken_seats ?? []} mine={session.my_booking?.seat_code ?? null} value={seat} onChange={(code) => dispatch({ type: 'pick', seat: code })} />
            )}
            {detail.data && tpl === 'gym' && (
              <Gym3D machines={gymMachines(detail.data.layout, detail.data.seats, (k) => t(`common:machineKinds.${k}`))} taken={detail.data.taken_seats ?? []} mine={session.my_booking?.seat_code ?? null} value={seat} onChange={(code) => dispatch({ type: 'pick', seat: code })} />
            )}
            {detail.data && <SeatPicker template={tpl} layout={detail.data.layout} seats={detail.data.seats} taken={detail.data.taken_seats} value={seat} onChange={(code) => dispatch({ type: 'pick', seat: code })} />}
          </>
        )}
        {flow.step === 'error' && (
          <div className="alert alert-alarm">
            {flow.ruleCode ? `${flow.ruleCode}: ` : ''}{flow.message}
            {flow.ruleCode === 'SP3' && (
              <div style={{ marginTop: 12 }}>
                {interest.isSuccess ? (
                  <Badge tone="yellow">{t('interestedDone')}</Badge>
                ) : (
                  <Button variant="accent" size="lg" loading={interest.isPending} onClick={() => interest.mutate(session.id)}>{t('wantToJoin')}</Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
