// Bed picker on the dorm map: the building in 3D with every bed the person can take for the whole stay lit up
// («Норма» green + marker), every other bed grey. A click on a bed shows the rule check (why yes / why not)
// before «Назначить». The list of allowed beds stays as a second, readable view.
// Data: GET candidates (the server checks H1–H8 and soft rules for every bed of the camp) + floor maps.
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '@/api/client'
import { Button, EmptyState, ErrorBox, Field, Loading, Modal } from '@/brand/components'
import { housingKeys, useFloors } from '@/features/housing-shared/api'
import { RuleCheckView, needsReason } from '@/features/housing-shared/RuleCheckView'
import { formatRange } from '@/features/housing-shared/dates'
import type { FloorMap, MapBed, PersonRef } from '@/features/housing-shared/types'
import { useBuildings } from '@/features/structure/api'
import { buildModel, shortCode, type Room3D } from './model'
import type { SceneHandle } from './Scene'
import { SceneDock, useSceneKeys } from './Controls'
import { allowedBeds, okByFloor, pickBuildings, sortForList, startBuilding, whyNot, type PickCandidate } from './pickerModel'
import { NARROW, useMediaQuery } from './useMediaQuery'
import './dorm3d.css'

const DormScene = lazy(() => import('./Scene').then((m) => ({ default: m.DormScene })))
const noop = () => {}

export type BedPickerProps = {
  title: string
  person: PersonRef
  /** Camp whose beds are checked (guests: chosen by the commandant). */
  camp: number | null | undefined
  dateFrom: string
  dateTo: string
  /** Beds to offer first (e.g. the camp's guest building). */
  preferred?: ReadonlySet<number>
  assigning?: boolean
  error?: unknown
  onAssign: (bedId: number, reason: string) => void
  onClose: () => void
}

