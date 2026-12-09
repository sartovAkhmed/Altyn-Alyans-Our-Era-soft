import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { colors } from '@/brand/tokens'
import { formatRange, formatRule, ShiftMark, type CheckResult, type FloorMap, type MapBed, type MapRoom, type MapStay } from '@/features/housing-shared'
import { bedVisual, type BedContext, type DragHint } from './bedStyle'
import { bedColumns, computeLayout, type PlacedRoom } from './layout'
import { Cross } from './Legend'

type DragData = { stay: MapStay; bedId: number }
type Hint = { hint: Exclude<DragHint, 'checking'>; text: string }

/** Text of a check result: first hard violation, else soft warnings. */
export function checkHintText(r: CheckResult): string {
  if (r.violations.length) return formatRule(r.violations[0].rule_code, r.violations[0].text)
  return r.warnings.map((w) => formatRule(w.rule_code, w.text)).join('; ')
}

type BedProps = {
  bed: MapBed
  ctx: BedContext
  pairLabel?: string
  dragEnabled: boolean
  dragHintText?: string
  onClick: (bed: MapBed) => void
}

const Bed = memo(function Bed({ bed, ctx, pairLabel, dragEnabled, dragHintText, onClick }: BedProps) {
  const { t } = useTranslation('housing')
  const drop = useDroppable({ id: `bed-${bed.id}`, data: { bedId: bed.id } })
  const drag = useDraggable({
    id: `drag-${bed.id}`,
    disabled: !dragEnabled || !bed.stay,
    data: bed.stay ? ({ stay: bed.stay, bedId: bed.id } satisfies DragData) : undefined,
  })
  const { setNodeRef: setDropRef } = drop
  const { setNodeRef: setDragRef } = drag
  const setRef = useCallback(
    (el: HTMLButtonElement | null) => {
      setDropRef(el)
      setDragRef(el)
    },
    [setDropRef, setDragRef],
  )
  const v = bedVisual(bed, ctx)
  const person = bed.stay?.person
  const title = [
    bed.code,
    t(`bedState.${bed.state}`),
    person && `${person.full_name}${person.tab_number ? ` (${person.tab_number})` : ''}`,
    bed.stay && `${formatRange(bed.stay.date_from, bed.stay.date_to)} · ${t(`stayStatus.${bed.stay.status}`)}`,
    bed.next_stay && `→ ${bed.next_stay.person.full_name} ${formatRange(bed.next_stay.date_from, bed.next_stay.date_to)}`,
    !person && bed.partners.length > 0 && bed.partners.map((p) => p.full_name).join(' / '),
    dragHintText,
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <button
      ref={setRef}
      {...drag.attributes}
      {...drag.listeners}
      type="button"
      className={`fm-bed ${drag.isDragging ? 'dragging' : ''}`}
      data-bed-id={bed.id}
      data-state={bed.state}
      title={title}
      aria-label={title}
      aria-pressed={ctx.selected}
      onClick={() => onClick(bed)}
      style={{
        background: v.fill,
        borderColor: v.stroke,
        borderStyle: v.dashed ? 'dashed' : 'solid',
        color: v.text,
        opacity: v.opacity,
        boxShadow: v.ring ? `0 0 0 3px ${v.ring}` : undefined,
      }}
    >
      {v.crossed && <Cross color={colors.white} />}
      {bed.number}
      {bed.next_stay && <span className="fm-bed-next" />}
      {ctx.candidate?.ok && ctx.candidate.score != null && <span className="fm-bed-score">{ctx.candidate.score}</span>}
      {pairLabel && <span className="fm-bed-pair">{pairLabel}</span>}
    </button>
  )
})

function occupiedCount(room: MapRoom) {
  return room.beds.filter((b) => b.state === 'occupied' || b.state === 'guest').length
}

function Room({
  placed,
  highlighted,
  children,
}: {
  placed: PlacedRoom
  highlighted: boolean
  children: ReactNode
}) {
  const { t } = useTranslation('floorMap')
  const { room, side, col } = placed
  return (
    <div
      className={`fm-room ${side} ${room.status === 'repair' ? 'repair' : ''} ${highlighted ? 'highlight' : ''}`}
      style={{ gridColumn: col + 1, gridRow: side === 'top' ? 1 : 3 }}
      data-room-id={room.id}
    >
      <div className="fm-room-head">
        <span className="fm-room-code">{room.code}</span>
        {room.status === 'repair' ? (
          <span className="text-alarm" style={{ fontSize: 12 }}>
            {t('housing:bedState.repair')}
          </span>
        ) : (
          <span style={{ fontSize: 12 }}>
            <ShiftMark shift={room.shift} />
          </span>
        )}
        <span className="fm-room-meta" title={t('room.capacityTitle')}>
          {occupiedCount(room)}/{room.capacity}
        </span>
      </div>
      <div className="fm-beds" style={{ gridTemplateColumns: `repeat(${bedColumns(room.capacity)}, 44px)` }}>
        {children}
      </div>
    </div>
  )
}

