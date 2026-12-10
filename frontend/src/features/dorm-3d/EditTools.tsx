// Editing the building right in 3D (superadmin, commandant): add a floor or a room, add or take away beds,
// repair, delete. Every action goes through the regular structure API; the 3D updates from the refreshed maps.
// Before a destructive step the confirm says what will happen (and when the server will refuse it).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { Button, ErrorBox } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { useAuth } from '@/app/auth'
import { useSetRoomStatus, useStructureMutations } from '@/features/structure/api'
import type { Building3D, Floor3D, Room3D } from './model'
import { nextRoomCode } from './campLayout'

export function useCanEditStructure(): boolean {
  const { me } = useAuth()
  return me?.role === 'superadmin' || me?.role === 'commandant'
}

function Problem({ error }: { error: unknown }) {
  const { t } = useTranslation('dorm3d')
  if (!error) return null
  if (error instanceof ApiError && error.code === 'in_use') return <div className="alert alert-alarm">{t('edit.inUse')}</div>
  return <ErrorBox error={error} />
}

/** Toolbar part: «+ Этаж» for the building, «+ Комната» / «Удалить этаж» for the focused floor. */
export function BuildingEditBar({ buildingId, buildingCode, model, focus, onRoomCreated, onFloorDeleted }: {
  buildingId: number
  buildingCode: string
  model: Building3D
  focus: Floor3D | null
  onRoomCreated: (roomId: number, floorId: number) => void
  onFloorDeleted: () => void
}) {
  const { t } = useTranslation('dorm3d')
  const floors = useStructureMutations('floors')
  const rooms = useStructureMutations('rooms')
  const top = Math.max(0, ...model.floors.map((f) => f.number))

  const addRoom = async (f: Floor3D) => {
    const code = nextRoomCode(f.rooms.map((r) => r.room.code), `${buildingCode}-${f.number}01`)
    const created = (await rooms.create.mutateAsync({ floor: f.id, code, capacity: 2 })) as { id: number }
    onRoomCreated(created.id, f.id)
  }
  const delFloor = async (f: Floor3D) => {
    const ok = await confirmDialog({
      title: t('edit.delFloorQ', { n: f.number }),
      text: f.rooms.length ? t('edit.delFloorRooms', { rooms: f.rooms.length, beds: f.beds }) : t('edit.delFloorEmpty'),
      ok: t('edit.delete'),
      danger: true,
    })
    if (ok) floors.remove.mutate(f.id, { onSuccess: onFloorDeleted })
  }

  return (
    <div className="d3-edit-bar">
      <span className="caps d3-edit-tag">{t('edit.mode')}</span>
      <Button size="sm" variant="secondary" loading={floors.create.isPending} onClick={() => floors.create.mutate({ building: buildingId, number: top + 1 })}>
        + {t('edit.addFloor', { n: top + 1 })}
      </Button>
      {focus ? (
        <>
          <Button size="sm" loading={rooms.create.isPending} onClick={() => void addRoom(focus)}>+ {t('edit.addRoom', { n: focus.number })}</Button>
          <Button size="sm" variant="ghost" onClick={() => void delFloor(focus)}>{t('edit.delFloor', { n: focus.number })}</Button>
        </>
      ) : (
        <span className="muted d3-small">{t('edit.pickFloor')}</span>
      )}
      <Problem error={floors.create.error ?? floors.remove.error ?? rooms.create.error} />
    </div>
  )
}

/** Side panel part for the open room: beds ±, repair, delete. */
export function RoomEditBar({ r, onDeleted }: { r: Room3D; onDeleted: () => void }) {
  const { t } = useTranslation('dorm3d')
  const beds = useStructureMutations('beds')
  const rooms = useStructureMutations('rooms')
  const status = useSetRoomStatus()
  const [reason, setReason] = useState('')
  const repair = r.room.status === 'repair'
  // Only a free bed can be taken away; the last one in the list first, like the server does.
  const spare = [...r.room.beds].reverse().find((b) => b.state === 'free' && !b.booked)

  const removeBed = async () => {
    if (!spare) return
    const ok = await confirmDialog({ title: t('edit.delBedQ', { code: spare.code }), text: t('edit.delBedText'), ok: t('edit.delete'), danger: true })
    if (ok) beds.remove.mutate(spare.id)
  }
  const toggleRepair = async () => {
    const ok = await confirmDialog({
      title: repair ? t('edit.unrepairQ', { code: r.room.code }) : t('edit.repairQ', { code: r.room.code }),
      text: repair ? t('edit.unrepairText') : r.busy ? t('edit.repairBusy', { n: r.busy }) : t('edit.repairText'),
      ok: repair ? t('edit.unrepair') : t('edit.repair'),
      danger: !repair,
    })
    if (ok) status.mutate({ id: r.room.id, status: repair ? 'active' : 'repair', reason: reason || t('edit.reasonDefault') })
  }
  const removeRoom = async () => {
    const ok = await confirmDialog({
      title: t('edit.delRoomQ', { code: r.room.code }),
      text: r.busy ? t('edit.delRoomBusy', { n: r.busy }) : t('edit.delRoomText', { beds: r.room.beds.length }),
      ok: t('edit.delete'),
      danger: true,
    })
    if (ok) rooms.remove.mutate(r.room.id, { onSuccess: onDeleted })
  }

  return (
    <div className="d3-room-edit">
      <div className="caps">{t('edit.room')}</div>
      <div className="d3-room-edit-beds">
        <Button size="sm" variant="secondary" disabled={!spare} loading={beds.remove.isPending} onClick={() => void removeBed()} title={spare ? undefined : t('edit.noSpare')}>
          − {t('edit.bed')}
        </Button>
        <span className="num d3-room-edit-count">{r.room.beds.length}</span>
        <Button size="sm" variant="secondary" loading={beds.create.isPending} onClick={() => beds.create.mutate({ room: r.room.id })}>
          + {t('edit.bed')}
        </Button>
      </div>
      {!repair && (
        <input className="input" placeholder={t('edit.reason')} value={reason} onChange={(e) => setReason(e.target.value)} aria-label={t('edit.reason')} />
      )}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Button size="sm" variant={repair ? 'secondary' : 'ghost'} loading={status.isPending} onClick={() => void toggleRepair()}>
          {repair ? t('edit.unrepair') : t('edit.repair')}
        </Button>
        <Button size="sm" variant="ghost" loading={rooms.remove.isPending} onClick={() => void removeRoom()}>{t('edit.delRoom')}</Button>
      </div>
      <Problem error={beds.create.error ?? beds.remove.error ?? rooms.remove.error ?? status.error} />
    </div>
  )
}
