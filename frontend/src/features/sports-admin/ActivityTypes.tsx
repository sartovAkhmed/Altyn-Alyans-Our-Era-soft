import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, ErrorBox, Field, Loading, Modal, PageHeader, Toggle } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { useDeleteResource, useResource, useSaveResource, type ActivityType } from './api'

type Draft = { id?: number; name: string; requires_booking: boolean; has_instructor: boolean; cancel_window_minutes: number }
const blank: Draft = { name: '', requires_booking: true, has_instructor: false, cancel_window_minutes: 60 }

export default function ActivityTypes() {
  const { t } = useTranslation('sportsAdmin')
  const q = useResource<ActivityType>('activity-types')
  const save = useSaveResource<ActivityType>('activity-types')
  const del = useDeleteResource('activity-types')
  const [draft, setDraft] = useState<Draft | null>(null)
  if (q.isLoading) return <Loading />
  const close = () => { setDraft(null); save.reset() }
  return (
    <>
      <PageHeader title={t('types.title')} actions={<Button onClick={() => setDraft(blank)}>{t('add')}</Button>} />
      <ErrorBox error={q.error ?? del.error} />
      <div className="card" style={{ padding: '8px 16px' }}><table className="table">
        <thead><tr><th>{t('types.name')}</th><th>{t('types.requiresBooking')}</th><th>{t('types.hasInstructor')}</th><th>{t('types.cancelWindow')}</th><th /></tr></thead>
        <tbody>
          {q.data?.map((x) => (
            <tr key={x.id}>
              <td>{x.name}</td>
              <td>{x.requires_booking ? <Badge tone="norm">{t('yes')}</Badge> : <Badge>{t('no')}</Badge>}</td>
              <td>{x.has_instructor ? <Badge tone="norm">{t('yes')}</Badge> : <Badge>{t('no')}</Badge>}</td>
              <td>{x.cancel_window_minutes}</td>
              <td className="row" style={{ justifyContent: 'flex-end' }}>
                <Button variant="secondary" size="sm" onClick={() => setDraft({ ...x })}>{t('edit')}</Button>
                <Button variant="ghost" size="sm" onClick={async () => (await confirmDialog({ title: `${t('delete')} «${x.name}»?`, text: t('confirmDelete'), ok: t('delete'), danger: true })) && del.mutate(x.id)}>{t('delete')}</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <Modal open={!!draft} onClose={close} title={draft?.id ? t('types.edit') : t('types.new')}
        footer={<><Button variant="secondary" onClick={close}>{t('cancel')}</Button><Button loading={save.isPending} disabled={!draft?.name} onClick={() => draft && save.mutate({ id: draft.id, body: { name: draft.name, requires_booking: draft.requires_booking, has_instructor: draft.has_instructor, cancel_window_minutes: draft.cancel_window_minutes } }, { onSuccess: close })}>{t('save')}</Button></>}>
        {draft && (
          <div className="col" style={{ gap: 12 }}>
            <Field label={t('types.name')}><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Toggle checked={draft.requires_booking} onChange={(v) => setDraft({ ...draft, requires_booking: v })} label={t('types.requiresBooking')} />
            <Toggle checked={draft.has_instructor} onChange={(v) => setDraft({ ...draft, has_instructor: v })} label={t('types.hasInstructor')} />
            <Field label={t('types.cancelWindow')}><input className="input" type="number" min={0} value={draft.cancel_window_minutes} onChange={(e) => setDraft({ ...draft, cancel_window_minutes: Number(e.target.value) })} /></Field>
            <ErrorBox error={save.error} />
          </div>
        )}
      </Modal>
    </>
  )
}
