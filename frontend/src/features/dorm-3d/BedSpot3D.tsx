// A bed (or a room) in the context of its whole building, wherever a bed comes up: settling, moving, a bed card,
// proposals, staff and guest lists, search. It opens on the whole building — every floor, the bed's floor and room
// marked, a pin over the bed — and one tap flies the camera into the room.
// Works from a bed id, a bed code (GET beds?code=) or a room id (GET rooms/{id}).
import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '@/api/client'
import { Loading, Modal } from '@/brand/components'
import { useAuth } from '@/app/auth'
import { housingKeys, unwrapList, useBedCard, useFloors } from '@/features/housing-shared/api'
import { todayISO } from '@/features/housing-shared/dates'
import type { FloorMap, MapBed, Paginated } from '@/features/housing-shared/types'
import { bedLook, buildModel, lookInRoom, shortCode, type Room3D } from './model'
import { BedIcon } from './Panels'
import type { SceneHandle } from './Scene'
import { SceneDock } from './Controls'
import { useMediaQuery } from './useMediaQuery'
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
    // Exact match on our side too: a server that ignores the filter must not open some other bed.
    queryFn: async () => unwrapList(await api.get<BedRef[] | Paginated<BedRef>>('beds', { code: code! })).filter((b) => b.code === code),
    staleTime: 5 * 60_000,
  })
  return { id: bedId ?? q.data?.[0]?.id ?? null, missing: q.isSuccess && !q.data?.length }
}

type RoomRef = { id: number; floor: number; code: string }
type BedRef = { id: number; code: string }

export type SpotTarget = {
  bedId?: number | null
  code?: string | null
  roomId?: number | null
  /** Room code as stored in texts (service requests); with the camp when the user sees several camps. */
  roomCode?: string | null
  camp?: number | null
  date?: string
}
export type SpotView = 'building' | 'room'

/** Everything needed to draw the target's building: all floor maps, the bed and its room. */
function useSpot({ bedId, code, roomId, roomCode, camp, date }: SpotTarget) {
  const on = date ?? todayISO()
  const bed = useBedId(bedId, code)
  const card = useBedCard(bed.id, on)
  const byRoom = bed.id == null && !code
  const room = useQuery({
    queryKey: ['rooms', 'spot', roomId ?? null, roomCode ?? null, camp ?? null],
    enabled: byRoom && (roomId != null || !!roomCode),
    queryFn: async () =>
      roomId != null
        ? api.get<RoomRef>(`rooms/${roomId}`)
        : (unwrapList(await api.get<RoomRef[] | Paginated<RoomRef>>('rooms', { code: roomCode!, camp: camp ?? undefined })).find((r) => r.code === roomCode) ?? null),
    staleTime: 5 * 60_000,
  })
  const floorId = card.data?.room.floor ?? card.data?.room.floor_id ?? room.data?.floor ?? null
  const first = useQuery({
    queryKey: housingKeys.floorMap(floorId, on),
    enabled: floorId != null,
    queryFn: () => api.get<FloorMap>(`floors/${floorId}/map`, { date: on }),
  })
  const building = first.data?.floor.building ?? null
  const floors = useFloors(building?.id ?? null)
  const maps = useQueries({
    queries: (floors.data ?? []).map((f) => ({
      queryKey: housingKeys.floorMap(f.id, on),
      queryFn: () => api.get<FloorMap>(`floors/${f.id}/map`, { date: on }),
    })),
  })
  const ready = maps.length > 0 && maps.every((q) => q.data)
  const key = maps.map((q) => q.dataUpdatedAt).join(',')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => (ready ? buildModel(maps.map((q) => q.data!)) : null), [ready, key])
  const wantRoom = card.data?.room.id ?? room.data?.id ?? null
  const found = useMemo(() => {
    for (const f of model?.floors ?? [])
      for (const r of f.rooms) {
        const b = bed.id != null ? r.room.beds.find((x) => x.id === bed.id) : undefined
        if (b || (bed.id == null && r.room.id === wantRoom)) return { r, b: b ?? null }
      }
    return null
  }, [model, bed.id, wantRoom])
  const failed =
    bed.missing || (room.isSuccess && !room.data) || card.isError || room.isError || first.isError || floors.isError || maps.some((q) => q.isError) || (bedId == null && !code && roomId == null && !roomCode)
  return { model, found, building, failed }
}

