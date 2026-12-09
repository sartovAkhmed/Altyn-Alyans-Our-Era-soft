// Compact 3D building for sheets (dashboard, decisions): the same maquette as «Общежитие 3D», read-only overview.
import { Suspense, lazy, useMemo, useRef } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '@/api/client'
import { Loading } from '@/brand/components'
import { housingKeys, useFloors, type FloorMap } from '@/features/housing-shared'
import { BED_STATUS, buildModel, type Room3D } from './model'
import type { SceneHandle } from './Scene'
import { SceneDock, useSceneKeys } from './Controls'
import './dorm3d.css'

const DormScene = lazy(() => import('./Scene').then((m) => ({ default: m.DormScene })))
const noop = () => {}

export function Building3DPreview({ buildingId, date, height = 440 }: { buildingId: number; date: string; height?: number }) {
  const { t } = useTranslation('dorm3d')
  const scene = useRef<SceneHandle>(null)
  const floors = useFloors(buildingId)
  const maps = useQueries({
    queries: (floors.data ?? []).map((f) => ({
      queryKey: housingKeys.floorMap(f.id, date),
      queryFn: () => api.get<FloorMap>(`floors/${f.id}/map`, { date }),
    })),
  })
  const ready = maps.length > 0 && maps.every((q) => q.data)
  const key = maps.map((q) => q.dataUpdatedAt).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => (ready ? buildModel(maps.map((q) => q.data!)) : null), [ready, key])
  const keys = useSceneKeys(scene)

  return (
    <div className="d3-preview">
      <div className="d3-stage" style={{ height }} tabIndex={0} onKeyDown={keys} aria-label={t('ctl.stage')}>
        <span className="d3-corner tl" />
        <span className="d3-corner tr" />
        {!model ? (
          <Loading />
        ) : (
          <Suspense fallback={<Loading />}>
            <DormScene
              ref={scene}
              model={model}
              mode="occupancy"
              exploded={false}
              focusFloor={null}
              selectedRoom={null}
              floorLabel={(n, female) => (female ? t('floorFemale', { n }) : t('floor', { n }))}
              onSelectRoom={noop as (r: Room3D | null) => void}
              onHoverRoom={noop as (r: Room3D | null) => void}
            />
          </Suspense>
        )}
        {model && <SceneDock scene={scene} floorPick={false} />}
      </div>
      <div className="d3-preview-legend">
        {(['free', 'occupied', 'partner_away', 'guest', 'repair'] as const).map((k) => (
          <span key={k}>
            <span className="d3-legend-chip" style={{ background: BED_STATUS[k] }} />
            {t(`bedState.${k}`)}
          </span>
        ))}
      </div>
    </div>
  )
}
