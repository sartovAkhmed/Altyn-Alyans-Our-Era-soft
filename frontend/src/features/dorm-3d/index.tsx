// «Общежитие 3D»: a building in 3D on live data (floors/{id}/map for every floor on a date).
// Inspect occupancy or shift split, isolate a floor to see beds, open a room to see who lives there.
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { api } from '@/api/client'
import { ErrorBox, Loading, EmptyState } from '@/brand/components'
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
  DormBar,
} from '@/features/housing-shared'
import { bedLook, buildModel, shortCode, type BedLook, type Room3D, type ViewMode } from './model'
import { RoomPanel, BuildingPanel, Legend } from './Panels'
import type { SceneHandle } from './Scene'
import { HoverChip, SceneDock, useSceneKeys } from './Controls'
import { useMediaQuery } from './useMediaQuery'
import { CampView } from './CampView'
import { BuildingEditBar, RoomEditBar, useCanEditStructure } from './EditTools'
import './dorm3d.css'

const DormScene = lazy(() => import('./Scene').then((m) => ({ default: m.DormScene })))

export default function Dorm3DPage() {
  const { t } = useTranslation('dorm3d')
  const [params, setParams] = useSearchParams()
  const date = isISODate(params.get('date')) ? params.get('date')! : todayISO()
  const [sel, setSel] = useState<StructureValue>(() => ({ ...loadSavedSelection(), floor: null }))
  const [mode, setMode] = useState<ViewMode>('occupancy')
  const [exploded, setExploded] = useState(true)
  const [focusFloor, setFocusFloor] = useState<number | null>(null)
  const [selected, setSelected] = useState<Room3D | null>(null)
  const [selectedBed, setSelectedBed] = useState<number | null>(null)
  const [hover, setHover] = useState<Room3D | null>(null)
  const [highlight, setHighlight] = useState<BedLook | null>(null)
  const scene = useRef<SceneHandle>(null)
  const phone = useMediaQuery('(max-width: 640px)')
  /** Room to open once the building chosen in the camp view has loaded. */
  const [pendingRoom, setPendingRoom] = useState<number | null>(null)
  const campView = sel.camp != null && sel.building == null
  const canEdit = useCanEditStructure()
  const [editMode, setEditMode] = useState(false)

  /** Last opened building, for the «Корпус» tab when coming back from the camp view. */
  const lastBuilding = useRef<number | null>(sel.building)
  if (sel.building != null) lastBuilding.current = sel.building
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

  const keys = useSceneKeys(scene, () => selectRoom(null))

  // Camp view → building: open the clicked room as soon as the building's floors are in.
  useEffect(() => {
    if (pendingRoom == null || !model) return
    // A just created room shows up after the maps refetch: wait for it.
    for (const f of model.floors)
      for (const r of f.rooms)
        if (r.room.id === pendingRoom) {
          setSelected(r)
          setPendingRoom(null)
        }
  }, [pendingRoom, model])
  const openFromCamp = useCallback(
    (building: number, room?: number) => {
      onStructure({ ...sel, building, floor: null })
      setPendingRoom(room ?? null)
    },
    [sel, onStructure],
  )
  const focusOn = useCallback((id: number) => {
    setSelected(null)
    setSelectedBed(null)
    setFocusFloor(id)
  }, [])

  const buildingCode = maps[0]?.data?.floor.building.code ?? ''
  const focusModel = model?.floors.find((f) => f.id === focusFloor) ?? null

  const floorLabel = useCallback(
    (n: number, female: boolean, free: number) =>
      `${female ? t('floorFemale', { n }) : t('floor', { n })}${free ? ` · ${t('floorFree', { count: free })}` : ''}`,
    [t],
  )
  const building = model && sel.building != null ? { camp: sel.camp, building: sel.building } : null

  return (
    <div className="d3-page">
      <DormBar
        where={<StructureSelect variant="address" value={sel} onChange={onStructure} levels="building" allowAllBuildings />}
        date={date}
        onDate={(d) => {
          const next = new URLSearchParams(params)
          next.set('date', d)
          setParams(next, { replace: true })
        }}
      />

      <div className="d3-toolbar">
        {sel.camp != null && (
          <>
            <div className="tabs" role="tablist" aria-label={t('camp.scope')}>
              <button role="tab" className="tab" aria-selected={campView} onClick={() => onStructure({ ...sel, building: null, floor: null })}>
                {t('camp.all')}
              </button>
              <button role="tab" className="tab" aria-selected={!campView} disabled={campView && !lastBuilding.current}
                onClick={() => lastBuilding.current && onStructure({ ...sel, building: lastBuilding.current, floor: null })}>
                {t('camp.one')}
              </button>
            </div>
            <span className="d3-sep" />
          </>
        )}
        <div className="tabs" role="tablist" aria-label={t('mode.label')}>
          {(['occupancy', 'shift'] as const).map((m) => (
            <button key={m} role="tab" className="tab" aria-selected={mode === m} onClick={() => setMode(m)}>
              {t(`mode.${m}`)}
            </button>
          ))}
        </div>
        {!campView && <span className="d3-sep" />}
        {!campView && <div className="tabs" role="tablist" aria-label={t('floors')}>
          <button role="tab" className="tab" aria-selected={focusFloor == null} onClick={() => { setSelectedBed(null); setFocusFloor(null) }}>
            {t('allFloors')}
          </button>
          {model?.floors.map((f) => (
            <button key={f.id} role="tab" className="tab" aria-selected={focusFloor === f.id} onClick={() => setFocusFloor(f.id)}>
              {f.number}
            </button>
          ))}
        </div>}
        <div className="grow" />
        {!campView && <button className={`btn btn-sm ${exploded ? 'btn-inverted' : 'btn-secondary'}`} onClick={() => setExploded((v) => !v)} disabled={!model || focusFloor != null}>
          {exploded ? t('assemble') : t('explode')}
        </button>}
        {!campView && canEdit && (
          <button className={`btn btn-sm ${editMode ? 'btn-inverted' : 'btn-secondary'}`} aria-pressed={editMode} onClick={() => setEditMode((v) => !v)} disabled={!model}>
            {editMode ? t('edit.done') : t('edit.start')}
          </button>
        )}
      </div>
      {!campView && editMode && model && sel.building != null && (
        <BuildingEditBar
          buildingId={sel.building}
          buildingCode={buildingCode}
          model={model}
          focus={focusModel}
          onRoomCreated={(id, floorId) => {
            setFocusFloor(floorId)
            setPendingRoom(id)
          }}
          onFloorDeleted={() => setFocusFloor(null)}
        />
      )}

      <ErrorBox error={error} />

      {campView && sel.camp != null ? (
        <CampView camp={sel.camp} date={date} mode={mode} onOpen={openFromCamp} />
      ) : (
      <div className="d3-body">
        <div className="d3-stage" tabIndex={0} onKeyDown={keys} aria-label={t('ctl.stage')}>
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
                onFocusFloor={focusOn}
                highlight={highlight}
                markers
                tagScale={phone ? 1.4 : 1}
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
              <HoverChip room={hover} except={selectedRoom?.room.id} />
              <Legend mode={mode} model={model} value={highlight} onChange={setHighlight} onPickBed={(id, r) => selectBed(id, r)} />
              <SceneDock scene={scene} touch={phone} />
            </>
          )}
        </div>

        <aside className="d3-panel">
          {selectedRoom && editMode && (
            <RoomEditBar
              r={selectedRoom}
              floor={model?.floors.find((f) => f.id === selectedRoom.floorId)}
              selectedBed={selectedBed}
              onDeleted={() => selectRoom(null)}
            />
          )}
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
      )}
    </div>
  )
}
