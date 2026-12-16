import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, DateInput, EmptyState, ErrorBox, Field, Loading } from '@/brand/components'
import { useBedCard, useCancelStay, useCheckoutStay, useConfirmStay, useExtendStay } from './api'
import { formatDate, formatRange, todayISO } from './dates'
import { PersonCard } from './PersonCard'
import { Bed3DInline } from './People'
import { WarningList } from './RuleCheckView'
import type { Stay } from './types'
import './housing.css'

type ActionKind = 'checkout' | 'extend' | 'cancel'

export function StayStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation('housing')
  return <Badge tone={status === 'proposed' ? 'primary' : status === 'confirmed' ? 'norm' : undefined}>{t(`stayStatus.${status}`, { defaultValue: status })}</Badge>
}

/** Actions on one stay: confirm proposal, early checkout, extend, cancel proposal, move. */
function StayActions({ stay, onMove }: { stay: Stay; onMove?: (stay: Stay) => void }) {
  const { t } = useTranslation('housing')
  const [action, setAction] = useState<ActionKind | null>(null)
  const [date, setDate] = useState('')
  const [reason, setReason] = useState('')
  const confirm = useConfirmStay()
  const checkout = useCheckoutStay()
  const extend = useExtendStay()
  const cancel = useCancelStay()
  const pending = confirm.isPending || checkout.isPending || extend.isPending || cancel.isPending
  const error = confirm.error ?? checkout.error ?? extend.error ?? cancel.error

  const open = (a: ActionKind) => {
    setAction(a)
    setReason('')
    setDate(a === 'checkout' ? todayISO() : a === 'extend' ? stay.date_to : '')
  }

  const submit = () => {
    const done = { onSuccess: () => setAction(null) }
    if (action === 'checkout') checkout.mutate({ id: stay.id, date, reason }, done)
    if (action === 'extend') extend.mutate({ id: stay.id, date_to: date, reason }, done)
    if (action === 'cancel') cancel.mutate({ id: stay.id, reason }, done)
  }

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row wrap">
        {stay.status === 'proposed' && (
          <Button size="sm" loading={confirm.isPending} onClick={() => confirm.mutate(stay.id)}>
            {t('bedCard.actions.confirm')}
          </Button>
        )}
        {onMove && (
          <Button size="sm" variant="secondary" onClick={() => onMove(stay)}>
            {t('bedCard.actions.move')}
          </Button>
        )}
        {stay.status === 'confirmed' && (
          <>
            <Button size="sm" variant="secondary" onClick={() => open('checkout')}>
              {t('bedCard.actions.checkout')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => open('extend')}>
              {t('bedCard.actions.extend')}
            </Button>
          </>
        )}
        {stay.status === 'proposed' && (
          <Button size="sm" variant="ghost" onClick={() => open('cancel')}>
            {t('bedCard.actions.cancel')}
          </Button>
        )}
      </div>
      {action && (
        <div className="card col" style={{ gap: 8, background: 'var(--c-surface)' }}>
          <div className="caps">{t(`bedCard.actions.${action}`)}</div>
          {action !== 'cancel' && (
            <Field label={action === 'checkout' ? t('bedCard.checkoutDate') : t('bedCard.extendTo')}>
              <DateInput
                value={date}
                min={action === 'checkout' ? stay.date_from : stay.date_to}
                max={action === 'checkout' ? stay.date_to : undefined}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
          )}
          <Field label={t('bedCard.reasonLabel')}>
            <textarea className="textarea" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button size="sm" variant="ghost" onClick={() => setAction(null)}>
              {t('common:cancel')}
            </Button>
            <Button
              size="sm"
              variant={action === 'cancel' ? 'danger' : 'primary'}
              loading={pending}
              disabled={!reason.trim() || (action !== 'cancel' && !date)}
              onClick={submit}
            >
              {t('bedCard.apply')}
            </Button>
          </div>
        </div>
      )}
      <ErrorBox error={error} />
    </div>
  )
}

