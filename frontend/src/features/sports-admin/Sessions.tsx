import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, EmptyState, ErrorBox, Field, Loading, Modal, PageHeader, Select } from '@/brand/components'
import { addDays, formatDateTime, isoToLocalInput, localInputToIso, todayKey } from '../sports-worker/format'
import { useAdminCancelBooking, usePatchSession, useResource, useRoster, type AdminSession, type Section } from './api'
import { SessionLayoutPanel } from './SessionLayoutPanel'

type Edit = { session: AdminSession; capacity: number; starts: string; ends: string }

export default function Sessions() {
  const { t, i18n } = useTranslation('sportsAdmin')
  const sections = useResource<Section>('sections')
  const [sectionId, setSectionId] = useState<number | null>(null)
  const from = useMemo(() => todayKey(), [])
  const list = useResource<AdminSession>('sessions', sectionId ? { section: sectionId, from, to: addDays(from, 28) } : undefined, !!sectionId)
  const patch = usePatchSession()
  const [edit, setEdit] = useState<Edit | null>(null)
  const [affected, setAffected] = useState<{ id: number; user: number; seat_code: string }[] | null>(null)
  const [rosterId, setRosterId] = useState<number | null>(null)
  const [layoutId, setLayoutId] = useState<number | null>(null)

  if (sections.isLoading) return <Loading />
  const closeEdit = () => { setEdit(null); patch.reset() }
  const apply = () => {
    if (!edit) return
    const body: { capacity?: number; starts_at?: string; ends_at?: string } = {}
    if (edit.capacity !== edit.session.capacity) body.capacity = edit.capacity
    if (edit.starts !== isoToLocalInput(edit.session.starts_at)) body.starts_at = localInputToIso(edit.starts)
    if (edit.ends !== isoToLocalInput(edit.session.ends_at)) body.ends_at = localInputToIso(edit.ends)
    patch.mutate({ id: edit.session.id, body }, { onSuccess: (r) => { setEdit(null); setAffected(r.affected ?? []) } })
  }
  return (
    <>
      <PageHeader title={t('sessions.title')} />
      <div className="toolbar">
        <Field label={t('templates.section')}>
          <Select className="select" style={{ minWidth: 320 }} value={sectionId ?? ''} onChange={(e) => setSectionId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t('templates.pickSection')}</option>
            {sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      </div>
      {!sectionId && <EmptyState>{t('templates.pickSectionHint')}</EmptyState>}
      <ErrorBox error={list.error} />
      {list.isLoading && sectionId && <Loading />}
      {!!sectionId && <div className="card" style={{ padding: '8px 16px' }}><table className="table">
        <thead><tr><th>{t('sessions.when')}</th><th>{t('sessions.occupancy')}</th><th /></tr></thead>
        <tbody>
          {list.data?.map((s) => (
            <tr key={s.id}>
              <td>{formatDateTime(s.starts_at, i18n.language)} – {formatDateTime(s.ends_at, i18n.language).split(' ').pop()}</td>
              <td><Badge tone={s.booked >= s.capacity ? 'alarm' : s.booked > 0 ? 'primary' : undefined}>{s.booked} / {s.capacity}</Badge></td>
              <td className="row" style={{ justifyContent: 'flex-end' }}>
                <Button variant="secondary" size="sm" onClick={() => setRosterId(s.id)}>{t('sessions.roster')}</Button>
                <Button variant="secondary" size="sm" onClick={() => setLayoutId(s.id)}>{t('sessions.layout')}</Button>
                <Button variant="secondary" size="sm" onClick={() => setEdit({ session: s, capacity: s.capacity, starts: isoToLocalInput(s.starts_at), ends: isoToLocalInput(s.ends_at) })}>{t('edit')}</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>}

      <Modal open={!!edit} onClose={closeEdit} title={t('sessions.edit')}
        footer={<><Button variant="secondary" onClick={closeEdit}>{t('cancel')}</Button><Button loading={patch.isPending} onClick={apply}>{t('save')}</Button></>}>
        {edit && (
          <div className="col" style={{ gap: 12 }}>
            <Field label={t('sessions.capacity')}><input className="input" type="number" min={0} value={edit.capacity} onChange={(e) => setEdit({ ...edit, capacity: Number(e.target.value) })} /></Field>
            {edit.capacity < edit.session.booked && <div className="alert">SP15: {t('sessions.sp15', { booked: edit.session.booked })}</div>}
            <div className="row">
              <Field label={t('sessions.starts')}><input className="input" type="datetime-local" value={edit.starts} onChange={(e) => setEdit({ ...edit, starts: e.target.value })} /></Field>
              <Field label={t('sessions.ends')}><input className="input" type="datetime-local" value={edit.ends} onChange={(e) => setEdit({ ...edit, ends: e.target.value })} /></Field>
            </div>
            <ErrorBox error={patch.error} />
          </div>
        )}
      </Modal>

      <Modal open={!!affected} onClose={() => setAffected(null)} title={t('sessions.affectedTitle')} footer={<Button onClick={() => setAffected(null)}>{t('close')}</Button>}>
        {affected?.length === 0 && <div>{t('sessions.noAffected')}</div>}
        {!!affected?.length && (
          <>
            <div className="alert" style={{ marginBottom: 8 }}>SP15: {t('sessions.affectedText', { count: affected.length })}</div>
            <ul>{affected.map((a) => <li key={a.id}>{t('sessions.affectedItem', { id: a.user, seat: a.seat_code || '—' })}</li>)}</ul>
          </>
        )}
      </Modal>

      {rosterId !== null && <RosterModal sessionId={rosterId} onClose={() => setRosterId(null)} />}
      <Modal wide open={layoutId !== null} onClose={() => setLayoutId(null)} title={t('sessions.layoutTitle')} footer={<Button onClick={() => setLayoutId(null)}>{t('close')}</Button>}>
        {layoutId !== null && <SessionLayoutPanel sessionId={layoutId} />}
      </Modal>
    </>
  )
}

function RosterModal({ sessionId, onClose }: { sessionId: number; onClose: () => void }) {
  const { t } = useTranslation('sportsAdmin')
  const roster = useRoster(sessionId)
  const cancel = useAdminCancelBooking()
  const [target, setTarget] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  return (
    <Modal wide open onClose={onClose} title={t('sessions.roster')} footer={<Button onClick={onClose}>{t('close')}</Button>}>
      {roster.isLoading && <Loading />}
      <ErrorBox error={roster.error ?? cancel.error} />
      {roster.data && (
        <div className="col" style={{ gap: 16 }}>
          <div>
            <h3>{t('sessions.booked')} ({roster.data.bookings.length})</h3>
            <table className="table">
              <tbody>
                {roster.data.bookings.map((b) => (
                  <tr key={b.id}>
                    <td>{b.full_name}</td><td>{b.room_code}</td>
                    <td style={{ textAlign: 'right' }}>
                      {target === b.id ? (
                        <div className="col">
                          <input className="input" placeholder={t('sessions.reasonPh')} value={reason} onChange={(e) => setReason(e.target.value)} />
                          <div className="row">
                            <Button variant="secondary" size="sm" onClick={() => setTarget(null)}>{t('cancel')}</Button>
                            <Button variant="danger" size="sm" disabled={!reason.trim()} loading={cancel.isPending} onClick={() => cancel.mutate({ id: b.id, reason: reason.trim() }, { onSuccess: () => { setTarget(null); setReason('') } })}>{t('sessions.cancelBooking')}</Button>
                          </div>
                        </div>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => { setTarget(b.id); setReason('') }}>{t('sessions.cancelBooking')}</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="muted" style={{ marginTop: 4 }}>SP9: {t('sessions.sp9')}</div>
          </div>
          <div>
            <h3>{t('sessions.interested')} ({roster.data.interested.length})</h3>
            {roster.data.interested.length === 0 && <div className="muted">{t('empty')}</div>}
            <ul style={{ margin: 0 }}>{roster.data.interested.map((i, idx) => <li key={idx}>{i.full_name}{i.room_code ? ` · ${i.room_code}` : ''}</li>)}</ul>
          </div>
        </div>
      )}
    </Modal>
  )
}
