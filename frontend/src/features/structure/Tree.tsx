// «Структура»: camp → buildings (left) → selected building as a cross-section, top floor first, rooms as tiles.
// A room opens in a side sheet: beds, repair, edit, delete. Every count comes from the same three queries.
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, EmptyState, ErrorBox, Field, Loading, Modal, Select, Toggle } from '@/brand/components'
import { ApiError } from '@/api/client'
import { useBeds, useBuildings, useCampFloors, useCamps, useRooms, useSetRoomStatus, useStructureMutations, type Building, type CrudResource, type Floor, type Room } from './api'
import { Building3DView } from './Building3DView'
import { confirmDialog } from '@/brand/Confirm'
import { FormModal, type FieldSpec } from './FormModal'
import { FloorPlan } from './PlanEditor'
import { SettingsBar, usePlace } from './SettingsBar'

type Editing = { resource: CrudResource; id?: number; initial: Record<string, unknown>; fields: FieldSpec[]; title: string }

export default function Tree() {
  const { t } = useTranslation('structure')
  const camps = useCamps()
  const place = usePlace(camps.data)
  const camp = place.camp
  const buildings = useBuildings(camp?.id, !!camp)
  const floors = useCampFloors(camp?.id)
  const rooms = useRooms({ camp: camp?.id }, !!camp)
  const building = buildings.data?.find((b) => b.id === place.buildingParam) ?? buildings.data?.[0]
  const [roomId, setRoomId] = useState<number | null>(null)
  const [focusFloorSel, setFocusFloor] = useState<number | null>(null)
  const [bedId, setBedId] = useState<number | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  /** Open a room next to the 3D; from the plan or the list below, bring the 3D into view first. */
  const openRoom = (id: number, scroll = false) => {
    setRoomId(id)
    setBedId(null)
    if (scroll) stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  const room = rooms.data?.find((r) => r.id === roomId) ?? null

  const [editing, setEditing] = useState<Editing | null>(null)
  const [statusRoom, setStatusRoom] = useState<Room | null>(null)
  const [reason, setReason] = useState('')
  const muts = {
    camps: useStructureMutations('camps'),
    buildings: useStructureMutations('buildings'),
    floors: useStructureMutations('floors'),
    rooms: useStructureMutations('rooms'),
    beds: useStructureMutations('beds'),
  }
  const setStatus = useSetRoomStatus()
  const m = editing ? muts[editing.resource as keyof typeof muts] : null

  const fCamp: FieldSpec[] = [
    { key: 'name', label: t('fields.name'), required: true },
    { key: 'code', label: t('fields.code'), required: true },
    { key: 'shift_warning_minutes', label: t('fields.shiftWarning'), type: 'number' },
  ]
  const fBuilding: FieldSpec[] = [
    { key: 'code', label: t('fields.code'), required: true },
    { key: 'name', label: t('fields.name') },
    { key: 'purpose', label: t('fields.purpose') },
    { key: 'is_guest_default', label: t('fields.guestDefault'), type: 'checkbox' },
  ]
  const fFloor: FieldSpec[] = [
    { key: 'number', label: t('fields.number'), type: 'number', required: true },
    { key: 'is_female', label: t('fields.female'), type: 'checkbox' },
  ]
  const fRoom: FieldSpec[] = [
    { key: 'code', label: t('fields.code'), required: true },
    { key: 'capacity', label: t('fields.capacity'), type: 'number', required: true },
  ]

  const del = async (resource: keyof typeof muts, id: number, what: string, after?: () => void) => {
    const ok = await confirmDialog({ title: t('deleteQ', { what }), text: t(`deleteText.${resource}`), ok: t('common:delete'), danger: true })
    if (ok) muts[resource].remove.mutate(id, { onSuccess: after })
  }
  const delError = Object.values(muts).map((x) => x.remove.error).find(Boolean)

  // Counts per building and floor, from the camp-wide lists.
  const stats = useMemo(() => {
    const floorOf = new Map((floors.data ?? []).map((f) => [f.id, f]))
    const perBuilding = new Map<number, { floors: number; rooms: number; beds: number; repair: number }>()
    const perFloor = new Map<number, Room[]>()
    for (const f of floors.data ?? []) {
      const s = perBuilding.get(f.building) ?? { floors: 0, rooms: 0, beds: 0, repair: 0 }
      s.floors += 1
      perBuilding.set(f.building, s)
    }
    for (const r of rooms.data ?? []) {
      const f = floorOf.get(r.floor)
      if (!f) continue
      const s = perBuilding.get(f.building)!
      s.rooms += 1
      s.beds += r.beds_count
      if (r.status === 'repair') s.repair += 1
      perFloor.set(r.floor, [...(perFloor.get(r.floor) ?? []), r])
    }
    const total = { buildings: buildings.data?.length ?? 0, floors: floors.data?.length ?? 0, rooms: rooms.data?.length ?? 0, beds: 0, repair: 0 }
    for (const s of perBuilding.values()) { total.beds += s.beds; total.repair += s.repair }
    return { perBuilding, perFloor, total }
  }, [floors.data, rooms.data, buildings.data])

  const buildingFloors = (floors.data ?? []).filter((f) => f.building === building?.id).sort((a, b) => b.number - a.number)
  const focusFloor = buildingFloors.find((f) => f.id === focusFloorSel) ?? null
  const addRoom = (f: Floor) => setEditing({ resource: 'rooms', initial: { floor: f.id, code: nextRoomCode(building!, f, stats.perFloor.get(f.id) ?? []), capacity: 3 }, fields: fRoom, title: t('addRoomT', { n: f.number }) })
  const loading = camps.isLoading || buildings.isLoading || floors.isLoading || rooms.isLoading

  return (
    <div className="col st">
      <SettingsBar
        where={camp && (
          <span className="addr">
            <Select variant="address" aria-label={t('camp')} value={camp.id} onChange={(e) => { place.set({ camp: Number(e.target.value), building: null }); setFocusFloor(null); setRoomId(null) }}>
              {camps.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            {!!buildings.data?.length && building && (
              <>
                <span className="addr-sep">/</span>
                <Select variant="address" aria-label={t('building')} value={building.id} onChange={(e) => { place.set({ building: Number(e.target.value) }); setFocusFloor(null); setRoomId(null) }}>
                  {buildings.data.map((b) => <option key={b.id} value={b.id}>{label(b) ? `${b.code} · ${label(b)}` : b.code}</option>)}
                </Select>
              </>
            )}
          </span>
        )}
        meta={camp && (
          <>
            <span className="set-stats">
              {t('statsLine', { b: stats.total.buildings, f: stats.total.floors, r: stats.total.rooms, beds: stats.total.beds })}
              {stats.total.repair > 0 && <b className="set-alarm"> · {t('repairRooms', { count: stats.total.repair })}</b>}
            </span>
            <span className="set-actions">
              <button type="button" className="st-link" onClick={() => setEditing({ resource: 'buildings', initial: { camp: camp.id }, fields: fBuilding, title: t('addBuildingT') })}>+ {t('addBuilding')}</button>
              <button type="button" className="st-link" onClick={() => setEditing({ resource: 'camps', initial: {}, fields: fCamp, title: t('addCamp') })}>+ {t('campWord')}</button>
              <button type="button" className="st-link" onClick={() => setEditing({ resource: 'camps', id: camp.id, initial: { ...camp }, fields: fCamp, title: t('editCamp') })}>{t('editCamp')}</button>
              <button type="button" className="st-link" onClick={() => void del('camps', camp.id, camp.name, () => place.set({ camp: null, building: null }))}>{t('deleteCamp')}</button>
            </span>
          </>
        )}
      />
      {delError && (
        <div className="alert alert-alarm">
          {delError instanceof ApiError && delError.code === 'in_use' ? t('inUse') : <ErrorBox error={delError} />}
        </div>
      )}
      <ErrorBox error={camps.error ?? buildings.error ?? floors.error ?? rooms.error ?? setStatus.error} />
      {loading && <Loading />}
      {camp && !loading && buildings.data?.length === 0 && <EmptyState>{t('noBuildings')}</EmptyState>}

      {camp && !loading && (
        <div>
          <section className="st-detail">
            {!building ? (
              <EmptyState>{t('pickBuilding')}</EmptyState>
            ) : (
              <>
                <header className="st-detail-head">
                  <div className="grow">
                    <div className="caps">{t('building')}</div>
                    <h2>{building.code}{label(building) && <span> · {label(building)}</span>}</h2>
                    <div className="st-detail-tags">
                      <span className="muted">{(() => { const s2 = stats.perBuilding.get(building.id); return t('bMeta', { floors: s2?.floors ?? 0, rooms: s2?.rooms ?? 0, beds: s2?.beds ?? 0 }) })()}</span>
                      {building.is_guest_default && <Badge tone="accent">{t('guestDefault')}</Badge>}
                      {!!stats.perBuilding.get(building.id)?.repair && <Badge tone="alarm">{t('repairN', { count: stats.perBuilding.get(building.id)!.repair })}</Badge>}
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ resource: 'buildings', id: building.id, initial: { ...building }, fields: fBuilding, title: t('editBuilding') })}>{t('edit')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => void del('buildings', building.id, t('whatBuilding', { code: building.code }), () => place.set({ building: null }))}>{t('common:delete')}</Button>
                  <Button size="sm" onClick={() => setEditing({ resource: 'floors', initial: { building: building.id, number: (buildingFloors[0]?.number ?? 0) + 1 }, fields: fFloor, title: t('addFloorT') })}>+ {t('addFloor')}</Button>
                </header>
                {buildingFloors.length === 0 ? (
                  <EmptyState>{t('noFloors')}</EmptyState>
                ) : (
                  <Building3DView floors={buildingFloors} focusFloor={focusFloor?.id ?? null} onFocusFloor={setFocusFloor}
                    selectedRoom={room?.id ?? null} onSelectRoom={openRoom} selectedBed={bedId} stageRef={stageRef}
                    side={room && (
                      <RoomPanel room={room} floor={floors.data?.find((f) => f.id === room.floor)} onClose={() => { setRoomId(null); setBedId(null) }}
                        selectedBed={bedId} onSelectBed={setBedId}
                        onEdit={() => setEditing({ resource: 'rooms', id: room.id, initial: { ...room }, fields: fRoom, title: t('editRoom', { code: room.code }) })}
                        onDelete={() => void del('rooms', room.id, t('whatRoom', { code: room.code }), () => setRoomId(null))}
                        onStatus={() => { setReason(''); setStatusRoom(room) }}
                        onAddBed={() => muts.beds.create.mutate({ room: room.id })}
                        onBedDelete={(b) => void del('beds', b.id, t('whatBed', { code: b.code }), () => setBedId(null))}
                        addingBed={muts.beds.create.isPending}
                        bedError={muts.beds.create.error}
                      />
                    )}
                  />
                )}
                {focusFloor ? (
                  <div className="st-floor-edit">
                    <div className="st-floor-edit-head">
                      <div className="grow">
                        <div className="caps">{t('floorPlanOf')}</div>
                        <h3>{t('floorN', { n: focusFloor.number })}{focusFloor.is_female && <Badge tone="primary">{t('female')}</Badge>}</h3>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => setEditing({ resource: 'floors', id: focusFloor.id, initial: { ...focusFloor }, fields: fFloor, title: t('editFloor', { n: focusFloor.number }) })}>{t('edit')}</Button>
                      <Button size="sm" variant="ghost" onClick={() => void del('floors', focusFloor.id, t('whatFloor', { n: focusFloor.number }), () => setFocusFloor(null))}>{t('common:delete')}</Button>
                      <Button size="sm" onClick={() => addRoom(focusFloor)}>+ {t('addRoom')}</Button>
                    </div>
                    <FloorPlan floorId={focusFloor.id} onOpen={(r) => openRoom(r.id, true)} />
                  </div>
                ) : (
                  buildingFloors.length > 0 && (
                    <div className="st-floors">
                      {buildingFloors.map((f) => (
                        <FloorRow key={f.id} f={f} rooms={stats.perFloor.get(f.id) ?? []}
                          onOpen={(r) => openRoom(r.id, true)}
                          onFocus={() => setFocusFloor(f.id)}
                          onEdit={() => setEditing({ resource: 'floors', id: f.id, initial: { ...f }, fields: fFloor, title: t('editFloor', { n: f.number }) })}
                          onDelete={() => void del('floors', f.id, t('whatFloor', { n: f.number }))}
                          onAddRoom={() => addRoom(f)}
                        />
                      ))}
                    </div>
                  )
                )}
              </>
            )}
          </section>
        </div>
      )}

      {editing && m && (
        <FormModal
          title={editing.title}
          fields={editing.fields}
          initial={editing.initial}
          pending={m.create.isPending || m.update.isPending}
          error={m.create.error ?? m.update.error}
          onClose={() => setEditing(null)}
          onSubmit={(values) => {
            const body = { ...(editing.id ? {} : editing.initial), ...values }
            if (editing.id) m.update.mutate({ id: editing.id, ...body }, { onSuccess: () => setEditing(null) })
            else m.create.mutate(body, { onSuccess: () => setEditing(null) })
          }}
        />
      )}

      <Modal
        open={!!statusRoom}
        onClose={() => setStatusRoom(null)}
        title={statusRoom?.status === 'repair' ? t('backToWork') : t('toRepair')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatusRoom(null)}>{t('common:cancel')}</Button>
            <Button
              variant={statusRoom?.status === 'repair' ? 'primary' : 'danger'}
              loading={setStatus.isPending}
              disabled={statusRoom?.status !== 'repair' && !reason.trim()}
              onClick={() => statusRoom && setStatus.mutate({ id: statusRoom.id, status: statusRoom.status === 'repair' ? 'active' : 'repair', reason }, { onSuccess: () => setStatusRoom(null) })}
            >
              {t('common:confirm')}
            </Button>
          </>
        }
      >
        {statusRoom?.status !== 'repair' && <div className="alert" style={{ marginBottom: 12 }}>{t('repairWarning')}</div>}
        <Field label={t('common:reason')}>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </div>
  )
}

