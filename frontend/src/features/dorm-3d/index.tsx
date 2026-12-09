// «Общежитие 3D»: a building in 3D on live data (floors/{id}/map for every floor on a date).
// Inspect occupancy or shift split, isolate a floor to see beds, open a room to see who lives there.
import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { api } from '@/api/client'
import { ErrorBox, Field, Loading, EmptyState } from '@/brand/components'
import {
  StructureSelect,
  housingKeys,
  isISODate,
  loadSavedSelection,
  saveSelection,
  todayISO,
  useFloors,
  type FloorMap,
  type MapBed,
  type StructureValue,
  ViewSwitch,
} from '@/features/housing-shared'
import { bedLook, buildModel, shortCode, type Room3D, type ViewMode } from './model'
import { RoomPanel, BuildingPanel, Legend } from './Panels'
import type { SceneHandle } from './Scene'
import './dorm3d.css'

const DormScene = lazy(() => import('./Scene').then((m) => ({ default: m.DormScene })))

export default function Dorm3DPage() {
  const { t } = useTranslation('dorm3d')
  const [params, setParams] = useSearchParams()
  const date = isISODate(params.get('date')) ? params.get('date')! : todayISO()
  const [sel, setSel] = useState<StructureValue>(() => ({ ...loadSavedSelection(), floor: null }))
  const [mode, setMode] = useState<ViewMode>('occupancy')
  const [exploded, setExploded] = useState(false)
  const [focusFloor, setFocusFloor] = useState<number | null>(null)
  const [selected, setSelected] = useState<Room3D | null>(null)
  const [selectedBed, setSelectedBed] = useState<number | null>(null)
  const [hover, setHover] = useState<Room3D | null>(null)
  const scene = useRef<SceneHandle>(null)

  const onStructure = useCallback((v: StructureValue) => {
    setSel(v)
    setFocusFloor(null)
    setSelected(null)
    saveSelection({ ...loadSavedSelection(), camp: v.camp, building: v.building })
  }, [])

  const floors = useFloors(sel.building)
  const maps = useQueries({
    queries: (floors.data ?? []).map((f) => ({
      queryKey: housingKeys.floorMap(f.id, date),
      queryFn: () => api.get<FloorMap>(`floors/${f.id}/map`, { date }),
    })),
  })
  const loading = floors.isLoading || maps.some((q) => q.isLoading)
  const error = floors.error ?? maps.find((q) => q.error)?.error
  const ready = maps.length > 0 && maps.every((q) => q.data)
  const dataKey = maps.map((q) => q.dataUpdatedAt).join(',')
  const model = useMemo(
    () => (ready ? buildModel(maps.map((q) => q.data!)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, dataKey],
  )
  // Keep the open room in sync with fresh data.
  const selectedRoom = useMemo(() => {
    if (!selected || !model) return null
    for (const f of model.floors) for (const r of f.rooms) if (r.room.id === selected.room.id) return r
    return null
  }, [selected, model])

  const selectRoom = useCallback((r: Room3D | null) => {
    setSelected(r)
    setSelectedBed(null)
  }, [])
  const selectBed = useCallback((bedId: number, r: Room3D) => {
    setSelected(r)
    setSelectedBed(bedId)
  }, [])
  const bedTag = useCallback((b: MapBed) => `${shortCode(b.code)} · ${t(`bedState.${bedLook(b)}`)}`, [t])
  const resetView = () => {
    setSelectedBed(null)
    scene.current?.reset()
  }

  const floorLabel = useCallback((n: number, female: boolean) => (female ? t('floorFemale', { n }) : t('floor', { n })), [t])
  const building = model && sel.building != null ? { camp: sel.camp, building: sel.building } : null

  return (
    <div className="d3-page">
      <ViewSwitch />
      <div className="d3-head">
        <div className="d3-title">
          <div className="label-accent">{t('kicker')}</div>
          <h1>{t('title')}</h1>
          <div className="muted">{t('subtitle')}</div>
        </div>
        <div className="d3-filters">
          <StructureSelect value={sel} onChange={onStructure} levels="building" />
          <Field label={t('date')}>
            <input
              type="date"
              className="input"
              value={date}
              onChange={(e) => {
                const next = new URLSearchParams(params)
                if (e.target.value) next.set('date', e.target.value)
                else next.delete('date')
                setParams(next, { replace: true })
              }}
            />
          </Field>
        </div>
      </div>

      <div className="d3-toolbar">
        <div className="tabs" role="tablist" aria-label={t('mode.label')}>
          {(['occupancy', 'shift'] as const).map((m) => (
            <button key={m} role="tab" className="tab" aria-selected={mode === m} onClick={() => setMode(m)}>
              {t(`mode.${m}`)}
            </button>
          ))}
        </div>
        <span className="d3-sep" />
        <div className="tabs" role="tablist" aria-label={t('floors')}>
          <button role="tab" className="tab" aria-selected={focusFloor == null} onClick={() => { setSelectedBed(null); setFocusFloor(null) }}>
            {t('allFloors')}
          </button>
          {model?.floors.map((f) => (
            <button key={f.id} role="tab" className="tab" aria-selected={focusFloor === f.id} onClick={() => setFocusFloor(f.id)}>
              {f.number}
            </button>
          ))}
        </div>
        <div className="grow" />
        <button className={`btn btn-sm ${exploded ? 'btn-inverted' : 'btn-secondary'}`} onClick={() => setExploded((v) => !v)} disabled={!model || focusFloor != null}>
          {exploded ? t('assemble') : t('explode')}
        </button>
        <button className="btn btn-sm btn-secondary" onClick={resetView} disabled={!model}>
          {t('resetView')}
        </button>
      </div>

      <ErrorBox error={error} />

      <div className="d3-body">
        <div className="d3-stage">
          <span className="d3-corner tl" />
          <span className="d3-corner tr" />
          <span className="d3-corner bl" />
          <span className="d3-corner br" />
          {loading && !model && <Loading />}
          {!loading && sel.building != null && floors.data?.length === 0 && <EmptyState>{t('noFloors')}</EmptyState>}
          {model && (
            <Suspense fallback={<Loading />}>
              <DormScene
                ref={scene}
                model={model}
                mode={mode}
                exploded={exploded}
                focusFloor={focusFloor}
                selectedRoom={selectedRoom?.room.id ?? null}
                selectedBed={selectedBed}
                floorLabel={floorLabel}
                bedTag={bedTag}
                onSelectRoom={selectRoom}
                onSelectBed={selectBed}
                onHoverRoom={setHover}
              />
            </Suspense>
          )}
          {model && (
            <>
              <div className="d3-hud">
                <span className="caps">{t('hud.busy')}</span>
                <span className="num d3-hud-value">
                  {model.busyBeds}
                  <span className="d3-hud-of"> / {model.beds}</span>
                </span>
                <span className="muted">{t('hud.free', { n: model.freeBeds })}</span>
              </div>
              {hover && hover.room.id !== selectedRoom?.room.id && (
                <div className="d3-hover">
                  <b>{hover.room.code}</b>
                  <span className="muted">{t('hoverBeds', { busy: hover.busy, total: hover.capacity })}</span>
                </div>
              )}
              <Legend mode={mode} />
              <div className="d3-zoom">
                <button className="d3-zoom-btn" aria-label={t('zoomOut')} onClick={() => scene.current?.zoom(-1)}>
                  −
                </button>
                <button className="d3-zoom-btn" aria-label={t('zoomIn')} onClick={() => scene.current?.zoom(1)}>
                  +
                </button>
              </div>
            </>
          )}
        </div>

        <aside className="d3-panel">
          {selectedRoom && building ? (
            <RoomPanel
              r={selectedRoom}
              date={date}
              link={building}
              selectedBed={selectedBed}
              onSelectBed={(id) => setSelectedBed(id)}
              onClose={() => selectRoom(null)}
            />
          ) : model ? (
            <BuildingPanel model={model} focusFloor={focusFloor} onFocus={setFocusFloor} />
          ) : null}
        </aside>
      </div>
    </div>
  )
}
