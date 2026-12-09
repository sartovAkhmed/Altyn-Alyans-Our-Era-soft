import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Card, ErrorBox, Field, Loading, Modal } from '@/brand/components'
import { ApiError } from '@/api/client'
import { useBeds, useBuildings, useCamps, useFloors, useRooms, useSetRoomStatus, useStructureMutations, type Building, type Camp, type CrudResource, type Floor, type Room } from './api'
import { FormModal, type FieldSpec } from './FormModal'

type Editing = { resource: CrudResource; id?: number; initial: Record<string, unknown>; fields: FieldSpec[]; title: string }

function NodeRow({ level, label, open, onToggle, actions, badges }: { level: number; label: ReactNode; open?: boolean; onToggle?: () => void; actions?: ReactNode; badges?: ReactNode }) {
  return (
    <div className="row" style={{ padding: `4px 0 4px ${level * 20}px`, borderBottom: '1px solid var(--c-bed-free)' }}>
      {onToggle ? (
        <button className="btn btn-ghost btn-sm" onClick={onToggle} aria-expanded={open} style={{ width: 28, padding: 0 }}>{open ? '▾' : '▸'}</button>
      ) : (
        <span style={{ width: 28 }} />
      )}
      <span className="grow">{label}</span>
      {badges}
      {actions}
    </div>
  )
}

