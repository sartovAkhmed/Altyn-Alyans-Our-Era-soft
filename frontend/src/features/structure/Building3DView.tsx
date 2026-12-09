// 3D maquette of one building inside «Структура»: the same scene as «Общежитие 3D», fed by today's floor maps.
// Click a room → the room sheet; pick a floor → the scene isolates it and its plan editor opens below.
import { Suspense, lazy, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '@/api/client'
import { Loading } from '@/brand/components'
import { housingKeys, type FloorMap } from '@/features/housing-shared'
import { todayISO } from '@/features/housing-shared/dates'
import { buildModel, type BedLook, type Room3D } from '@/features/dorm-3d/model'
import type { SceneHandle } from '@/features/dorm-3d/Scene'
import { HoverChip, SceneDock, useSceneKeys } from '@/features/dorm-3d/Controls'
import { Legend } from '@/features/dorm-3d/Panels'
import '@/features/dorm-3d/dorm3d.css'
import type { Floor } from './api'

const DormScene = lazy(() => import('@/features/dorm-3d/Scene').then((m) => ({ default: m.DormScene })))

export function Building3DView({ floors, focusFloor, onFocusFloor, selectedRoom, onSelectRoom, selectedBed = null, side, stageRef, height = 500 }: {
  floors: Floor[]; focusFloor: number | null; onFocusFloor: (id: number | null) => void
  selectedRoom: number | null; onSelectRoom: (roomId: number) => void; selectedBed?: number | null
  /** Panel to the right of the scene (the open room); the scene narrows so the room stays visible. */
  side?: ReactNode; stageRef?: RefObject<HTMLDivElement | null>; height?: number
}) {
  const { t } = useTranslation('structure')
  const scene = useRef<SceneHandle>(null)
  const [exploded, setExploded] = useState(false)
  const [hover, setHover] = useState<Room3D | null>(null)
  const [highlight, setHighlight] = useState<BedLook | null>(null)
  const keys = useSceneKeys(scene)
  const date = todayISO()
  const maps = useQueries({
    queries: floors.map((f) => ({
      queryKey: housingKeys.floorMap(f.id, date),
      queryFn: () => api.get<FloorMap>(`floors/${f.id}/map`, { date }),
    })),
  })
  const ready = maps.length > 0 && maps.every((q) => q.data)
  const key = maps.map((q) => q.dataUpdatedAt).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => (ready ? buildModel(maps.map((q) => q.data!)) : null), [ready, key])
  const sorted = [...floors].sort((a, b) => a.number - b.number)

  return (
    <div className="st3d">
      <div className="st3d-bar">
        <div className="seg-sm" role="group" aria-label={t('floors3d')}>
          <button type="button" aria-pressed={focusFloor == null} onClick={() => onFocusFloor(null)}>{t('allFloors')}</button>
          {sorted.map((f) => (
            <button key={f.id} type="button" aria-pressed={focusFloor === f.id} onClick={() => onFocusFloor(f.id)}>
              {t('floorN', { n: f.number })}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button type="button" className="st-link" disabled={focusFloor != null} onClick={() => setExploded((v) => !v)}>{exploded ? t('assemble') : t('explode')}</button>
      </div>
      <div className="st3d-row" ref={stageRef}>
      <div className="d3-stage" style={{ height }} tabIndex={0} onKeyDown={keys} aria-label={t('dorm3d:ctl.stage')}>
        <span className="d3-corner tl" />
        <span className="d3-corner tr" />
        <span className="d3-corner bl" />
        <span className="d3-corner br" />
        {!model ? (
          <Loading />
        ) : (
          <Suspense fallback={<Loading />}>
            <DormScene
              ref={scene}
              model={model}
              mode="occupancy"
              exploded={exploded}
              focusFloor={focusFloor}
              selectedRoom={selectedRoom}
              selectedBed={selectedBed}
              bedTag={(b) => b.code.split('-').pop() ?? b.code}
              floorLabel={(n, female) => (female ? `${t('floorN', { n })} · ${t('female')}` : t('floorN', { n }))}
              onSelectRoom={(r: Room3D | null) => r && onSelectRoom(r.room.id)}
              onHoverRoom={setHover}
              onFocusFloor={onFocusFloor}
              highlight={highlight}
            />
          </Suspense>
        )}
        {model && (
          <>
            {!side && <div className="st3d-hint">{t('hint3d')}</div>}
            <HoverChip room={hover} except={selectedRoom} />
            <Legend mode="occupancy" model={model} value={highlight} onChange={setHighlight} onPickBed={(_, r) => onSelectRoom(r.room.id)} />
            <SceneDock scene={scene} help={t('hint3d')} />
          </>
        )}
      </div>
      {side}
      </div>
    </div>
  )
}
