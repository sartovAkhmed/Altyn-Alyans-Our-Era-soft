import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, ErrorBox, Field, Loading, Modal, PageHeader, Select } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { useDeleteResource, useResource, useSaveResource, type ActivityType, type Section, type SportObject } from './api'

type Draft = { id?: number; name: string; sport_object: number | null; activity_type: number | null; instructor: number | null; instructor_name: string; capacity_override: number | null; cancel_window_minutes: number | null }
const blank: Draft = { name: '', sport_object: null, activity_type: null, instructor: null, instructor_name: '', capacity_override: null, cancel_window_minutes: null }
const numOrNull = (v: string) => (v === '' ? null : Number(v))

export default function Sections() {
  const { t } = useTranslation('sportsAdmin')
  const q = useResource<Section>('sections')
  const objects = useResource<SportObject>('sport-objects')
  const types = useResource<ActivityType>('activity-types')
    const instructors = useResource<{ id: number; full_name: string }>('users', { role: 'instructor' })
  const save = useSaveResource<Section>('sections')
  const del = useDeleteResource('sections')
  const [draft, setDraft] = useState<Draft | null>(null)
  if (q.isLoading) return <Loading />
  const close = () => { setDraft(null); save.reset() }
  const nameOf = <T extends { id: number; name?: string; full_name?: string }>(list: T[] | undefined, id: number | null) => { const x = list?.find((i) => i.id === id); return x ? (x.name ?? x.full_name) : '—' }
  return (
    <>
      <PageHeader title={t('sections.title')} actions={<Button onClick={() => setDraft(blank)}>{t('add')}</Button>} />
      <ErrorBox error={q.error ?? del.error} />
      <div className="card" style={{ padding: '8px 16px' }}><table className="table">
        <thead><tr><th>{t('sections.name')}</th><th>{t('sections.object')}</th><th>{t('sections.type')}</th><th>{t('sections.instructor')}</th><th>{t('sections.capacity')}</th><th>{t('types.cancelWindow')}</th><th /></tr></thead>
        <tbody>
          {q.data?.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td><td>{nameOf(objects.data, s.sport_object)}</td><td>{nameOf(types.data, s.activity_type)}</td><td>{instructors.data?.find((u) => u.id === s.instructor)?.full_name ?? (s.instructor_name || '—')}</td>
              <td>{s.capacity ?? '—'}</td><td>{s.cancel_window_minutes ?? '—'}</td>
              <td className="row" style={{ justifyContent: 'flex-end' }}>
                <Button variant="secondary" size="sm" onClick={() => setDraft({ id: s.id, name: s.name, sport_object: s.sport_object, activity_type: s.activity_type, instructor: s.instructor, instructor_name: s.instructor_name, capacity_override: s.capacity_override, cancel_window_minutes: s.cancel_window_minutes })}>{t('edit')}</Button>
                <Button variant="ghost" size="sm" onClick={async () => (await confirmDialog({ title: `${t('delete')} «${s.name}»?`, text: t('confirmDelete'), ok: t('delete'), danger: true })) && del.mutate(s.id)}>{t('delete')}</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <Modal open={!!draft} onClose={close} title={draft?.id ? t('sections.edit') : t('sections.new')}
        footer={<><Button variant="secondary" onClick={close}>{t('cancel')}</Button><Button loading={save.isPending} disabled={!draft?.name || !draft.sport_object || !draft.activity_type} onClick={() => draft && save.mutate({ id: draft.id, body: { name: draft.name, sport_object: draft.sport_object!, activity_type: draft.activity_type!, instructor: draft.instructor, instructor_name: draft.instructor_name, capacity_override: draft.capacity_override, cancel_window_minutes: draft.cancel_window_minutes } }, { onSuccess: close })}>{t('save')}</Button></>}>
        {draft && (
          <div className="col" style={{ gap: 12 }}>
            <Field label={t('sections.name')}><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label={t('sections.object')}>
              <Select className="select" value={draft.sport_object ?? ''} onChange={(e) => setDraft({ ...draft, sport_object: numOrNull(e.target.value) })}>
                <option value="">—</option>{objects.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </Field>
            <Field label={t('sections.type')}>
              <Select className="select" value={draft.activity_type ?? ''} onChange={(e) => setDraft({ ...draft, activity_type: numOrNull(e.target.value) })}>
                <option value="">—</option>{types.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </Field>
            <Field label={t('sections.instructor')}>
              <Select className="select" value={draft.instructor ?? ''} onChange={(e) => setDraft({ ...draft, instructor: e.target.value ? Number(e.target.value) : null })}>
                <option value="">—</option>{instructors.data?.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
              </Select>
            </Field>
            <Field label={t('sections.instructorName')}><input className="input" value={draft.instructor_name} onChange={(e) => setDraft({ ...draft, instructor_name: e.target.value })} /></Field>
            <Field label={t('sections.capacityOverride')}><input className="input" type="number" min={1} value={draft.capacity_override ?? ''} onChange={(e) => setDraft({ ...draft, capacity_override: numOrNull(e.target.value) })} /></Field>
            <Field label={t('sections.cancelOverride')}><input className="input" type="number" min={0} value={draft.cancel_window_minutes ?? ''} onChange={(e) => setDraft({ ...draft, cancel_window_minutes: numOrNull(e.target.value) })} /></Field>
            <ErrorBox error={save.error} />
          </div>
        )}
      </Modal>
    </>
  )
}
