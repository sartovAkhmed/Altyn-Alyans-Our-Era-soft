// 3D «Моя койка» for a shift worker: own floor in the same maquette style as the commandant's «Общежитие 3D».
// Data is anonymized on the server (GET my/floor): bed states only, no names of other people.
import { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loading } from '@/brand/components'
import { useCachedQuery } from '@/offline/useCachedQuery'
import type { FloorMap, MapBed } from '@/features/housing-shared'
import { BED_STATUS, bedLook, buildModel, shortCode, type Room3D } from '@/features/dorm-3d/model'
import type { SceneHandle } from '@/features/dorm-3d/Scene'
import { SceneDock } from '@/features/dorm-3d/Controls'
import { BedIcon } from '@/features/dorm-3d/Panels'
import '@/features/dorm-3d/dorm3d.css'

const DormScene = lazy(() => import('@/features/dorm-3d/Scene').then((m) => ({ default: m.DormScene })))

export type MyFloor = Omit<FloorMap, 'floor'> & { floor: FloorMap['floor'] | null; my_bed_id: number | null; my_room_id: number | null }

const noop = () => {}

export function MyBed3D() {
  const { t } = useTranslation('worker')
  const q = useCachedQuery<MyFloor>('my/floor')
  const data = q.data
  const myBed = data?.my_bed_id ?? null
  const [selected, setSelected] = useState<number | null>(myBed)
  const [view, setView] = useState<'bed' | 'floor'>('bed')
  const scene = useRef<SceneHandle>(null)

  const model = useMemo(() => (data?.floor ? buildModel([data as FloorMap]) : null), [data])
  const bedById = useMemo(() => {
    const m = new Map<number, MapBed>()
    data?.rooms.forEach((r) => r.beds.forEach((b) => m.set(b.id, b)))
    return m
  }, [data])
  // First data arrival: fly to the own bed.
  const current = selected ?? (view === 'bed' ? myBed : null)

  const bedTag = useCallback(
    (b: MapBed) => (b.mine ? t('bed3d.yours') : `${shortCode(b.code)} · ${t(`dorm3d:bedState.${bedLook(b)}`)}`),
    [t],
  )
  const onSelectBed = useCallback((id: number) => {
    setSelected(id)
    setView('bed')
  }, [])

  // Tapping a room in the floor view zooms into it (its own bed first, if it is there).
  const onSelectRoom = (r: Room3D | null) => {
    if (!r || !r.room.beds.length) return
    const own = r.room.beds.find((b) => b.id === myBed)
    onSelectBed((own ?? r.room.beds[0]).id)
  }

  if (q.isLoading) return <Loading />
  if (!model || !data?.floor) return null

  const picked = current != null ? bedById.get(current) : undefined
  return (
    <div className="card wk3d">
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="grow">
          <div className="label-accent">{t('bed3d.kicker', { n: data.floor.number })}</div>
          <div style={{ fontSize: 24, fontWeight: 300 }}>{t('bed3d.title')}</div>
        </div>
      </div>
      <div className="tabs wk3d-tabs" role="tablist">
        <button
          role="tab"
          className="tab"
          aria-selected={view === 'bed'}
          onClick={() => {
            setView('bed')
            setSelected(myBed)
          }}
        >
          {t('bed3d.myBed')}
        </button>
        <button
          role="tab"
          className="tab"
          aria-selected={view === 'floor'}
          onClick={() => {
            setView('floor')
            setSelected(null)
            scene.current?.reset()
          }}
        >
          {t('bed3d.floor')}
        </button>
      </div>
      <div className="wk3d-stage">
        <span className="d3-corner tl" />
        <span className="d3-corner tr" />
        <Suspense fallback={<Loading />}>
          <DormScene
            ref={scene}
            model={model}
            mode="occupancy"
            exploded={false}
            focusFloor={null}
            selectedRoom={null}
            selectedBed={current}
            myBedId={myBed}
            floorLabel={(n, female) => (female ? t('dorm3d:floorFemale', { n }) : t('dorm3d:floor', { n }))}
            bedTag={bedTag}
            tagScale={1.6}
            onSelectRoom={onSelectRoom}
            onSelectBed={onSelectBed}
            onHoverRoom={noop as (r: Room3D | null) => void}
          />
        </Suspense>
        <SceneDock scene={scene} touch />
      </div>
      {picked && !picked.mine && (
        <div className="wk3d-picked">
          <span className="d3-legend-chip" style={{ background: BED_STATUS[bedLook(picked)] }} />
          <span className="grow">
            {t('bed3d.bed', { code: picked.code })} · {t(`dorm3d:bedState.${bedLook(picked)}`)}
          </span>
          <button className="btn btn-secondary" onClick={() => setSelected(myBed)}>
            {t('bed3d.back')}
          </button>
        </div>
      )}
      <div className="wk3d-legend">
        <span className="wk3d-legend-item">
          <span className="wk3d-pin" aria-hidden />
          {t('bed3d.yours')}
        </span>
        {(['free', 'booked', 'occupied', 'partner_away', 'guest'] as const).map((k) => (
          <span key={k} className="wk3d-legend-item">
            <BedIcon look={k} size={24} />
            {t(`dorm3d:bedState.${k}`)}
          </span>
        ))}
      </div>
      <div className="muted" style={{ fontSize: 16 }}>
        {t('bed3d.hint')}
      </div>
    </div>
  )
}
