// Editing the building right in 3D (superadmin, commandant of the camp): floors, rooms and beds.
// Every action goes through the regular structure API (services write the audit log); the 3D updates from the
// refreshed maps. Before an action the commandant sees what will happen and which rule applies (editRules.ts);
// an action the server would refuse is disabled with the reason shown.
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { Button, ErrorBox } from '@/brand/components'
import { confirmDialog } from '@/brand/Confirm'
import { useAuth } from '@/app/auth'
import type { MapBed } from '@/features/housing-shared'
import { useSetBedStatus, useSetRoomStatus, useStructureMutations } from '@/features/structure/api'
import type { Building3D, Floor3D, Room3D } from './model'
import { nextRoomCode } from './campLayout'
import { BedIcon } from './Panels'
import {
  bedStatus,
  bedStatusChecks,
  blocked,
  capacityChecks,
  deleteBedChecks,
  deleteFloorChecks,
  deleteRoomChecks,
  femaleChecks,
  firstBlock,
  floorNumberChecks,
  roomCodeChecks,
  roomRepairChecks,
  type BedStatus,
  type Check,
} from './editRules'

/** PATCH body for the structure API: id plus the changed fields. */
const patch = (id: number, body: Record<string, unknown>) => ({ id, ...body })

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

/** What the action will do, line by line: green — fine, orange — a consequence, red — not allowed (with the rule). */
export function ChecksView({ checks }: { checks: Check[] }) {
  const { t } = useTranslation('dorm3d')
  return (
    <ul className="d3-checks">
      {checks.filter((c) => c.key !== 'same').map((c, i) => (
        <li key={i} className={`d3-check ${c.tone}`}>
          <span className="d3-check-dot" aria-hidden />
          <span className="grow">{t(`edit.check.${c.key}`, c.params ?? {})}</span>
          {c.rule && <span className="d3-check-rule" title={t('edit.rule', { code: c.rule })}>{c.rule}</span>}
        </li>
      ))}
    </ul>
  )
}

/** Confirm with the rule check inside; resolves false without asking when the check blocks the action. */
async function ask(title: ReactNode, checks: Check[], ok: string, danger = false): Promise<boolean> {
  if (blocked(checks)) return false
  return confirmDialog({ title, text: <ChecksView checks={checks} />, ok, danger })
}

/** Reason a button is disabled: the first blocking check, as a tooltip. */
function useWhy() {
  const { t } = useTranslation('dorm3d')
  return (checks: Check[]) => {
    const b = firstBlock(checks)
    return b && b.key !== 'same' ? t(`edit.check.${b.key}`, b.params ?? {}) : undefined
  }
}