export type FloorPlanProps = {
  map: FloorMap
  contextFor: (bed: MapBed) => BedContext
  pairLabelFor?: (bed: MapBed) => string | undefined
  highlightRoom?: number | null
  onBedClick: (bed: MapBed) => void
  dragEnabled: boolean
  checkDrop: (stay: MapStay, bedId: number) => Promise<CheckResult>
  onDrop: (stay: MapStay, bed: MapBed) => void
}

export function FloorPlan({ map, contextFor, pairLabelFor, highlightRoom, onBedClick, dragEnabled, checkDrop, onDrop }: FloorPlanProps) {
  const { t } = useTranslation('floorMap')
  const layout = useMemo(() => computeLayout(map.rooms), [map.rooms])
  const bedsById = useMemo(() => new Map(map.rooms.flatMap((r) => r.beds.map((b) => [b.id, b] as const))), [map.rooms])
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const [drag, setDrag] = useState<DragData | null>(null)
  const [overBed, setOverBed] = useState<number | null>(null)
  const [hints, setHints] = useState<Record<number, Hint>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dragRef = useRef<DragData | null>(null)

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])

  const onDragStart = (e: DragStartEvent) => {
    const d = e.active.data.current as DragData | undefined
    if (!d) return
    dragRef.current = d
    setDrag(d)
    setHints({})
  }

  const onDragOver = (e: DragOverEvent) => {
    const id = (e.over?.data.current as { bedId?: number } | undefined)?.bedId ?? null
    setOverBed(id)
    if (timer.current) clearTimeout(timer.current)
    const d = dragRef.current
    if (!d || id == null || id === d.bedId || hints[id]) return
    // Debounced: only check the bed the pointer rests on. Results are cached per bed by TanStack Query.
    timer.current = setTimeout(async () => {
      let hint: Hint
      try {
        const r = await checkDrop(d.stay, id)
        hint = { hint: r.ok ? 'ok' : 'bad', text: checkHintText(r) }
      } catch (err) {
        hint = { hint: 'bad', text: err instanceof ApiError ? err.display : String(err) }
      }
      if (dragRef.current === d) setHints((h) => ({ ...h, [id]: hint }))
    }, 180)
  }

  const reset = () => {
    if (timer.current) clearTimeout(timer.current)
    dragRef.current = null
    setDrag(null)
    setOverBed(null)
  }

  const onDragEnd = (e: DragEndEvent) => {
    const d = dragRef.current
    const id = (e.over?.data.current as { bedId?: number } | undefined)?.bedId
    reset()
    const target = id != null ? bedsById.get(id) : undefined
    if (d && target && target.id !== d.bedId) onDrop(d.stay, target)
  }

  const ctxFor = (bed: MapBed): BedContext => {
    const base = contextFor(bed)
    if (!drag || bed.id === drag.bedId) return base
    if (bed.id === overBed) return { ...base, dragHint: hints[bed.id]?.hint ?? 'checking' }
    if (hints[bed.id]) return { ...base, dragHint: hints[bed.id].hint }
    return base
  }

  const overHint = overBed != null ? hints[overBed] : undefined
  const overCode = overBed != null ? bedsById.get(overBed)?.code : undefined

  const renderRoom = (p: PlacedRoom) => (
    <Room key={p.room.id} placed={p} highlighted={highlightRoom === p.room.id}>
      {[...p.room.beds]
        .sort((a, b) => a.number - b.number)
        .map((bed) => (
          <Bed
            key={bed.id}
            bed={bed}
            ctx={ctxFor(bed)}
            pairLabel={pairLabelFor?.(bed)}
            dragEnabled={dragEnabled}
            dragHintText={drag ? hints[bed.id]?.text : undefined}
            onClick={onBedClick}
          />
        ))}
    </Room>
  )

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={reset}>
      {drag && (
        <div className={`fm-drag-banner ${overHint?.hint ?? ''}`} role="status">
          {drag.stay.person.full_name}
          {overCode && drag.bedId !== overBed ? ` → ${overCode}: ` : ` — ${t('drag.hint')}`}
          {overCode && drag.bedId !== overBed && (overHint ? overHint.text || t('drag.allowed') : t('housing:check.checking'))}
        </div>
      )}
      <div className="fm-plan-wrap">
        {map.rooms.length === 0 ? (
          <div className="muted">{t('noRooms')}</div>
        ) : (
          <div className="fm-plan" style={{ gridTemplateColumns: `repeat(${Math.max(1, layout.columns)}, minmax(104px, max-content))` }}>
            {layout.top.map(renderRoom)}
            <div className="fm-corridor">{t('corridor')}</div>
            {layout.bottom.map(renderRoom)}
          </div>
        )}
      </div>
      <DragOverlay dropAnimation={null}>{drag ? <div className="fm-drag-chip">{drag.stay.person.full_name}</div> : null}</DragOverlay>
    </DndContext>
  )
}
