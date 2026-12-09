import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Loading, Modal, PageHeader } from '@/brand/components'
import { useCamps } from '@/features/structure/api'
import { BOOKING_STATUSES, useRefreshBlocking, useAssignGroup, useBooking, useBookings, useShortage, type Booking } from './api'
import { BookingModal } from './BookingModal'
import { canGroup, shortageSummary, todayIso } from './helpers'

/** 2026-12-08 -> 08.12.2026 */
const dm = (iso: string) => iso.split('-').reverse().join('.')

export default function GuestsPage() {
  const { t } = useTranslation('guests')
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState('')
  const [date, setDate] = useState('')
  const [org, setOrg] = useState('')
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [groupOpen, setGroupOpen] = useState(false)
  const [groupCamp, setGroupCamp] = useState<number | undefined>()
  const camps = useCamps()
  const list = useBookings({ status, date, organization: org })
  const shortage = useShortage(todayIso(), todayIso(30))
  const group = useAssignGroup()
  const refresh = useRefreshBlocking()

  const bookingId = Number(params.get('booking')) || undefined
  const fromList = list.data?.find((b) => b.id === bookingId)
  const single = useBooking(bookingId && !fromList ? bookingId : undefined)
  const open = fromList ?? single.data ?? null
  const closeBooking = () => {
    params.delete('booking')
    setParams(params, { replace: true })
    setCreating(false)
  }

  const chosen = (list.data ?? []).filter((b) => selected.includes(b.id))
  const sum = shortageSummary(shortage.data ?? [])
  const toggle = (b: Booking) => setSelected((s) => (s.includes(b.id) ? s.filter((x) => x !== b.id) : [...s, b.id]))

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <div className="row">
            <Button variant="secondary" title={t('refreshHint')} loading={refresh.isPending} onClick={() => refresh.mutate(undefined)}>{t('refreshBlocking')}</Button>
            <Button variant="secondary" title={canGroup(chosen) ? undefined : t('groupDisabledHint')} disabled={!canGroup(chosen)} onClick={() => setGroupOpen(true)}>{t('groupAssign')}</Button>
            <Button onClick={() => setCreating(true)}>{t('newBooking')}</Button>
          </div>
        }
      />
      {sum.max > 0 && (
        <div className="alert alert-alarm" style={{ marginBottom: 16 }}>
          <b>{t('shortage', { n: sum.max })}</b> {sum.dates.slice(0, 8).join(', ')}
          {sum.dates.length > 8 ? '…' : ''}
          {sum.femaleShort && <div>{t('femaleShortage')}</div>}
        </div>
      )}
      <Card className="" >
        <div className="row wrap" style={{ alignItems: 'flex-end' }}>
          <Field label={t('status')}>
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t('common:all')}</option>
              {BOOKING_STATUSES.map((s) => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}
            </select>
          </Field>
          <Field label={t('onDate')}><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label={t('organization')}><input className="input" value={org} onChange={(e) => setOrg(e.target.value)} /></Field>
        </div>
      </Card>
      <div style={{ height: 16 }} />
      {refresh.data && <div className="alert alert-norm" style={{ marginBottom: 8 }}>{t('refreshResult', { blocked: refresh.data.blocked, unblocked: refresh.data.unblocked })}</div>}
      <ErrorBox error={list.error ?? group.error ?? refresh.error} />
      {list.isLoading && <Loading />}
      {list.data?.length === 0 && <EmptyState>{t('common:empty')}</EmptyState>}
      {list.data && list.data.length > 0 && (
        <Card>
          <table className="table">
            <thead>
              <tr><th /><th>{t('externalId')}</th><th>{t('fullName')}</th><th>{t('organization')}</th><th>{t('dates')}</th><th>{t('status')}</th><th>{t('bed')}</th><th /></tr>
            </thead>
            <tbody>
              {list.data.map((b) => (
                <tr key={b.id}>
                  <td><input type="checkbox" checked={selected.includes(b.id)} onChange={() => toggle(b)} aria-label={b.external_id} /></td>
                  <td>{b.external_id}</td>
                  <td>{b.full_name} <span className="muted">{b.sex}</span></td>
                  <td>{b.organization}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{dm(b.date_from)} → {dm(b.date_to)}</td>
                  <td>
                    <Badge tone={b.status === 'assigned' ? 'norm' : b.status === 'blocked' ? 'alarm' : b.status === 'pending' ? 'yellow' : undefined}>{t(`statuses.${b.status}`)}</Badge>
                    {b.status === 'blocked' && b.block_reason?.text && <div className="text-alarm" style={{ fontSize: 12 }}>{b.block_reason.text}</div>}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{b.stay?.bed?.code ?? '—'}</td>
                  <td><Button size="sm" variant="secondary" onClick={() => setParams({ booking: String(b.id) })}>{t('open')}</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {(open || creating) && <BookingModal key={open?.id ?? 'new'} booking={creating ? null : open} onClose={closeBooking} />}
      <Modal
        open={groupOpen}
        onClose={() => setGroupOpen(false)}
        title={t('groupAssign')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setGroupOpen(false)}>{t('common:cancel')}</Button>
            <Button
              loading={group.isPending}
              disabled={!(groupCamp ?? camps.data?.[0]?.id)}
              onClick={() => group.mutate({ booking_ids: chosen.map((b) => b.id), camp: (groupCamp ?? camps.data?.[0]?.id) as number }, { onSuccess: () => { setGroupOpen(false); setSelected([]) } })}
            >
              {t('assign')}
            </Button>
          </>
        }
      >
        <p>{t('groupHint', { n: chosen.length, org: chosen[0]?.organization })}</p>
        <Field label={t('common:camp')}>
          <select className="select" value={groupCamp ?? camps.data?.[0]?.id ?? ''} onChange={(e) => setGroupCamp(Number(e.target.value))}>
            {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <ErrorBox error={group.error} />
      </Modal>
    </>
  )
}
