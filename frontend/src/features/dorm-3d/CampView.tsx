// «Весь лагерь» in 3D: all buildings of the camp on one site plan, on a date. Data: buildings of the camp,
// floors of the camp and the floor map of every floor (the same cache as the building view).
import { Suspense, lazy, useMemo, useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api } from '@/api/client'
import { EmptyState, ErrorBox, Loading } from '@/brand/components'
import { housingKeys, useBuildings, type Floor, type FloorMap } from '@/features/housing-shared'
import { BED_STATUS, buildModel, type ViewMode } from './model'
import { campLayout, type CampBuilding } from './campLayout'
import type { SceneHandle } from './Scene'
import { SceneDock, useSceneKeys } from './Controls'
import { useMediaQuery } from './useMediaQuery'

const CampScene = lazy(() => import('./CampScene').then((m) => ({ default: m.CampScene })))

export function CampView({ camp, date, mode, onOpen }: { camp: number; date: string; mode: ViewMode; onOpen: (building: number, room?: number) => void }) {
  const { t } = useTranslation('dorm3d')
  const scene = useRef<SceneHandle>(null)
  const phone = useMediaQuery('(max-width: 640px)')
  const keys = useSceneKeys(scene)
  const [hot, setHot] = useState<number | null>(null)
  const buildings = useBuildings(camp)
  const floors = useQuery({ queryKey: ['floors', 'camp', camp], queryFn: () => api.get<Floor[]>('floors', { camp }) })
  const maps = useQueries({
    queries: (floors.data ?? []).map((f) => ({
      queryKey: housingKeys.floorMap(f.id, date),
      queryFn: () => api.get<FloorMap>(`floors/${f.id}/map`, { date }),
    })),
  })
  const ready = !!buildings.data && !!floors.data && maps.every((q) => q.data)
  const key = maps.map((q) => q.dataUpdatedAt).join(',')
  const layout = useMemo(() => {
    if (!ready) return null
    const byBuilding = new Map<number, FloorMap[]>()
    for (const q of maps) byBuilding.set(q.data!.floor.building.id, [...(byBuilding.get(q.data!.floor.building.id) ?? []), q.data!])
    const list: CampBuilding[] = (buildings.data ?? [])
      .filter((b) => byBuilding.has(b.id))
      .map((b) => ({ id: b.id, code: b.code, name: b.name, model: buildModel(byBuilding.get(b.id)!) }))
    return campLayout(list)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, buildings.data])

  const error = buildings.error ?? floors.error ?? maps.find((q) => q.error)?.error
  const loading = !layout && !error

  return (
    <div className="d3-body">
      <div className="d3-stage" tabIndex={0} onKeyDown={keys} aria-label={t('camp.stage')}>
        <span className="d3-corner tl" />
        <span className="d3-corner tr" />
        <span className="d3-corner bl" />
        <span className="d3-corner br" />
        <ErrorBox error={error} />
        {loading && <Loading />}
        {layout && layout.buildings.length === 0 && <EmptyState>{t('camp.empty')}</EmptyState>}
        {layout && layout.buildings.length > 0 && (
          <>
            <Suspense fallback={<Loading />}>
              <CampScene ref={scene} camp={layout} mode={mode} hot={hot} onOpen={onOpen} onHover={setHot}
                caption={(b) => `${b.model.busyBeds} / ${b.model.beds}`} />
            </Suspense>
            <div className="d3-hud">
              <span className="caps">{t('hud.busy')}</span>
              <span className="num d3-hud-value">
                {layout.busyBeds}
                <span className="d3-hud-of"> / {layout.beds}</span>
              </span>
              <span className="muted">{t('hud.free', { n: layout.freeBeds })}</span>
            </div>
            <div className="d3-camp-legend">
              {(['free', 'booked', 'occupied', 'partner_away', 'guest', 'repair', 'broken'] as const).map((k) => (
                <span key={k} className="d3-camp-legend-item">
                  <span className="d3-legend-chip" style={{ background: BED_STATUS[k] }} />
                  {t(`bedState.${k}`)}
                </span>
              ))}
            </div>
            <SceneDock scene={scene} touch={phone} />
          </>
        )}
      </div>

      <aside className="d3-panel">
        <div className="d3-camp-list">
          <div className="caps">{t('camp.title')}</div>
          <p className="muted">{t('camp.hint')}</p>
          {layout?.buildings.map((b) => {
            const pct = b.model.beds ? Math.round((b.model.busyBeds / b.model.beds) * 100) : 0
            return (
              <button key={b.id} type="button" className={`d3-camp-row ${hot === b.id ? 'hot' : ''}`}
                onMouseEnter={() => setHot(b.id)} onMouseLeave={() => setHot(null)} onClick={() => onOpen(b.id)}>
                <span className="d3-camp-code">{b.code}</span>
                <span className="grow">
                  <span className="d3-camp-bar"><span style={{ width: `${pct}%` }} /></span>
                  <span className="muted d3-small">
                    {t('camp.line', { floors: b.model.floors.length, busy: b.model.busyBeds, beds: b.model.beds, free: b.model.freeBeds })}
                  </span>
                </span>
                <span className="num">{pct}%</span>
              </button>
            )
          })}
        </div>
      </aside>
    </div>
  )
}
