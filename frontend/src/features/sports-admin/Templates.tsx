import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, EmptyState, ErrorBox, Field, Loading, Modal, PageHeader, Select } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { weekdayName } from '../sports-worker/format'
import { WEEKDAYS } from '../sports-worker/helpers'
import { useDeleteResource, useGenerate, useResource, useSaveResource, type ScheduleTemplate, type Section } from './api'

type Draft = { id?: number; section: number | null; weekday: number; start: string; end: string }

export default function Templates() {
  const { t, i18n } = useTranslation('sportsAdmin')
  const sections = useResource<Section>('sections')
  const [sectionId, setSectionId] = useState<number | null>(null)
  const list = useResource<ScheduleTemplate>('schedule-templates', sectionId ? { section: sectionId } : undefined)
  const save = useSaveResource<ScheduleTemplate>('schedule-templates')
  const del = useDeleteResource('schedule-templates')
  const gen = useGenerate()
  const [draft, setDraft] = useState<Draft | null>(null)
  if (sections.isLoading) return <Loading />
  const close = () => { setDraft(null); save.reset() }
  const shown = (list.data ?? []).filter((x) => !sectionId || x.section === sectionId)
  return (
    <>
      <PageHeader
        title={t('templates.title')}
        actions={
          <>
            <Button variant="accent" disabled={!sectionId} loading={gen.isPending} onClick={() => sectionId && gen.mutate(sectionId)}>{t('templates.generate')}</Button>
            <Button disabled={!sectionId} onClick={() => setDraft({ section: sectionId, weekday: 0, start: '18:00', end: '19:00' })}>{t('add')}</Button>
          </>
        }
      />
      <div className="toolbar">
        <Field label={t('templates.section')}>
          <Select className="select" style={{ minWidth: 320 }} value={sectionId ?? ''} onChange={(e) => setSectionId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t('templates.pickSection')}</option>
            {sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      </div>
      {!sectionId && <EmptyState>{t('templates.pickSectionHint')}</EmptyState>}
      {gen.isSuccess && <div className="alert alert-norm" style={{ marginBottom: 12 }}>{t('templates.generated')}</div>}
      <ErrorBox error={list.error ?? gen.error ?? del.error} />
      {!!sectionId && <div className="card" style={{ padding: '8px 16px' }}><table className="table">
        <thead><tr><th>{t('templates.weekday')}</th><th>{t('templates.start')}</th><th>{t('templates.end')}</th><th /></tr></thead>
        <tbody>
          {shown.map((x) => (
            <tr key={x.id}>
              <td>{weekdayName(x.weekday, i18n.language)}</td><td>{x.start.slice(0, 5)}</td><td>{x.end.slice(0, 5)}</td>
              <td className="row" style={{ justifyContent: 'flex-end' }}>
                <Button variant="secondary" size="sm" onClick={() => setDraft({ id: x.id, section: x.section, weekday: x.weekday, start: x.start.slice(0, 5), end: x.end.slice(0, 5) })}>{t('edit')}</Button>
                <Button variant="ghost" size="sm" onClick={async () => (await confirmDialog({ title: `${t('delete')}?`, text: t('confirmDelete'), ok: t('delete'), danger: true })) && del.mutate(x.id)}>{t('delete')}</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>}
      <Modal open={!!draft} onClose={close} title={t('templates.edit')}
        footer={<><Button variant="secondary" onClick={close}>{t('cancel')}</Button><Button loading={save.isPending} disabled={!draft?.section || !draft.start || !draft.end || draft.end <= draft.start} onClick={() => draft && save.mutate({ id: draft.id, body: { section: draft.section!, weekday: draft.weekday, start: draft.start, end: draft.end } }, { onSuccess: close })}>{t('save')}</Button></>}>
        {draft && (
          <div className="col" style={{ gap: 12 }}>
            <Field label={t('templates.weekday')}>
              <Select className="select" value={draft.weekday} onChange={(e) => setDraft({ ...draft, weekday: Number(e.target.value) })}>
                {WEEKDAYS.map((d) => <option key={d} value={d}>{weekdayName(d, i18n.language)}</option>)}
              </Select>
            </Field>
            <div className="row">
              <Field label={t('templates.start')}><input className="input" type="time" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} /></Field>
              <Field label={t('templates.end')}><input className="input" type="time" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} /></Field>
            </div>
            <ErrorBox error={save.error} />
          </div>
        )}
      </Modal>
    </>
  )
}