export function BedPicker(p: BedPickerProps) {
  const { t } = useTranslation('dorm3d')
  const check = useQuery({
    queryKey: ['candidates', p.person.type, p.person.id, p.camp ?? null, p.dateFrom, p.dateTo],
    enabled: p.camp != null,
    queryFn: () =>
      api.get<PickCandidate[]>('candidates', { person_type: p.person.type, person_id: p.person.id, date_from: p.dateFrom, date_to: p.dateTo, camp: p.camp ?? undefined }),
  })
  const list = useMemo(() => check.data ?? [], [check.data])
  const buildingsQ = useBuildings(p.camp ?? undefined, p.camp != null)
  const groups = useMemo(() => pickBuildings(list, buildingsQ.data ?? []), [list, buildingsQ.data])
  const allowed = useMemo(() => allowedBeds(list), [list])
  const byId = useMemo(() => new Map(list.map((c) => [c.bed_id, c])), [list])
  const floorsOk = useMemo(() => okByFloor(list), [list])
  const sorted = useMemo(() => sortForList(list, p.preferred), [list, p.preferred])

  const [building, setBuilding] = useState<number | null>(null)
  const [focusFloor, setFocusFloor] = useState<number | null>(null)
  const [bed, setBed] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const [showBarred, setShowBarred] = useState(false)
  // Start in the building with the best bed.
  useEffect(() => {
    if (building == null && groups.length) setBuilding(startBuilding(list, groups, p.preferred)?.id ?? null)
  }, [building, groups, list, p.preferred])

  const floors = useFloors(building)
  const maps = useQueries({
    queries: (floors.data ?? []).map((f) => ({
      queryKey: housingKeys.floorMap(f.id, p.dateFrom),
      queryFn: () => api.get<FloorMap>(`floors/${f.id}/map`, { date: p.dateFrom }),
    })),
  })
  const ready = maps.length > 0 && maps.every((q) => q.data)
  const key = maps.map((q) => q.dataUpdatedAt).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => (ready ? buildModel(maps.map((q) => q.data!)) : null), [ready, key])
  const roomOf = useMemo(() => {
    const m = new Map<number, Room3D>()
    for (const f of model?.floors ?? []) for (const r of f.rooms) for (const b of r.room.beds) m.set(b.id, r)
    return m
  }, [model])

  const scene = useRef<SceneHandle>(null)
  const keys = useSceneKeys(scene, () => setBed(null))
  const picked = bed != null ? byId.get(bed) : undefined
  const pickedRoom = bed != null ? roomOf.get(bed) : undefined

  const choose = useCallback(
    (c: PickCandidate) => {
      const g = groups.find((x) => x.code === c.building_code)
      if (g && g.id !== building) setBuilding(g.id)
      setFocusFloor(c.floor_id)
      setBed(c.bed_id)
      setReason('')
    },
    [groups, building],
  )
  const onSelectBed = useCallback((id: number) => {
    setBed(id)
    setReason('')
  }, [])
  // A click on a room picks its best allowed bed, so one click is enough.
  const onSelectRoom = useCallback(
    (r: Room3D | null) => {
      if (!r) return setBed(null)
      const best = sortForList(r.room.beds.map((b) => byId.get(b.id)).filter((c): c is PickCandidate => !!c), p.preferred)[0]
      if (best) onSelectBed(best.bed_id)
    },
    [byId, p.preferred, onSelectBed],
  )
  const bedTag = useCallback((b: MapBed) => {
    const c = byId.get(b.id)
    return `${shortCode(b.code)} · ${c?.ok ? t('picker.can') : t('picker.cannot')}`
  }, [byId, t])
  const floorLabel = useCallback(
    (n: number, female: boolean) => `${female ? t('floorFemale', { n }) : t('floor', { n })}`,
    [t],
  )

  const result = picked ? { ok: picked.ok, violations: picked.violations, warnings: picked.warnings, score: picked.score } : undefined
  const wantsReason = needsReason(result)
  const okList = sorted.filter((c) => c.ok)
  const barred = sorted.filter((c) => !c.ok)
  // Phones and tablets: the map takes the width, the chosen bed and «Назначить» sit in a sticky bottom bar.
  const narrow = useMediaQuery(NARROW)
  const why = picked && !picked.ok ? whyNot(picked) : undefined
  const assignBtn = picked && (
    <Button disabled={!picked.ok || (wantsReason && !reason.trim())} loading={p.assigning} onClick={() => p.onAssign(picked.bed_id, reason.trim())}>
      {t('picker.assign', { code: picked.bed_code })}
    </Button>
  )
  const reasonField = picked?.ok && wantsReason && (
    <Field label={t('housing:check.reasonRequired')}>
      <textarea className="textarea" rows={2} value={reason} placeholder={t('housing:check.reasonPlaceholder')} onChange={(e) => setReason(e.target.value)} />
    </Field>
  )
  const bar = narrow && check.data ? (
    <div className="bp-bar" aria-live="polite">
      {picked ? (
        <>
          <div className="bp-bar-top">
            <i className={`bp-dot ${picked.ok ? 'ok' : 'no'}`} />
            <b className="bp-bar-code">{picked.bed_code}</b>
            <span className={`bp-bar-verdict ${picked.ok ? 'ok' : 'no'}`}>
              {picked.ok ? t('picker.legendOk') : why ? `${why.rule_code}: ${why.text}` : t('picker.cannot')}
            </span>
            <button type="button" className="btn btn-ghost btn-sm bp-bar-x" aria-label={t('common:close')} onClick={() => setBed(null)}>×</button>
          </div>
          <details className="bp-bar-more">
            <summary>{t('picker.details')}</summary>
            <div className="muted">{t('picker.where', { building: picked.building_code, room: picked.room_code, floor: pickedRoom?.floorNumber ?? '—' })}</div>
            <RuleCheckView result={result} />
          </details>
          {reasonField}
          <ErrorBox error={p.error} />
          {assignBtn}
        </>
      ) : (
        <div className="muted bp-bar-hint">{t('picker.hintTouch')}</div>
      )}
    </div>
  ) : undefined

  return (
    <Modal full open onClose={p.onClose} title={p.title} footer={bar}>
      <div className="bp-head">
        <span className="muted">{formatRange(p.dateFrom, p.dateTo)}</span>
        <span className="bp-count"><i className="bp-dot ok" />{t('picker.okCount', { count: allowed.size })}</span>
        <span className="bp-count muted"><i className="bp-dot no" />{t('picker.noCount', { count: list.length - allowed.size })}</span>
      </div>
      {check.isLoading && <Loading />}
      <ErrorBox error={check.error ?? buildingsQ.error} />
      {p.camp == null && <EmptyState>{t('picker.noCamp')}</EmptyState>}
      {check.data && (
        <div className="bp-body">
          <div className="bp-map">
            <div className="bp-tabs">
              <div className="tabs" role="tablist" aria-label={t('picker.buildings')}>
                {groups.map((g) => (
                  <button key={g.id} role="tab" className="tab" aria-selected={g.id === building}
                    onClick={() => { setBuilding(g.id); setFocusFloor(null); setBed(null) }}>
                    {g.code} <span className={`bp-tab-n ${g.ok ? 'ok' : ''}`}>{g.ok}</span>
                  </button>
                ))}
              </div>
              {model && (
                <div className="tabs" role="tablist" aria-label={t('floors')}>
                  <button role="tab" className="tab" aria-selected={focusFloor == null} onClick={() => setFocusFloor(null)}>{t('allFloors')}</button>
                  {model.floors.map((f) => (
                    <button key={f.id} role="tab" className="tab" aria-selected={focusFloor === f.id} onClick={() => setFocusFloor(f.id)}>
                      {f.number} <span className={`bp-tab-n ${floorsOk.get(f.id) ? 'ok' : ''}`}>{floorsOk.get(f.id) ?? 0}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="d3-stage bp-stage" tabIndex={0} onKeyDown={keys} aria-label={t('picker.stage')}>
              {!model ? (
                <Loading />
              ) : (
                <Suspense fallback={<Loading />}>
                  <DormScene
                    ref={scene}
                    model={model}
                    mode="occupancy"
                    exploded={focusFloor == null}
                    focusFloor={focusFloor}
                    selectedRoom={pickedRoom?.room.id ?? null}
                    selectedBed={bed}
                    floorLabel={floorLabel}
                    bedTag={bedTag}
                    onSelectRoom={onSelectRoom}
                    onSelectBed={onSelectBed}
                    onHoverRoom={noop as (r: Room3D | null) => void}
                    onFocusFloor={setFocusFloor}
                    allowedBeds={allowed}
                    markers
                    tagScale={narrow ? 1.4 : 1}
                  />
                </Suspense>
              )}
              {model && <SceneDock scene={scene} touch={narrow} />}
              <div className="bp-legend">
                <span><i className="bp-dot ok" />{t('picker.legendOk')}</span>
                <span><i className="bp-dot no" />{t('picker.legendNo')}</span>
              </div>
            </div>
          </div>

          <aside className="bp-side">
            {narrow ? null : picked ? (
              <div className="bp-pick">
                <div className="caps">{t('picker.chosen')}</div>
                <div className="bp-pick-code">{picked.bed_code}</div>
                <div className="muted">{t('picker.where', { building: picked.building_code, room: picked.room_code, floor: pickedRoom?.floorNumber ?? '—' })}</div>
                <RuleCheckView result={result} />
                {reasonField}
                <ErrorBox error={p.error} />
                {assignBtn}
              </div>
            ) : (
              <div className="bp-pick muted">{t('picker.hint')}</div>
            )}

            <div className="caps">{t('picker.listOk', { count: okList.length })}</div>
            {okList.length === 0 && <div className="alert">{t('picker.none')}</div>}
            <div className="bp-list" role="listbox" aria-label={t('picker.listOk', { count: okList.length })}>
              {okList.map((c) => (
                <BedRow key={c.bed_id} c={c} active={c.bed_id === bed} preferred={!!p.preferred?.has(c.bed_id)} onClick={() => choose(c)} />
              ))}
            </div>
            {barred.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" aria-expanded={showBarred} onClick={() => setShowBarred((v) => !v)}>
                {showBarred ? t('picker.hideBarred') : t('picker.showBarred', { count: barred.length })}
              </button>
            )}
            {showBarred && (
              <div className="bp-list">
                {barred.map((c) => (
                  <BedRow key={c.bed_id} c={c} active={c.bed_id === bed} preferred={false} onClick={() => choose(c)} />
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </Modal>
  )
}

function BedRow({ c, active, preferred, onClick }: { c: PickCandidate; active: boolean; preferred: boolean; onClick: () => void }) {
  const { t } = useTranslation('dorm3d')
  const why = whyNot(c)
  return (
    <button type="button" role="option" aria-selected={active} className={`bp-row ${c.ok ? 'ok' : 'no'}`} onClick={onClick}>
      <i className={`bp-dot ${c.ok ? 'ok' : 'no'}`} />
      <span className="bp-row-code">{c.bed_code}</span>
      <span className="bp-row-where">{c.building_code} · {c.room_code}</span>
      {c.ok ? (
        <span className="bp-row-score">{preferred && <span className="bp-best">{t('picker.best')}</span>}{c.score != null && <span className="num">{c.score}</span>}</span>
      ) : (
        <span className="bp-row-why" title={why ? why.text : undefined}>{why ? `${why.rule_code}: ${why.text}` : ''}</span>
      )}
    </button>
  )
}
