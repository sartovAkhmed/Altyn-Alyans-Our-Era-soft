import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, DateInput, EmptyState, ErrorBox, Field, Loading, Modal, PageHeader, Select } from '@/brand/components'
import { useCamps } from '@/features/structure/api'
import { BOOKING_STATUSES, useRefreshBlocking, useAssignGroup, useBooking, useBookings, useShortage, type Booking } from './api'
import { BookingModal } from './BookingModal'
import { BedChip, Who } from '@/features/housing-shared'
import { canGroup, shortageSummary, todayIso } from './helpers'

/** 2026-12-08 -> 08.12.2026 */
const dm = (iso: string) => iso.split('-').reverse().join('.')
const DAY = 86_400_000
const dayNo = (iso: string) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY)

/** Stay on a 5-week ruler: a week back, four ahead; the accent tick is today. */
function SpanBar({ from, to, status }: { from: string; to: string; status: string }) {
  const start = dayNo(todayIso()) - 7
  const len = 35
  const a = Math.max(0, dayNo(from) - start)
  const b = Math.min(len, dayNo(to) - start)
  return (
    <div className="span">
      <span className="span-dates">{dm(from).slice(0, 5)} → {dm(to)}</span>
      <span className="span-track" aria-hidden>
        {b > a && <i className={status} style={{ left: `${(a / len) * 100}%`, width: `${((b - a) / len) * 100}%` }} />}
        <em style={{ left: `${(7 / len) * 100}%` }} />
      </span>
    </div>
  )
}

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
  const all = useBookings({ date, organization: org })
  const list = { ...all, data: all.data?.filter((b) => !status || b.status === status) }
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
      <div className="counters" role="group" aria-label={t('status')}>
        {(['', ...BOOKING_STATUSES] as string[]).map((k) => {
          const n = (all.data ?? []).filter((b) => !k || b.status === k).length
          return (
            <button key={k || 'all'} type="button" aria-pressed={status === k} className={`counter ${status === k ? 'on' : ''} ${k === 'blocked' && n > 0 ? 'alarm' : ''}`} onClick={() => setStatus(k)}>
              <b>{all.data ? n : '—'}</b>
              <span>{k && <i style={{ background: k === 'assigned' ? 'var(--c-norm)' : k === 'blocked' ? 'var(--c-alarm)' : k === 'pending' ? 'var(--c-primary)' : undefined }} />}{k ? t(`statuses.${k}`) : t('allBookings')}</span>
            </button>
          )
        })}
      </div>
      <div className="toolbar">
        <Field label={t('onDate')}><DateInput value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={t('organization')}><input className="input" value={org} onChange={(e) => setOrg(e.target.value)} /></Field>
      </div>
      {refresh.data && <div className="alert alert-norm" style={{ marginBottom: 8 }}>{t('refreshResult', { blocked: refresh.data.blocked, unblocked: refresh.data.unblocked })}</div>}
      <ErrorBox error={list.error ?? group.error ?? refresh.error} />
      {list.isLoading && <Loading />}
      {list.data?.length === 0 && <EmptyState>{t('common:empty')}</EmptyState>}
      {list.data && list.data.length > 0 && (
        <Card>
          <table className="table">
            <thead>
              <tr><th /><th>{t('fullName')}</th><th>{t('dates')}</th><th>{t('status')}</th><th>{t('bed')}</th><th /></tr>
            </thead>
            <tbody>
              {list.data.map((b) => (
                <tr key={b.id}>
                  <td><input type="checkbox" checked={selected.includes(b.id)} onChange={() => toggle(b)} aria-label={b.external_id} /></td>
                  <td><Who guest name={b.full_name} sex={b.sex} sub={<><b>{b.external_id}</b> · {b.organization}</>} /></td>
                  <td><SpanBar from={b.date_from} to={b.date_to} status={b.status} /></td>
                  <td>
                    <Badge tone={b.status === 'assigned' ? 'norm' : b.status === 'blocked' ? 'alarm' : b.status === 'pending' ? 'primary' : undefined}>{t(`statuses.${b.status}`)}</Badge>
                    {b.status === 'blocked' && b.block_reason?.text && <div className="text-alarm" style={{ fontSize: 12 }}>{b.block_reason.text}</div>}
                  </td>
                  <td><BedChip code={b.stay?.bed?.code} personKey={`guest:${b.id}`} /></td>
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
          <Select className="select" value={groupCamp ?? camps.data?.[0]?.id ?? ''} onChange={(e) => setGroupCamp(Number(e.target.value))}>
            {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <ErrorBox error={group.error} />
      </Modal>
    </>
  )
}