export default function Tree() {
  const { t } = useTranslation('structure')
  const camps = useCamps()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [statusRoom, setStatusRoom] = useState<Room | null>(null)
  const [reason, setReason] = useState('')
  const mutCamp = useStructureMutations('camps')
  const mutBuilding = useStructureMutations('buildings')
  const mutFloor = useStructureMutations('floors')
  const mutRoom = useStructureMutations('rooms')
  const mutBed = useStructureMutations('beds')
  const setStatus = useSetRoomStatus()
  const muts = { camps: mutCamp, buildings: mutBuilding, floors: mutFloor, rooms: mutRoom, beds: mutBed, 'building-departments': mutCamp }
  const m = editing ? muts[editing.resource] : null

  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const tog = (k: string) => setExpanded((e) => ({ ...e, [k]: !e[k] }))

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

  const del = (resource: CrudResource, id: number) => {
    if (window.confirm(t('confirmDelete'))) muts[resource].remove.mutate(id)
  }
  const delError = [mutCamp, mutBuilding, mutFloor, mutRoom, mutBed].map((x) => x.remove.error).find(Boolean)

  return (
    <div className="col">
      {delError && (
        <div className="alert alert-alarm">
          {delError instanceof ApiError && delError.code === 'in_use' ? t('inUse') : <ErrorBox error={delError} />}
        </div>
      )}
      <ErrorBox error={setStatus.error} />
      <Card
        title={t('tabs.tree')}
        actions={<Button size="sm" onClick={() => setEditing({ resource: 'camps', initial: {}, fields: fCamp, title: t('addCamp') })}>{t('addCamp')}</Button>}
      >
        {camps.isLoading && <Loading />}
        <ErrorBox error={camps.error} />
        {camps.data?.map((c) => (
          <CampNode key={c.id} camp={c} expanded={expanded} tog={tog}
            onEdit={() => setEditing({ resource: 'camps', id: c.id, initial: { ...c }, fields: fCamp, title: t('edit') })}
            onDelete={() => del('camps', c.id)}
            onAddBuilding={() => setEditing({ resource: 'buildings', initial: { camp: c.id }, fields: fBuilding, title: t('addBuilding') })}
            renderBuilding={(b) => (
              <BuildingNode key={b.id} b={b} expanded={expanded} tog={tog}
                onEdit={() => setEditing({ resource: 'buildings', id: b.id, initial: { ...b }, fields: fBuilding, title: t('edit') })}
                onDelete={() => del('buildings', b.id)}
                onAddFloor={() => setEditing({ resource: 'floors', initial: { building: b.id }, fields: fFloor, title: t('addFloor') })}
                renderFloor={(f) => (
                  <FloorNode key={f.id} f={f} expanded={expanded} tog={tog}
                    onEdit={() => setEditing({ resource: 'floors', id: f.id, initial: { ...f }, fields: fFloor, title: t('edit') })}
                    onDelete={() => del('floors', f.id)}
                    onAddRoom={() => setEditing({ resource: 'rooms', initial: { floor: f.id }, fields: fRoom, title: t('addRoom') })}
                    onRoomEdit={(r) => setEditing({ resource: 'rooms', id: r.id, initial: { ...r }, fields: fRoom, title: t('edit') })}
                    onRoomDelete={(r) => del('rooms', r.id)}
                    onRoomStatus={(r) => { setReason(''); setStatusRoom(r) }}
                    onAddBed={(r) => mutBed.create.mutate({ room: r.id })}
                    onBedDelete={(id) => del('beds', id)}
                  />
                )}
              />
            )}
          />
        ))}
      </Card>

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

function Actions({ onEdit, onDelete, extra }: { onEdit?: () => void; onDelete?: () => void; extra?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <span className="row">
      {extra}
      {onEdit && <Button size="sm" variant="ghost" onClick={onEdit}>{t('edit')}</Button>}
      {onDelete && <Button size="sm" variant="ghost" onClick={onDelete}>{t('delete')}</Button>}
    </span>
  )
}

function CampNode({ camp, expanded, tog, onEdit, onDelete, onAddBuilding, renderBuilding }: { camp: Camp; expanded: Record<string, boolean>; tog: (k: string) => void; onEdit: () => void; onDelete: () => void; onAddBuilding: () => void; renderBuilding: (b: Building) => ReactNode }) {
  const { t } = useTranslation('structure')
  const k = `c${camp.id}`
  const b = useBuildings(camp.id, !!expanded[k])
  return (
    <>
      <NodeRow level={0} open={expanded[k]} onToggle={() => tog(k)} label={<b>{camp.name}</b>} actions={<Actions onEdit={onEdit} onDelete={onDelete} extra={<Button size="sm" variant="secondary" onClick={onAddBuilding}>+ {t('addBuilding')}</Button>} />} />
      {expanded[k] && b.isLoading && <Loading />}
      {expanded[k] && b.data?.map(renderBuilding)}
    </>
  )
}

function BuildingNode({ b, expanded, tog, onEdit, onDelete, onAddFloor, renderFloor }: { b: Building; expanded: Record<string, boolean>; tog: (k: string) => void; onEdit: () => void; onDelete: () => void; onAddFloor: () => void; renderFloor: (f: Floor) => ReactNode }) {
  const { t } = useTranslation('structure')
  const k = `b${b.id}`
  const floors = useFloors(expanded[k] ? b.id : undefined)
  return (
    <>
      <NodeRow level={1} open={expanded[k]} onToggle={() => tog(k)} label={<>{b.code} {b.name && <span className="muted">{b.name}</span>}</>} badges={b.is_guest_default ? <Badge tone="orange">{t('guestDefault')}</Badge> : null} actions={<Actions onEdit={onEdit} onDelete={onDelete} extra={<Button size="sm" variant="secondary" onClick={onAddFloor}>+ {t('addFloor')}</Button>} />} />
      {expanded[k] && floors.data?.map(renderFloor)}
    </>
  )
}

function FloorNode({ f, expanded, tog, onEdit, onDelete, onAddRoom, onRoomEdit, onRoomDelete, onRoomStatus, onAddBed, onBedDelete }: {
  f: Floor; expanded: Record<string, boolean>; tog: (k: string) => void; onEdit: () => void; onDelete: () => void; onAddRoom: () => void
  onRoomEdit: (r: Room) => void; onRoomDelete: (r: Room) => void; onRoomStatus: (r: Room) => void; onAddBed: (r: Room) => void; onBedDelete: (id: number) => void
}) {
  const { t } = useTranslation('structure')
  const k = `f${f.id}`
  const rooms = useRooms({ floor: f.id }, !!expanded[k])
  return (
    <>
      <NodeRow level={2} open={expanded[k]} onToggle={() => tog(k)} label={t('floorN', { n: f.number })} badges={f.is_female ? <Badge tone="yellow">{t('female')}</Badge> : null} actions={<Actions onEdit={onEdit} onDelete={onDelete} extra={<Button size="sm" variant="secondary" onClick={onAddRoom}>+ {t('addRoom')}</Button>} />} />
      {expanded[k] && rooms.data?.map((r) => (
        <RoomNode key={r.id} r={r} open={!!expanded[`r${r.id}`]} onToggle={() => tog(`r${r.id}`)} onEdit={() => onRoomEdit(r)} onDelete={() => onRoomDelete(r)} onStatus={() => onRoomStatus(r)} onAddBed={() => onAddBed(r)} onBedDelete={onBedDelete} />
      ))}
    </>
  )
}

function RoomNode({ r, open, onToggle, onEdit, onDelete, onStatus, onAddBed, onBedDelete }: { r: Room; open: boolean; onToggle: () => void; onEdit: () => void; onDelete: () => void; onStatus: () => void; onAddBed: () => void; onBedDelete: (id: number) => void }) {
  const { t } = useTranslation('structure')
  const beds = useBeds(open ? r.id : undefined)
  return (
    <>
      <NodeRow level={3} open={open} onToggle={onToggle} label={<>{r.code} <span className="muted">{t('bedsOf', { n: r.beds_count, cap: r.capacity })}</span></>}
        badges={r.status === 'repair' ? <Badge tone="alarm">{t('repair')}</Badge> : null}
        actions={<Actions onEdit={onEdit} onDelete={onDelete} extra={<><Button size="sm" variant="secondary" onClick={onStatus}>{r.status === 'repair' ? t('backToWork') : t('toRepair')}</Button><Button size="sm" variant="secondary" onClick={onAddBed}>+ {t('addBed')}</Button></>} />} />
      {open && beds.data?.map((b) => (
        <NodeRow key={b.id} level={4} label={b.code} actions={<Actions onDelete={() => onBedDelete(b.id)} />} />
      ))}
    </>
  )
}
