// One bed in 3D, wherever a bed comes up: settling, moving, a bed card, proposals, staff and guest lists.
// The camera flies into the bed's room on its floor; the bed is lit, free and out-of-service beds carry markers.
// Works from a bed id or, where only the code is known, from the code (GET beds?code=).
import { Suspense, lazy, useCallback, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '@/api/client'
import { Loading, Modal } from '@/brand/components'
import { useAuth } from '@/app/auth'
import { housingKeys, useBedCard } from '@/features/housing-shared/api'
import { todayISO } from '@/features/housing-shared/dates'
import type { FloorMap, MapBed } from '@/features/housing-shared/types'
import { bedLook, buildModel, lookInRoom, shortCode, type Room3D } from './model'
import { BedIcon } from './Panels'
import type { SceneHandle } from './Scene'
import { SceneDock } from './Controls'
import './dorm3d.css'

const DormScene = lazy(() => import('./Scene').then((m) => ({ default: m.DormScene })))
const noop = () => {}

/** Only the housing roles read floor maps; others see no 3D button. */
export function useCanSee3D(): boolean {
  const { me } = useAuth()
  return me?.role === 'superadmin' || me?.role === 'commandant'
}

/** Bed id from its code (structure API, scoped to the user's camp). */
function useBedId(bedId: number | null | undefined, code: string | null | undefined) {
  const q = useQuery({
    queryKey: ['beds', 'by-code', code],
    enabled: bedId == null && !!code,
    queryFn: () => api.get<{ id: number }[]>('beds', { code: code! }),
    staleTime: 5 * 60_000,
  })
  return bedId ?? q.data?.[0]?.id ?? null
}

export function BedSpot3D({ bedId, code, date, height = 300 }: { bedId?: number | null; code?: string | null; date?: string; height?: number }) {
  const { t } = useTranslation('dorm3d')
  const on = date ?? todayISO()
  const id = useBedId(bedId, code)
  const card = useBedCard(id, on)
  const floorId = card.data?.room.floor ?? card.data?.room.floor_id ?? null
  const map = useQuery({
    queryKey: housingKeys.floorMap(floorId, on),
    enabled: floorId != null,
    queryFn: () => api.get<FloorMap>(`floors/${floorId}/map`, { date: on }),
  })
  const scene = useRef<SceneHandle>(null)
  const model = useMemo(() => (map.data ? buildModel([map.data]) : null), [map.data])
  const found = useMemo(() => {
    for (const f of model?.floors ?? []) for (const r of f.rooms) for (const b of r.room.beds) if (b.id === id) return { r, b }
    return null
  }, [model, id])
  const bedTag = useCallback((b: MapBed) => `${shortCode(b.code)} · ${t(`bedState.${bedLook(b)}`)}`, [t])
  const floorLabel = useCallback(
    (n: number, female: boolean, free: number) =>
      `${female ? t('floorFemale', { n }) : t('floor', { n })}${free ? ` · ${t('floorFree', { count: free })}` : ''}`,
    [t],
  )

  const failed = card.isError || map.isError || (!code && bedId == null)
  return (
    <div className="d3-spot">
      <div className="d3-stage" style={{ height }} aria-label={t('spot.stage', { code: found?.b.code ?? code ?? '' })}>
        {failed ? (
          <div className="d3-spot-empty muted">{t('spot.none')}</div>
        ) : !model || !found ? (
          <Loading />
        ) : (
          <Suspense fallback={<Loading />}>
            <DormScene
              ref={scene}
              model={model}
              mode="occupancy"
              exploded={false}
              focusFloor={found.r.floorId}
              selectedRoom={found.r.room.id}
              selectedBed={found.b.id}
              floorLabel={floorLabel}
              bedTag={bedTag}
              onSelectRoom={noop as (r: Room3D | null) => void}
              onHoverRoom={noop as (r: Room3D | null) => void}
              markers
            />
          </Suspense>
        )}
        {model && found && <SceneDock scene={scene} floorPick={false} />}
      </div>
      {found && (
        <div className="d3-spot-caption">
          <BedIcon look={lookInRoom(found.b, found.r)} size={20} />
          <b>{found.b.code}</b>
          <span className="muted">
            {t('spot.where', { floor: found.r.floorNumber, room: found.r.room.code })} · {t(`bedState.${lookInRoom(found.b, found.r)}`)}
          </span>
        </div>
      )}
    </div>
  )
}

/** Bed in 3D in a dialog: opened from a bed chip or a «3D» button. */
export default function Bed3DDialog({ bedId, code, date, onClose }: { bedId?: number | null; code?: string | null; date?: string; onClose: () => void }) {
  const { t } = useTranslation('dorm3d')
  return (
    <Modal wide open onClose={onClose} title={t('spot.title', { code: code ?? '' })}>
      <BedSpot3D bedId={bedId} code={code} date={date} height={420} />
    </Modal>
  )
}
