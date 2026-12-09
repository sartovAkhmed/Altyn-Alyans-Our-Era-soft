import { DndContext, PointerSensor, useDraggable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, EmptyState, ErrorBox, Loading } from '@/brand/components'
import { colors } from '@/brand/tokens'
import { useRoomPosition, useRooms, type Room } from './api'
import { CORRIDOR_H, dropPosition, layoutRooms, ROOM_H, ROOM_W, STEP, type PlacedRoom } from './planLayout'

function DraggableRoom({ room, placed, onOpen }: { room: Room; placed: PlacedRoom; onOpen?: (r: Room) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: room.id })
  const top = placed.side === 'top' ? 0 : ROOM_H + CORRIDOR_H
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => onOpen?.(room)}
      style={{
        position: 'absolute',
        left: placed.x,
        top,
        width: ROOM_W,
        height: ROOM_H,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        background: room.status === 'repair' ? colors.alarm : colors.white,
        color: room.status === 'repair' ? colors.white : colors.black,
        border: `2px solid ${isDragging ? colors.orange : colors.darkGray}`,
        borderRadius: 8,
        padding: 6,
        cursor: 'grab',
        touchAction: 'none',
        zIndex: isDragging ? 5 : 1,
        userSelect: 'none',
        fontSize: 13,
      }}
    >
      <b>{room.code}</b>
      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginTop: 4 }}>
        {Array.from({ length: room.capacity }).map((_, i) => (
          <span key={i} style={{ width: 12, height: 12, background: i < room.beds_count ? colors.darkGray : colors.bedFree, border: `1px solid ${colors.lightGray}` }} />
        ))}
      </div>
    </div>
  )
}

/** Drag editor of one floor: rooms on both sides of the corridor, a drop saves the position at once. */
export function FloorPlan({ floorId, onOpen }: { floorId: number; onOpen?: (r: Room) => void }) {
  const { t } = useTranslation('structure')
  const rooms = useRooms({ floor: floorId }, true)
  const save = useRoomPosition()
  const [local, setLocal] = useState<Record<number, { x: number; side: 'top' | 'bottom' }>>({})
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const placed = useMemo(() => {
    const base = layoutRooms(rooms.data ?? [])
    return base.map((p) => (local[p.id] ? { ...p, ...local[p.id] } : p))
  }, [rooms.data, local])

  const onDragEnd = (e: DragEndEvent) => {
    const id = Number(e.active.id)
    const cur = placed.find((p) => p.id === id)
    if (!cur) return
    const next = dropPosition(cur, e.delta.x, e.delta.y)
    setLocal((l) => ({ ...l, [id]: next }))
    save.mutate({ id, plan_x: Math.round(next.x / STEP), plan_y: 0, plan_side: next.side }, { onSuccess: () => setLocal((l) => { const { [id]: _drop, ...rest } = l; void _drop; return rest }) })
  }

  const width = Math.max(640, ...placed.map((p) => p.x + ROOM_W + 32))
  const height = ROOM_H * 2 + CORRIDOR_H

  const autoReset = async () => {
    for (const r of rooms.data ?? []) await save.mutateAsync({ id: r.id, plan_x: null as unknown as number, plan_y: null as unknown as number, plan_side: '' })
  }

  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row">
        <span className="muted grow">{t('planHint')}</span>
        <Button size="sm" variant="secondary" onClick={() => void autoReset()} loading={save.isPending} disabled={!rooms.data?.length}>{t('autoLayout')}</Button>
      </div>
      <ErrorBox error={save.error ?? rooms.error} />
      {rooms.isLoading && <Loading />}
      {rooms.data?.length === 0 && <EmptyState>{t('noRooms')}</EmptyState>}
      {rooms.data && rooms.data.length > 0 && (
        <div style={{ overflowX: 'auto', padding: 4 }}>
          <DndContext sensors={sensors} onDragEnd={onDragEnd}>
            <div style={{ position: 'relative', width, height, background: colors.surface, borderRadius: 8 }}>
              <div style={{ position: 'absolute', left: 0, right: 0, top: ROOM_H, height: CORRIDOR_H, background: colors.bedFree, textAlign: 'center', lineHeight: `${CORRIDOR_H}px`, color: colors.gray, letterSpacing: 4 }}>
                {t('corridor')}
              </div>
              {rooms.data.map((r) => {
                const p = placed.find((x) => x.id === r.id)
                return p ? <DraggableRoom key={r.id} room={r} placed={p} onOpen={onOpen} /> : null
              })}
            </div>
          </DndContext>
        </div>
      )}
    </div>
  )
}
