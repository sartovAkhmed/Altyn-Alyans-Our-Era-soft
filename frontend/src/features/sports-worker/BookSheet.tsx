import { useReducer, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, ErrorBox, Modal } from '@/brand/components'
import { Button } from '@/brand/components'
import { ApiError } from '@/api/client'
import { formatDay, dayKey, formatTime } from './format'
import { canConfirm, cleanTeamName, flowReducer, gymMachines, needsPicker, needsTeamName, sportOf, TEAM_NAME_MAX, teamOfSeat, type FlowState } from './helpers'
import { errorText, useBook, useInterest, useSessionDetail } from './hooks'
import { SeatPicker } from './SeatPicker'
import { Arena3D } from './Arena3D'
import { Gym3D } from './Gym3D'
import { Seats3D } from './Seats3D'
import { Lockers3D } from './Lockers3D'
import './sport3d.css'
import type { SessionItem } from './types'

const noop = () => undefined

/** "12" -> "12" (locker), "r2c3" -> "2-3" (seat), team / machine codes as they are. */
const placeLabel = (tpl: string, code: string) => (tpl === 'seats' ? code.replace(/^r(\d+)c(\d+)$/, '$1-$2') : code)

/** Confirm sheet. Tap 1 (card button) opens it; tap 2 ("Записаться") confirms. Cards: a tapped locker is picked first. */
export function BookSheet({ session, onClose }: { session: SessionItem; onClose: () => void }) {
  const { t, i18n } = useTranslation('worker')
  const [flow, dispatch] = useReducer(flowReducer, session.id, (id): FlowState => flowReducer({ step: 'idle' }, { type: 'open', sessionId: id }))
  const book = useBook()
  const interest = useInterest()
  const tpl = session.section.layout_template
  // Every template has a scheme (cards: lockers); it stays on screen after booking with the person's place.
  const detail = useSessionDetail(session.id)
  const [bookedSeat, setBookedSeat] = useState<string | null>(null)

  const seat = flow.step === 'confirm' || flow.step === 'submitting' || flow.step === 'error' ? flow.seat : null
  // SP19: the first player of an empty team names it before confirming.
  const [teamName, setTeamName] = useState('')
  const needName = needsTeamName(tpl, seat, detail.data?.taken_seats ?? [])

  const submit = () => {
    dispatch({ type: 'submit' })
    book.mutate(
      { session, seat_code: seat, team_name: needName ? cleanTeamName(teamName) : undefined },
      {
        onSuccess: (r) => {
          setBookedSeat(r.booking?.seat_code || seat || null)
          dispatch({ type: 'success', queued: r.queued })
        },
        onError: (e) => dispatch({ type: 'fail', ruleCode: e instanceof ApiError ? e.ruleCode : undefined, message: e instanceof ApiError ? e.message : errorText(e) }),
      },
    )
  }

  const title = `${session.section.name}`
  const when = `${formatDay(dayKey(session.starts_at), i18n.language)}, ${formatTime(session.starts_at, i18n.language)}–${formatTime(session.ends_at, i18n.language)}`

  const pick = (code: string) => dispatch({ type: 'pick', seat: code })
  const d = detail.data
  /** The 3D scheme of the session. Without onPick it is only shown (after booking: your place is accent). */
  const scheme = (mine: string | null, value: string | null, onPick?: (code: string) => void) => {
    const extra = mine && d?.taken_seats && !d.taken_seats.includes(mine) ? [mine] : [] // queued offline: not on the server yet
    const taken = [...(d?.taken_seats ?? []), ...extra]
    const choose = onPick ?? noop
    if (tpl === 'cards') {
      const booked = Math.max(d?.booked ?? session.booked, taken.length)
      return <Lockers3D capacity={d?.capacity ?? session.capacity} booked={booked} taken={taken} mine={mine} value={value} time={`${formatTime(session.starts_at, i18n.language)} - ${formatTime(session.ends_at, i18n.language)}`} onPick={onPick} />
    }
    if (!d) return null
    if (tpl === 'teams') return <Arena3D sport={sportOf(d.layout)} names={d.team_names} seats={d.seats ?? []} taken={taken} mine={mine} value={value} onChange={choose} />
    if (tpl === 'seats') return <Seats3D seats={d.seats ?? []} cols={d.layout?.cols} taken={taken} mine={mine} value={value} onChange={choose} />
    return <Gym3D machines={gymMachines(d.layout, d.seats, (k) => t(`common:machineKinds.${k}`))} taken={taken} mine={mine} value={value} onChange={choose} />
  }

  if (flow.step === 'done') {
    return (
      <Modal open onClose={onClose} title={flow.queued ? t('sheet.queuedTitle') : t('sheet.doneTitle')} footer={<Button size="lg" onClick={onClose}>{t('sheet.ok')}</Button>}>
        <div className="col" style={{ gap: 12 }}>
          <p style={{ margin: 0 }}>{title}, {when}</p>
          {bookedSeat && <div className="caps" style={{ fontSize: 14 }}>{t(`sheet.yourPlace.${tpl}`, { code: tpl === 'gym' ? (gymMachines(d?.layout, d?.seats, (k) => t(`common:machineKinds.${k}`)).find((m) => m.code === bookedSeat)?.name ?? bookedSeat) : placeLabel(tpl, bookedSeat) })}</div>}
          {flow.queued && <div className="alert">{t('sheet.queuedText')}</div>}
          {scheme(bookedSeat, null)}
        </div>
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
          <Button size="lg" loading={flow.step === 'submitting'} disabled={!canConfirm(tpl, seat, teamName, needName)} onClick={submit}>
            {t('sheet.book')}
          </Button>
        </>
      }
    >
      <div className="col" style={{ gap: 12 }}>
        <div>{when}</div>
        <div className="muted">{session.object.name}</div>
        {session.warning && <div className="alert" style={{ borderLeftColor: 'var(--c-accent)', color: 'var(--c-accent)' }}>{session.warning.rule_code}: {session.warning.text || t('warnSp7')}</div>}
        {tpl === 'cards' && scheme(session.my_booking?.seat_code || null, seat, session.can_book && flow.step !== 'submitting' ? pick : undefined)}
        {needsPicker(tpl) && (
          <>
            <div className="caps" style={{ fontSize: 14 }}>{t(`picker.title.${tpl}`)}</div>
            {detail.isLoading && <div className="muted">{t('loading')}</div>}
            {detail.error && <ErrorBox error={detail.error} />}
            {scheme(session.my_booking?.seat_code ?? null, seat, pick)}
            {needName && (
              <label className="team-name-field">
                <span>{t('teamName.label', { code: teamOfSeat(seat) })}</span>
                <input
                  className="input"
                  autoFocus
                  maxLength={TEAM_NAME_MAX}
                  value={teamName}
                  placeholder={t('teamName.placeholder')}
                  onChange={(e) => setTeamName(e.target.value)}
                />
                <small className="muted">SP19: {t('teamName.hint', { max: TEAM_NAME_MAX })}</small>
              </label>
            )}
            {detail.data && <SeatPicker template={tpl} layout={detail.data.layout} seats={detail.data.seats} taken={detail.data.taken_seats} names={detail.data.team_names} value={seat} onChange={(code) => dispatch({ type: 'pick', seat: code })} />}
          </>
        )}
        {flow.step === 'error' && (
          <div className="alert alert-alarm">
            {flow.ruleCode ? `${flow.ruleCode}: ` : ''}{flow.message}
            {flow.ruleCode === 'SP3' && (
              <div style={{ marginTop: 12 }}>
                {interest.isSuccess ? (
                  <Badge tone="primary">{t('interestedDone')}</Badge>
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