/** Toolbar: «+ Этаж» for the building; number, «женский», «+ Комната» and delete for the focused floor. */
export function BuildingEditBar({ buildingId, buildingCode, model, focus, onRoomCreated, onFloorDeleted }: {
  buildingId: number
  buildingCode: string
  model: Building3D
  focus: Floor3D | null
  onRoomCreated: (roomId: number, floorId: number) => void
  onFloorDeleted: () => void
}) {
  const { t } = useTranslation('dorm3d')
  const why = useWhy()
  const floors = useStructureMutations('floors')
  const rooms = useStructureMutations('rooms')
  const top = Math.max(0, ...model.floors.map((f) => f.number))
  const [num, setNum] = useState('')
  useEffect(() => setNum(focus ? String(focus.number) : ''), [focus])

  const addRoom = async (f: Floor3D) => {
    const code = nextRoomCode(f.rooms.map((r) => r.room.code), `${buildingCode}-${f.number}01`)
    const created = (await rooms.create.mutateAsync({ floor: f.id, code, capacity: 2 })) as { id: number }
    onRoomCreated(created.id, f.id)
  }
  const delChecks = focus ? deleteFloorChecks(focus) : []
  const delFloor = async (f: Floor3D) => {
    if (await ask(t('edit.delFloorQ', { n: f.number }), delChecks, t('edit.delete'), true)) floors.remove.mutate(f.id, { onSuccess: onFloorDeleted })
  }
  const numChecks = focus ? floorNumberChecks(Number(num), model, focus.id) : []
  const renumber = async (f: Floor3D) => {
    if (await ask(t('edit.renumberQ', { n: f.number }), numChecks, t('edit.save'))) floors.update.mutate(patch(f.id, { number: Number(num) }))
  }
  const femChecks = focus ? femaleChecks(focus, !focus.isFemale) : []
  const toggleFemale = async (f: Floor3D) => {
    const title = f.isFemale ? t('edit.maleQ', { n: f.number }) : t('edit.femaleQ', { n: f.number })
    if (await ask(title, femChecks, t('edit.apply'))) floors.update.mutate(patch(f.id, { is_female: !f.isFemale }))
  }

  return (
    <div className="d3-edit-bar">
      <span className="caps d3-edit-tag">{t('edit.mode')}</span>
      <Button size="sm" variant="secondary" loading={floors.create.isPending} onClick={() => floors.create.mutate({ building: buildingId, number: top + 1 })}>
        + {t('edit.addFloor', { n: top + 1 })}
      </Button>
      {focus ? (
        <>
          <span className="d3-sep" />
          <label className="d3-edit-field">
            <span className="caps">{t('edit.floorNumber')}</span>
            <input className="input d3-edit-num" type="number" value={num} onChange={(e) => setNum(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !blocked(numChecks) && void renumber(focus)} />
          </label>
          {num !== String(focus.number) && (
            <Button size="sm" disabled={blocked(numChecks)} title={why(numChecks)} loading={floors.update.isPending} onClick={() => void renumber(focus)}>
              {t('edit.save')}
            </Button>
          )}
          <Button size="sm" variant={focus.isFemale ? 'secondary' : 'ghost'} aria-pressed={focus.isFemale} disabled={blocked(femChecks)}
            title={why(femChecks)} onClick={() => void toggleFemale(focus)}>
            {focus.isFemale ? t('edit.makeMale') : t('edit.makeFemale')}
          </Button>
          <Button size="sm" loading={rooms.create.isPending} onClick={() => void addRoom(focus)}>+ {t('edit.addRoom', { n: focus.number })}</Button>
          <Button size="sm" variant="ghost" disabled={blocked(delChecks)} title={why(delChecks)} onClick={() => void delFloor(focus)}>
            {t('edit.delFloor', { n: focus.number })}
          </Button>
        </>
      ) : (
        <span className="muted d3-small">{t('edit.pickFloor')}</span>
      )}
      <Problem error={floors.create.error ?? floors.update.error ?? floors.remove.error ?? rooms.create.error} />
    </div>
  )
}

/** Side panel for the open room: number, beds, repair, delete; and the selected bed's own status. */
export function RoomEditBar({ r, floor, selectedBed, onDeleted }: { r: Room3D; floor?: Floor3D; selectedBed: number | null; onDeleted: () => void }) {
  const { t } = useTranslation('dorm3d')
  const why = useWhy()
  const rooms = useStructureMutations('rooms')
  const status = useSetRoomStatus()
  const [reason, setReason] = useState('')
  const [code, setCode] = useState(r.room.code)
  useEffect(() => setCode(r.room.code), [r.room.code])
  const repair = r.room.status === 'repair'
  const beds = r.room.beds.length

  const codeChecks = roomCodeChecks(code, floor, r.room.id)
  const rename = async () => {
    if (await ask(t('edit.renameQ', { code: r.room.code }), codeChecks, t('edit.save'))) rooms.update.mutate(patch(r.room.id, { code: code.trim() }))
  }
  const less = capacityChecks(r, beds - 1)
  const more = capacityChecks(r, beds + 1)
  const setCapacity = async (to: number, checks: Check[]) => {
    // Adding a bed needs no confirm; taking one away shows which bed goes.
    if (to > beds || (await ask(t('edit.lessQ', { code: r.room.code }), checks, t('edit.delete'), true))) rooms.update.mutate(patch(r.room.id, { capacity: to }))
  }
  const repairChecks = roomRepairChecks(r, !repair)
  const toggleRepair = async () => {
    const title = repair ? t('edit.unrepairQ', { code: r.room.code }) : t('edit.repairQ', { code: r.room.code })
    if (await ask(title, repairChecks, repair ? t('edit.unrepair') : t('edit.repair'), !repair))
      status.mutate({ id: r.room.id, status: repair ? 'active' : 'repair', reason: reason || t('edit.reasonDefault') })
  }
  const delChecks = deleteRoomChecks(r)
  const removeRoom = async () => {
    if (await ask(t('edit.delRoomQ', { code: r.room.code }), delChecks, t('edit.delete'), true)) rooms.remove.mutate(r.room.id, { onSuccess: onDeleted })
  }
  const bed = selectedBed != null ? r.room.beds.find((b) => b.id === selectedBed) : undefined

  return (
    <div className="d3-room-edit">
      <div className="caps">{t('edit.room')}</div>
      <div className="d3-edit-inline">
        <input className="input" value={code} onChange={(e) => setCode(e.target.value)} aria-label={t('edit.roomCode')}
          onKeyDown={(e) => e.key === 'Enter' && !blocked(codeChecks) && void rename()} />
        {code !== r.room.code && (
          <Button size="sm" disabled={blocked(codeChecks)} title={why(codeChecks)} loading={rooms.update.isPending} onClick={() => void rename()}>
            {t('edit.save')}
          </Button>
        )}
      </div>
      {code !== r.room.code && <ChecksView checks={codeChecks} />}
      <div className="d3-room-edit-beds">
        <Button size="sm" variant="secondary" disabled={blocked(less)} title={why(less)} loading={rooms.update.isPending} onClick={() => void setCapacity(beds - 1, less)}>
          − {t('edit.bed')}
        </Button>
        <span className="num d3-room-edit-count" title={t('edit.capacity')}>{beds}</span>
        <Button size="sm" variant="secondary" disabled={blocked(more)} loading={rooms.update.isPending} onClick={() => void setCapacity(beds + 1, more)}>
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
        <Button size="sm" variant="ghost" disabled={blocked(delChecks)} title={why(delChecks)} loading={rooms.remove.isPending} onClick={() => void removeRoom()}>
          {t('edit.delRoom')}
        </Button>
      </div>
      {bed ? <BedEditBar bed={bed} roomBeds={beds} roomRepair={repair} /> : <div className="muted d3-small">{t('edit.pickBed')}</div>}
      <Problem error={rooms.update.error ?? rooms.remove.error ?? status.error} />
    </div>
  )
}

const STATUSES: BedStatus[] = ['active', 'repair', 'broken']

/** One bed: in service / repair / broken (H5), or delete it. */
function BedEditBar({ bed, roomBeds, roomRepair }: { bed: MapBed; roomBeds: number; roomRepair: boolean }) {
  const { t } = useTranslation('dorm3d')
  const why = useWhy()
  const set = useSetBedStatus()
  const beds = useStructureMutations('beds')
  const cur = bedStatus(bed)
  const change = async (to: BedStatus) => {
    const checks = bedStatusChecks(bed, to)
    if (await ask(t(`edit.bedTo.${to}Q`, { code: bed.code }), checks, t('edit.apply'), to !== 'active'))
      set.mutate({ id: bed.id, status: to, reason: t(`edit.bedTo.${to}`) })
  }
  const delChecks = deleteBedChecks(bed, roomBeds)
  const remove = async () => {
    if (await ask(t('edit.delBedQ', { code: bed.code }), delChecks, t('edit.delete'), true)) beds.remove.mutate(bed.id)
  }
  return (
    <div className="d3-bed-edit">
      <div className="row" style={{ gap: 8 }}>
        <BedIcon look={cur === 'active' ? 'free' : cur} size={20} />
        <span className="caps">{t('edit.bedKicker', { code: bed.code })}</span>
      </div>
      <div className="tabs d3-bed-status" role="radiogroup" aria-label={t('edit.bedStatus')}>
        {STATUSES.map((s) => (
          <button key={s} type="button" role="radio" className={`tab d3-bed-status-${s}`} aria-checked={cur === s}
            disabled={set.isPending} onClick={() => cur !== s && void change(s)}>
            {t(`edit.bedTo.${s}`)}
          </button>
        ))}
      </div>
      {roomRepair && <div className="muted d3-small">{t('edit.roomIsRepair')}</div>}
      <Button size="sm" variant="ghost" disabled={blocked(delChecks)} title={why(delChecks)} loading={beds.remove.isPending} onClick={() => void remove()}>
        {t('edit.delBed')}
      </Button>
      {blocked(delChecks) && <div className="muted d3-small">{why(delChecks)}</div>}
      <Problem error={set.error ?? beds.remove.error} />
    </div>
  )
}
