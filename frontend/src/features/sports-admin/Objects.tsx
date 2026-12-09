import { Suspense, lazy, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/app/auth'
import { Button, EmptyState, ErrorBox, Field, Loading, Modal, PageHeader, Select } from '@/brand/components'
import { LayoutEditor } from './LayoutEditor'
import { seatCodes } from '../sports-worker/helpers'

const Arena3D = lazy(() => import('../sports-worker/Arena3D').then((m) => ({ default: m.Arena3D })))
const noop = () => {}
import { useDeleteResource, useResource, useSaveResource, type Camp, type SportObject } from './api'
import type { Layout, LayoutTemplate } from '../sports-worker/types'

const TEMPLATES: LayoutTemplate[] = ['cards', 'seats', 'teams', 'gym']
type Draft = { id?: number; name: string; camp: number | null; layout_template: LayoutTemplate; layout: Layout | null; capacity: number }

export default function Objects() {
  const { t } = useTranslation('sportsAdmin')
  const { me } = useAuth()
  const objects = useResource<SportObject>('sport-objects')
  const camps = useResource<Camp>('camps')
  const save = useSaveResource<SportObject>('sport-objects')
  const del = useDeleteResource('sport-objects')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [original, setOriginal] = useState<LayoutTemplate | null>(null)

  const blank = (): Draft => ({ name: '', camp: me?.camp ?? null, layout_template: 'cards', layout: null, capacity: 10 })
  const campName = (id: number) => camps.data?.find((c) => c.id === id)?.name ?? id

  if (objects.isLoading) return <Loading />
  return (
    <>
      <PageHeader title={t('objects.title')} actions={<Button onClick={() => { setOriginal(null); setDraft(blank()) }}>{t('add')}</Button>} />
      <ErrorBox error={objects.error ?? del.error} />
      {objects.data?.length === 0 && <EmptyState>{t('empty')}</EmptyState>}
      <div className="card" style={{ padding: '8px 16px' }}><table className="table">
        <thead><tr><th>{t('objects.name')}</th><th>{t('camp')}</th><th>{t('objects.template')}</th><th>{t('objects.capacity')}</th><th /></tr></thead>
        <tbody>
          {objects.data?.map((o) => (
            <tr key={o.id}>
              <td>{o.name}</td><td>{campName(o.camp)}</td><td>{t(`templates.${o.layout_template}`)}</td><td>{o.capacity}</td>
              <td className="row" style={{ justifyContent: 'flex-end' }}>
                <Button variant="secondary" size="sm" onClick={() => { setOriginal(o.layout_template); setDraft({ id: o.id, name: o.name, camp: o.camp, layout_template: o.layout_template, layout: o.layout, capacity: o.capacity }) }}>{t('edit')}</Button>
                <Button variant="ghost" size="sm" onClick={() => window.confirm(t('confirmDelete')) && del.mutate(o.id)}>{t('delete')}</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <Modal
        wide
        open={!!draft}
        onClose={() => { setDraft(null); save.reset() }}
        title={draft?.id ? t('objects.edit') : t('objects.new')}
        footer={
          <>
            <Button variant="secondary" onClick={() => { setDraft(null); save.reset() }}>{t('cancel')}</Button>
            <Button loading={save.isPending} disabled={!draft?.name || !draft.camp || !draft.capacity} onClick={() => draft && save.mutate({ id: draft.id, body: { name: draft.name, camp: draft.camp!, layout_template: draft.layout_template, layout: draft.layout, capacity: draft.capacity } }, { onSuccess: () => setDraft(null) })}>{t('save')}</Button>
          </>
        }
      >
        {draft && (
          <div className="col" style={{ gap: 12 }}>
            <Field label={t('objects.name')}><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
            <Field label={t('camp')}>
              <Select className="select" value={draft.camp ?? ''} onChange={(e) => setDraft({ ...draft, camp: Number(e.target.value) || null })}>
                <option value="">—</option>
                {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label={t('objects.template')}>
              <Select className="select" value={draft.layout_template} onChange={(e) => setDraft({ ...draft, layout_template: e.target.value as LayoutTemplate, layout: null, capacity: 0 })}>
                {TEMPLATES.map((x) => <option key={x} value={x}>{t(`templates.${x}`)}</option>)}
              </Select>
            </Field>
            {original && original !== draft.layout_template && <div className="alert">SP16: {t('objects.sp16')}</div>}
            <LayoutEditor template={draft.layout_template} layout={draft.layout} capacity={draft.capacity} onChange={(layout, capacity) => setDraft({ ...draft, layout, capacity })} />
            {draft.layout_template === 'teams' && seatCodes('teams', draft.layout).length > 0 && (
              <div className="sheet-section">
                <div className="sheet-section-title">{t('objects.preview3d')}</div>
                <Suspense fallback={<Loading />}>
                  <Arena3D objectName={draft.name} seats={seatCodes('teams', draft.layout)} taken={[]} mine={null} value={null} onChange={noop} />
                </Suspense>
                <div className="muted" style={{ fontSize: 13 }}>{t('objects.preview3dHint')}</div>
              </div>
            )}
            <ErrorBox error={save.error} />
          </div>
        )}
      </Modal>
    </>
  )
}