/** Human name of a building, skipping a name that only repeats the code. */
const label = (b: Building) => [b.name, b.purpose].find((x) => x && x.trim() && x.trim() !== b.code) ?? ''

/** Suggest the next room code on the floor: Л1-103 after Л1-101/Л1-102, else <building>-<floor>01. */
function nextRoomCode(b: Building, f: Floor, rooms: Room[]): string {
  const nums = rooms.map((r) => /^(.*?)(\d+)$/.exec(r.code)).filter(Boolean) as RegExpExecArray[]
  if (nums.length) {
    const last = nums.reduce((a, x) => (Number(x[2]) > Number(a[2]) ? x : a))
    return `${last[1]}${String(Number(last[2]) + 1).padStart(last[2].length, '0')}`
  }
  return `${b.code}-${f.number}01`
}

function FloorRow({ f, rooms, onOpen, onFocus, onEdit, onDelete, onAddRoom }: { f: Floor; rooms: Room[]; onOpen: (r: Room) => void; onFocus: () => void; onEdit: () => void; onDelete: () => void; onAddRoom: () => void }) {
  const { t } = useTranslation('structure')
  const sorted = [...rooms].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  const beds = rooms.reduce((s, r) => s + r.beds_count, 0)
  return (
    <div className={`st-floor ${f.is_female ? 'female' : ''}`}>
      <div className="st-floor-side">
        <b>{f.number}</b>
        <span>{t('floorWord')}</span>
      </div>
      <div className="st-floor-main">
        <div className="st-floor-head">
          <span className="st-floor-meta">{t('fMeta', { rooms: rooms.length, beds })}</span>
          {f.is_female && <Badge tone="primary">{t('female')}</Badge>}
          <span className="grow" />
          <button type="button" className="st-link" onClick={onFocus}>{t('openPlan')}</button>
          <button type="button" className="st-link" onClick={onEdit}>{t('edit')}</button>
          <button type="button" className="st-link" onClick={onDelete}>{t('common:delete')}</button>
        </div>
        <div className="st-rooms">
          {sorted.map((r) => (
            <button key={r.id} type="button" className={`st-room ${r.status === 'repair' ? 'repair' : ''} ${r.beds_count < r.capacity ? 'short' : ''}`} onClick={() => onOpen(r)}
              title={t('bedsOf', { n: r.beds_count, cap: r.capacity })}>
              <span className="st-room-code">{r.code}</span>
              <span className="st-room-beds" aria-hidden>
                {Array.from({ length: Math.max(r.capacity, r.beds_count) }, (_, i) => <i key={i} className={i < r.beds_count ? 'on' : ''} />)}
              </span>
              {r.status === 'repair' && <span className="st-room-flag">{t('repair')}</span>}
            </button>
          ))}
          <button type="button" className="st-room st-room-add" onClick={onAddRoom}>+ {t('addRoom')}</button>
        </div>
      </div>
    </div>
  )
}

