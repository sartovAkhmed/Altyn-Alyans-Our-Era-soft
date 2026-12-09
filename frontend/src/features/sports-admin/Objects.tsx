import { Suspense, lazy, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/app/auth'
import { Button, EmptyState, ErrorBox, Field, Loading, Modal, PageHeader, Select } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { LayoutEditor } from './LayoutEditor'
import { gymMachines, seatCodes, sportOf } from '../sports-worker/helpers'

const Arena3D = lazy(() => import('../sports-worker/Arena3D').then((m) => ({ default: m.Arena3D })))
const Seats3D = lazy(() => import('../sports-worker/Seats3D').then((m) => ({ default: m.Seats3D })))
const Gym3D = lazy(() => import('../sports-worker/Gym3D').then((m) => ({ default: m.Gym3D })))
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
      <PageHeader title={t('objects.title')} />
      <ErrorBox error={objects.error ?? del.error} />
      {objects.data?.length === 0 && <EmptyState>{t('empty')}</EmptyState>}
      <div className="so-grid">
        {objects.data?.map((o) => (
          <article key={o.id} className="so-card">
            <TemplateThumb template={o.layout_template} volleyball={o.layout_template === 'teams' && sportOf(o.layout) === 'volleyball'} />
            <div className="so-body">
              <div className="so-name">{o.name}</div>
              <div className="so-sub">{campName(o.camp)} · {t(`templates.${o.layout_template}`)}</div>
            </div>
            <div className="so-cap"><b>{o.capacity}</b><span>{t('objects.capacity')}</span></div>
            <div className="so-actions">
              <Button variant="secondary" size="sm" onClick={() => { setOriginal(o.layout_template); setDraft({ id: o.id, name: o.name, camp: o.camp, layout_template: o.layout_template, layout: o.layout, capacity: o.capacity }) }}>{t('edit')}</Button>
              <Button variant="ghost" size="sm" onClick={async () => (await confirmDialog({ title: `${t('delete')} «${o.name}»?`, text: t('confirmDelete'), ok: t('delete'), danger: true })) && del.mutate(o.id)}>{t('delete')}</Button>
            </div>
          </article>
        ))}
        <button type="button" className="so-card so-add" onClick={() => { setOriginal(null); setDraft(blank()) }}>
          <span aria-hidden>+</span>{t('add')}
        </button>
      </div>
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
                  <Arena3D sport={sportOf(draft.layout)} seats={seatCodes('teams', draft.layout)} taken={[]} mine={null} value={null} onChange={noop} />
                </Suspense>
                <div className="muted" style={{ fontSize: 13 }}>{t('objects.preview3dHint')}</div>
              </div>
            )}
            {draft.layout_template === 'seats' && seatCodes('seats', draft.layout).length > 0 && (
              <div className="sheet-section">
                <div className="sheet-section-title">{t('objects.preview3dSeats')}</div>
                <Suspense fallback={<Loading />}>
                  <Seats3D seats={seatCodes('seats', draft.layout)} cols={draft.layout?.cols} taken={[]} mine={null} value={null} onChange={noop} />
                </Suspense>
                <div className="muted" style={{ fontSize: 13 }}>{t('objects.preview3dSeatsHint')}</div>
              </div>
            )}
            {draft.layout_template === 'gym' && seatCodes('gym', draft.layout).length > 0 && (
              <div className="sheet-section">
                <div className="sheet-section-title">{t('objects.preview3dGym')}</div>
                <Suspense fallback={<Loading />}>
                  <Gym3D machines={gymMachines(draft.layout, seatCodes('gym', draft.layout), (k) => t(`common:machineKinds.${k}`))} taken={[]} mine={null} value={null} onChange={noop} />
                </Suspense>
                <div className="muted" style={{ fontSize: 13 }}>{t('objects.preview3dGymHint')}</div>
              </div>
            )}
            <ErrorBox error={save.error} />
          </div>
        )}
      </Modal>
    </>
  )
}

/** Tiny schematic of the booking layout, so a hall and a field are told apart at a glance. */
function TemplateThumb({ template, volleyball }: { template: LayoutTemplate; volleyball?: boolean }) {
  return (
    <svg className={`so-thumb ${template}`} viewBox="0 0 120 72" aria-hidden>
      {template === 'teams' && (
        <>
          <rect x="4" y="4" width="112" height="64" rx="6" className="field" />
          <line x1="60" y1="4" x2="60" y2="68" className={volleyball ? 'line bar' : 'line'} />
          {!volleyball && <circle cx="60" cy="36" r="10" className="line" fill="none" />}
          {[0, 1, 2].map((i) => <circle key={`a${i}`} cx={26 + (i % 2) * 12} cy={18 + i * 18} r="4" className="dot a" />)}
          {[0, 1, 2].map((i) => <circle key={`b${i}`} cx={94 - (i % 2) * 12} cy={18 + i * 18} r="4" className="dot b" />)}
        </>
      )}
      {template === 'seats' && Array.from({ length: 4 }, (_, r) => Array.from({ length: 9 }, (_, c) => <rect key={`${r}-${c}`} x={10 + c * 11.5} y={12 + r * 13} width="8" height="8" rx="2" className={r === 1 && c < 4 ? 'dot a' : 'cell'} />))}
      {template === 'cards' && Array.from({ length: 2 }, (_, r) => Array.from({ length: 4 }, (_, c) => <rect key={`${r}-${c}`} x={8 + c * 27} y={10 + r * 28} width="23" height="22" rx="4" className={r === 0 && c === 1 ? 'dot a' : 'cell'} />))}
      {template === 'gym' && (
        <>
          {[0, 1, 2].map((i) => <rect key={`t${i}`} x={10 + i * 22} y="10" width="16" height="28" rx="3" className="cell" />)}
          <rect x="80" y="10" width="30" height="52" rx="4" className="cell" />
          <line x1="12" y1="54" x2="66" y2="54" className="line bar" />
          <rect x="10" y="48" width="6" height="12" rx="1" className="dot a" />
          <rect x="62" y="48" width="6" height="12" rx="1" className="dot a" />
        </>
      )}
    </svg>
  )
}
