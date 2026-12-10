import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, DateInput, ErrorBox, Field, Loading, Modal, Select } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { useCamps } from '@/features/structure/api'
import { Bed3DButton, Bed3DInline } from '@/features/housing-shared'
import { useAssign, useCancelBooking, useOptions, useReissueCode, useSaveBooking, type Booking, type BookingInput } from './api'
import { defaultCamp, todayIso } from './helpers'

const EMPTY: BookingInput = { external_id: '', full_name: '', sex: 'M', organization: '', purpose: '', date_from: todayIso(), date_to: todayIso(1), email: '', camp: null }

export function BookingModal({ booking, onClose }: { booking: Booking | null; onClose: () => void }) {
  const { t } = useTranslation('guests')
  const camps = useCamps()
  const save = useSaveBooking()
  const assign = useAssign()
  const reissue = useReissueCode()
  const cancel = useCancelBooking()
  const [form, setForm] = useState<BookingInput>(
    booking
      ? { external_id: booking.external_id, full_name: booking.full_name, sex: booking.sex, organization: booking.organization, purpose: booking.purpose, date_from: booking.date_from, date_to: booking.date_to, email: booking.email, camp: booking.camp }
      : EMPTY,
  )
  const [campSel, setCampSel] = useState<number | undefined>(undefined)
  const campId = campSel ?? defaultCamp(booking ?? undefined, camps.data)
  const options = useOptions(booking?.id, campId)
  const [code, setCode] = useState<string | null>(null)
  /** Option shown in 3D: the clicked one, else the best one. */
  const [peek, setPeek] = useState<number | null>(null)
  const peekBed = options.data?.find((o) => o.bed_id === peek) ?? options.data?.[0]
  const set = (k: keyof BookingInput, v: unknown) => setForm({ ...form, [k]: v })

  return (
    <Modal open onClose={onClose} title={booking ? `${booking.external_id} · ${booking.full_name}` : t('newBooking')} footer={<><Button variant="secondary" onClick={onClose}>{t('common:close')}</Button><Button type="submit" form="booking-form" loading={save.isPending}>{t('common:save')}</Button></>}>
      <form
        id="booking-form"
        className="col"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ ...form, id: booking?.id }, { onSuccess: () => !booking && onClose() })
        }}
      >
        <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          <Field label={t('externalId')}><input className="input" value={form.external_id ?? ''} onChange={(e) => set('external_id', e.target.value)} placeholder="Г-003" /></Field>
          <Field label={t('fullName')}><input className="input" required value={form.full_name ?? ''} onChange={(e) => set('full_name', e.target.value)} /></Field>
          <Field label={t('sex')}>
            <Select className="select" value={form.sex} onChange={(e) => set('sex', e.target.value)}>
              <option value="M">{t('common:sex.M')}</option>
              <option value="F">{t('common:sex.F')}</option>
            </Select>
          </Field>
          <Field label={t('organization')}><input className="input" value={form.organization ?? ''} onChange={(e) => set('organization', e.target.value)} /></Field>
          <Field label={t('purpose')}><input className="input" value={form.purpose ?? ''} onChange={(e) => set('purpose', e.target.value)} /></Field>
          <Field label={t('email')}><input className="input" type="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label={t('dateFrom')}><DateInput required value={form.date_from ?? ''} onChange={(e) => set('date_from', e.target.value)} /></Field>
          <Field label={t('dateTo')}><DateInput required value={form.date_to ?? ''} onChange={(e) => set('date_to', e.target.value)} /></Field>
          <Field label={t('common:camp')}>
            <Select className="select" value={form.camp ?? ''} onChange={(e) => set('camp', e.target.value ? Number(e.target.value) : null)}>
              <option value="">—</option>
              {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        </div>
        <div className="muted">{t('halfOpenHint')}</div>
        <ErrorBox error={save.error} />
      </form>

      {booking && (
        <div className="col" style={{ marginTop: 16, borderTop: '1px solid var(--c-bed-free)', paddingTop: 16 }}>
          <div className="row wrap">
            <h3 className="grow" style={{ margin: 0 }}>{t('assignBed')}</h3>
            {booking.stay?.bed && <Badge tone="norm">{booking.stay.bed.code}</Badge>}
            {booking.stay?.bed && <Bed3DButton code={booking.stay.bed.code} date={booking.date_from} />}
            {booking.status !== 'cancelled' && <Button size="sm" variant="ghost" loading={cancel.isPending} onClick={async () => (await confirmDialog({ title: t('cancelBooking'), text: t('confirmCancel'), ok: t('cancelBooking'), danger: true })) && cancel.mutate(booking.id, { onSuccess: onClose })}>{t('cancelBooking')}</Button>}
            <Button size="sm" variant="secondary" loading={reissue.isPending} onClick={() => reissue.mutate(booking.id, { onSuccess: (r) => setCode(r.code) })}>{t('reissueCode')}</Button>
          </div>
          <ErrorBox error={reissue.error ?? cancel.error} />
          {booking.status === 'blocked' && <div className="alert alert-alarm">{booking.block_reason?.text ?? t('blocked')}</div>}
          <div className="row">
            <span className="muted">{t('common:camp')}:</span>
            <Select className="select" style={{ width: 'auto' }} value={campId ?? ''} onChange={(e) => setCampSel(Number(e.target.value))}>
              {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          {booking.sex === 'F' && <div className="muted">{t('femaleHint')}</div>}
          {options.isLoading && <Loading />}
          <ErrorBox error={options.error ?? assign.error} />
          {options.data?.length === 0 && <div className="alert">{t('noOptions')}</div>}
          {peekBed && <Bed3DInline bedId={peekBed.bed_id} date={booking.date_from} height={240} />}
          <div style={{ maxHeight: 240, overflow: 'auto' }}>
            <table className="table">
              <tbody>
                {options.data?.map((o, i) => (
                  <tr key={o.bed_id} onClick={() => setPeek(o.bed_id)} aria-selected={peekBed?.bed_id === o.bed_id} style={{ cursor: 'pointer', background: peekBed?.bed_id === o.bed_id ? 'var(--c-yellow-soft)' : undefined }}>
                    <td><b>{o.bed_code}</b> {(o.is_default ?? i === 0) && <Badge tone="yellow">{t('best')}</Badge>}{o.warnings?.map((w, j) => <div key={j} style={{ color: 'var(--c-orange)', fontSize: 12 }}>{w.rule_code ? `${w.rule_code}: ` : ''}{w.text}</div>)}</td>
                    <td>{o.building_code} · {o.room_code}</td>
                    <td>{o.score}</td>
                    <td><Button size="sm" loading={assign.isPending} onClick={(e) => { e.stopPropagation(); assign.mutate({ id: booking.id, bed_id: o.bed_id, camp: campId }, { onSuccess: onClose }) }}>{t('assign')}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={code !== null} onClose={() => setCode(null)} title={t('newCode')} footer={<Button onClick={() => setCode(null)}>{t('common:close')}</Button>}>
        <div style={{ fontSize: 48, letterSpacing: 8, fontWeight: 300, textAlign: 'center' }}>{code}</div>
        <div className="alert">{t('codeOnce')}</div>
      </Modal>
    </Modal>
  )
}