function StayDetails({ stay, onMove }: { stay: Stay; onMove?: (stay: Stay) => void }) {
  const { t } = useTranslation('housing')
  return (
    <div className="col" style={{ gap: 10 }}>
      <PersonCard person={stay.person} />
      <div className="row wrap">
        <StayStatusBadge status={stay.status} />
        {stay.contested && <Badge tone="alarm">{t('contested')}</Badge>}
        <span>
          {t('bedCard.dates')}: {formatRange(stay.date_from, stay.date_to)}
        </span>
        {stay.score != null && (
          <span className="muted">
            {t('bedCard.score')}: {stay.score}
          </span>
        )}
      </div>
      {stay.reason?.text && (
        <div>
          <div className="caps">{t('bedCard.reason')}</div>
          <div>{stay.reason.text}</div>
        </div>
      )}
      {!!stay.rules_applied?.length && (
        <div>
          <div className="caps">{t('bedCard.rulesApplied')}</div>
          <WarningList items={stay.rules_applied} />
        </div>
      )}
      {stay.confirmed_at && (
        <div className="muted" style={{ fontSize: 13 }}>
          {t('bedCard.confirmedBy')}: {String(stay.confirmed_by ?? '—')} · {formatDate(stay.confirmed_at.slice(0, 10))}
        </div>
      )}
      <StayActions stay={stay} onMove={onMove} />
    </div>
  )
}

function StayLine({ stay }: { stay: Stay }) {
  return (
    <div className="hs-stay-line">
      <span className="grow">{stay.person.full_name}</span>
      <span className="muted">{formatRange(stay.date_from, stay.date_to)}</span>
      <StayStatusBadge status={stay.status} />
    </div>
  )
}

/** Bed card (GET beds/{id}) as a right side drawer. */
export function BedCard({ bedId, date, onClose, onMove }: { bedId: number; date?: string; onClose: () => void; onMove?: (stay: Stay) => void }) {
  const { t } = useTranslation('housing')
  const q = useBedCard(bedId, date)
  const d = q.data
  const futureProposed = d?.future.filter((s) => s.id !== d.current?.id) ?? []
  return (
    <>
      <div className="hs-drawer-backdrop" onClick={onClose} />
      <aside className="hs-drawer" role="dialog" aria-modal="true">
        <div className="hs-drawer-head">
          <h2 style={{ margin: 0 }} className="grow">
            {t('bedCard.title', { code: d?.bed.code ?? '' })}
          </h2>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label={t('common:close')}>
            ✕
          </Button>
        </div>
        <div className="hs-drawer-body">
          {q.isLoading && <Loading />}
          <ErrorBox error={q.error} />
          {d && (
            <>
              <div className="row wrap">
                <span>{t('bedCard.room', { code: d.room.code, capacity: d.room.capacity })}</span>
                {d.room.status === 'repair' && <Badge tone="alarm">{t('bedCard.roomRepair')}</Badge>}
              </div>
              <Bed3DInline bedId={d.bed.id} date={date} height={240} />
              <section>
                <div className="caps hs-section-title">{t('bedCard.partners')}</div>
                {d.partners.length ? (
                  <div className="col">
                    {d.partners.map((p) => (
                      <PersonCard key={`${p.type}:${p.id}`} person={p} compact />
                    ))}
                  </div>
                ) : (
                  <div className="muted">{t('bedCard.noPartners')}</div>
                )}
              </section>
              <section>
                <div className="caps hs-section-title">{t('bedCard.current')}</div>
                {d.current ? <StayDetails stay={d.current} onMove={onMove} /> : <div className="muted">{t('bedCard.nobody')}</div>}
              </section>
              {futureProposed.length > 0 && (
                <section>
                  <div className="caps hs-section-title">{t('bedCard.future')}</div>
                  <div className="col" style={{ gap: 16 }}>
                    {futureProposed.map((s) => (
                      <div key={s.id} className="card">
                        <StayDetails stay={s} onMove={onMove} />
                      </div>
                    ))}
                  </div>
                </section>
              )}
              <section>
                <div className="caps hs-section-title">{t('bedCard.history')}</div>
                {d.history.length ? d.history.map((s) => <StayLine key={s.id} stay={s} />) : <EmptyState>{t('bedCard.noHistory')}</EmptyState>}
              </section>
            </>
          )}
        </div>
      </aside>
    </>
  )
}