export function BedSpot3D({ height = 300, start = 'building', ...target }: SpotTarget & { height?: number | string; start?: SpotView }) {
  const { t } = useTranslation('dorm3d')
  const { model, found, building, failed } = useSpot(target)
  const [view, setView] = useState<SpotView>(start)
  const phone = useMediaQuery('(max-width: 640px)')
  const scene = useRef<SceneHandle>(null)
  const whole = view === 'building'

  const bedTag = useCallback((b: MapBed) => `${shortCode(b.code)} · ${t(`bedState.${bedLook(b)}`)}`, [t])
  const here = found?.r.floorNumber
  const floorLabel = useCallback(
    (n: number, female: boolean, free: number) => {
      const base = female ? t('floorFemale', { n }) : t('floor', { n })
      if (n === here) return `${base} · ${t(found?.b ? 'spot.bedHere' : 'spot.roomHere')}`
      return `${base}${free ? ` · ${t('floorFree', { count: free })}` : ''}`
    },
    [t, here, found?.b],
  )
  const label = found?.b?.code ?? found?.r.room.code ?? target.code ?? ''

  return (
    <div className="d3-spot">
      <div className="d3-stage" style={{ height }} aria-label={t(whole ? 'spot.stageBuilding' : 'spot.stage', { code: label })}>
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
              exploded={whole && model.floors.length > 1}
              focusFloor={whole ? null : found.r.floorId}
              selectedRoom={found.r.room.id}
              selectedBed={found.b?.id ?? null}
              overview={whole}
              floorLabel={floorLabel}
              bedTag={bedTag}
              tagScale={phone ? 1.3 : 1}
              onSelectRoom={noop as (r: Room3D | null) => void}
              onHoverRoom={noop as (r: Room3D | null) => void}
              markers
            />
          </Suspense>
        )}
        {model && found && (
          <>
            <div className="tabs d3-spot-view" role="tablist" aria-label={t('spot.view')}>
              <button type="button" role="tab" className="tab" aria-selected={whole} onClick={() => setView('building')}>{t('spot.building')}</button>
              <button type="button" role="tab" className="tab" aria-selected={!whole} onClick={() => setView('room')}>{t('spot.room')}</button>
            </div>
            <SceneDock scene={scene} floorPick={false} touch={phone} />
          </>
        )}
      </div>
      {found && (
        <div className="d3-spot-caption">
          {found.b && <BedIcon look={lookInRoom(found.b, found.r)} size={20} />}
          <b>{found.b?.code ?? found.r.room.code}</b>
          <span className="muted">
            {t('spot.whereBuilding', { building: building?.code ?? '—', floor: found.r.floorNumber, room: found.r.room.code })}
            {found.b && ` · ${t(`bedState.${lookInRoom(found.b, found.r)}`)}`}
          </span>
        </div>
      )}
    </div>
  )
}

/** The bed (or room) in its building, in a dialog: opened from «В здании» next to a bed anywhere in the app. */
export default function Bed3DDialog({ onClose, ...target }: SpotTarget & { onClose: () => void }) {
  const { t } = useTranslation('dorm3d')
  const title = target.code ? t('spot.title', { code: target.code }) : t(target.bedId != null ? 'spot.titleBed' : 'spot.titleRoom')
  return (
    <Modal wide open onClose={onClose} title={title}>
      <BedSpot3D {...target} height="min(64vh, 560px)" />
    </Modal>
  )
}
