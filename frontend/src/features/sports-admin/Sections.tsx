import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, ErrorBox, Field, Loading, Modal, PageHeader, Select } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { useDeleteResource, useResource, useSaveResource, type ActivityType, type Section, type SportObject } from './api'
import { MAX_TEAM_SIZE, MAX_TEAMS, teamsCheck } from './layoutEdit'
import { EXAMPLE_TEAMS, exampleTeamSize, SchemePreview3D } from './SchemePreview3D'

type Draft = {
  id?: number; name: string; sport_object: number | null; activity_type: number | null; instructor: number | null; instructor_name: string
  capacity_override: number | null; cancel_window_minutes: number | null
  /** SP21: field with teams - the section sets teams x players. */
  teams_count: number | null; team_size: number | null
}
const blank: Draft = { name: '', sport_object: null, activity_type: null, instructor: null, instructor_name: '', capacity_override: null, cancel_window_minutes: null, teams_count: null, team_size: null }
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
  const objectOf = (id: number | null) => objects.data?.find((o) => o.id === id) ?? null
  const field = draft ? objectOf(draft.sport_object) : null
  const isTeams = field?.layout_template === 'teams'
  const check = isTeams && draft ? teamsCheck(draft.teams_count, draft.team_size, field.capacity) : null
  const pickObject = (id: number | null) => {
    if (!draft) return
    const o = objectOf(id)
    // a field with teams: start from 2 teams that fit the field (SP21); the admin changes it here
    const teams = o?.layout_template === 'teams' ? { teams_count: draft.teams_count ?? EXAMPLE_TEAMS, team_size: draft.team_size ?? exampleTeamSize(o.capacity) } : { teams_count: null, team_size: null }
    setDraft({ ...draft, sport_object: id, ...teams })
  }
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
              <td>{s.capacity ?? '—'}{s.teams_count && s.team_size ? <span className="muted"> · {t('sections.teamsShort', { teams: s.teams_count, size: s.team_size })}</span> : null}</td><td>{s.cancel_window_minutes ?? '—'}</td>
              <td className="row" style={{ justifyContent: 'flex-end' }}>
                <Button variant="secondary" size="sm" onClick={() => setDraft({ id: s.id, name: s.name, sport_object: s.sport_object, activity_type: s.activity_type, instructor: s.instructor, instructor_name: s.instructor_name, capacity_override: s.capacity_override, cancel_window_minutes: s.cancel_window_minutes, teams_count: s.teams_count ?? null, team_size: s.team_size ?? null })}>{t('edit')}</Button>
                <Button variant="ghost" size="sm" onClick={async () => (await confirmDialog({ title: `${t('delete')} «${s.name}»?`, text: t('confirmDelete'), ok: t('delete'), danger: true })) && del.mutate(s.id)}>{t('delete')}</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <Modal open={!!draft} onClose={close} title={draft?.id ? t('sections.edit') : t('sections.new')}
        footer={<><Button variant="secondary" onClick={close}>{t('cancel')}</Button><Button loading={save.isPending} disabled={!draft?.name || !draft.sport_object || !draft.activity_type || (isTeams && !check?.ok)} onClick={() => draft && save.mutate({ id: draft.id, body: { name: draft.name, sport_object: draft.sport_object!, activity_type: draft.activity_type!, instructor: draft.instructor, instructor_name: draft.instructor_name, capacity_override: isTeams ? null : draft.capacity_override, cancel_window_minutes: draft.cancel_window_minutes, teams_count: isTeams ? draft.teams_count : null, team_size: isTeams ? draft.team_size : null } }, { onSuccess: close })}>{t('save')}</Button></>}>
        {draft && (
          <div className="col" style={{ gap: 12 }}>
            <Field label={t('sections.name')}><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label={t('sections.object')}>
              <Select className="select" value={draft.sport_object ?? ''} onChange={(e) => pickObject(numOrNull(e.target.value))}>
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
            {isTeams && field && check ? (
              <div className="sheet-section">
                <div className="row">
                  <Field label={t('sections.teams')}><input className="input" type="number" min={1} max={MAX_TEAMS} value={draft.teams_count ?? ''} onChange={(e) => setDraft({ ...draft, teams_count: numOrNull(e.target.value) })} /></Field>
                  <Field label={t('sections.teamSize')}><input className="input" type="number" min={1} max={MAX_TEAM_SIZE} value={draft.team_size ?? ''} onChange={(e) => setDraft({ ...draft, team_size: numOrNull(e.target.value) })} /></Field>
                </div>
                <div className={check.ok ? 'muted' : 'alert'}>
                  {check.reason === 'range' ? `SP21: ${t('sections.teamsRange', { teams: MAX_TEAMS, size: MAX_TEAM_SIZE })}`
                    : check.reason === 'field' ? `SP21: ${t('sections.teamsOverField', { total: check.total, capacity: field.capacity })}`
                      : t('sections.teamsTotal', { total: check.total, capacity: field.capacity })}
                </div>
                <div className="sheet-section-title">{t('sections.preview3d')}</div>
                {check.ok && <SchemePreview3D template="teams" layout={field.layout} capacity={check.total} teams={draft.teams_count!} size={draft.team_size!} />}
                <div className="muted" style={{ fontSize: 13 }}>{t('sections.teamsHint')}</div>
              </div>
            ) : (
              <>
                <Field label={t('sections.capacityOverride')}><input className="input" type="number" min={1} value={draft.capacity_override ?? ''} onChange={(e) => setDraft({ ...draft, capacity_override: numOrNull(e.target.value) })} /></Field>
                {field && (
                  <div className="sheet-section">
                    <div className="sheet-section-title">{t('sections.preview3dHall')}</div>
                    <SchemePreview3D template={field.layout_template} layout={field.layout} capacity={draft.capacity_override || field.capacity} />
                  </div>
                )}
              </>
            )}
            <Field label={t('sections.cancelOverride')}><input className="input" type="number" min={0} value={draft.cancel_window_minutes ?? ''} onChange={(e) => setDraft({ ...draft, cancel_window_minutes: numOrNull(e.target.value) })} /></Field>
            <ErrorBox error={save.error} />
          </div>
        )}
      </Modal>
    </>
  )
}