function RoomPanel({ room, floor, onClose, selectedBed, onSelectBed, onEdit, onDelete, onStatus, onAddBed, onBedDelete, addingBed, bedError }: {
  room: Room; floor?: Floor; onClose: () => void; selectedBed: number | null; onSelectBed: (id: number | null) => void
  onEdit: () => void; onDelete: () => void; onStatus: () => void
  onAddBed: () => void; onBedDelete: (b: { id: number; code: string }) => void; addingBed: boolean; bedError: unknown
}) {
  const { t } = useTranslation('structure')
  const beds = useBeds(room.id)
  const full = room.beds_count >= room.capacity
  return (
    <aside className="st-room-panel" aria-label={t('roomT', { code: room.code })}>
      <div className="st-room-panel-head">
        <div className="grow">
          <div className="caps">{floor ? (floor.is_female ? `${t('floorN', { n: floor.number })} · ${t('female')}` : t('floorN', { n: floor.number })) : t('roomWord')}</div>
          <h3>{room.code}</h3>
        </div>
        <button type="button" className="sheet-close" onClick={onClose} aria-label={t('common:close')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <div className="st-summary compact">
        <div className="st-stat"><b>{room.capacity}</b><span>{t('places')}</span></div>
        <div className={`st-stat ${full ? '' : 'alarm'}`}><b>{room.beds_count}</b><span>{t('cnt.beds')}</span></div>
      </div>
      {!full && <div className="alert st-panel-alert">{t('bedsMissing', { count: room.capacity - room.beds_count })}</div>}

      <div className="st-panel-block">
        <div className="row"><span className="caps grow">{t('bedsTitle')}</span><Button size="sm" variant="secondary" loading={addingBed} onClick={onAddBed}>+ {t('addBed')}</Button></div>
        <ErrorBox error={bedError} />
        {beds.isLoading && <Loading />}
        <div className="st-beds">
          {beds.data?.map((b) => (
            <span key={b.id} className={`st-bed ${selectedBed === b.id ? 'on' : ''}`}>
              <button type="button" className="st-bed-name" aria-pressed={selectedBed === b.id} title={t('showBed')} onClick={() => onSelectBed(selectedBed === b.id ? null : b.id)}>{b.code}</button>
              <button type="button" className="st-bed-x" aria-label={`${t('common:delete')} ${b.code}`} onClick={() => onBedDelete(b)}>×</button>
            </span>
          ))}
          {beds.data?.length === 0 && <span className="muted">{t('noBeds')}</span>}
        </div>
        {!!beds.data?.length && <span className="st-panel-note">{t('bedHint')}</span>}
      </div>

      <div className="st-repair">
        <Toggle checked={room.status === 'repair'} onChange={onStatus} label={t('inRepair')} />
        <span className="muted">{room.status === 'repair' ? t('repairOnHint') : t('repairOffHint')}</span>
      </div>

      <div className="st-room-panel-foot">
        <Button size="sm" variant="ghost" onClick={onDelete}>{t('common:delete')}</Button>
        <span className="grow" />
        <Button size="sm" variant="secondary" onClick={onEdit}>{t('editRoomBtn')}</Button>
      </div>
    </aside>
  )
}
