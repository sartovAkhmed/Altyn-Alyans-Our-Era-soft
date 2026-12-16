// Floor map "like a cinema" (SPEC 7, Q44–Q50): commandant places people with rule checks before confirmation.
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, EmptyState, ErrorBox, Loading, Modal, Select } from '@/brand/components'
import {
  BedCard,
  StructureSelect,
  addDays,
  fetchCheck,
  formatRange,
  hasActiveFilters,
  isISODate,
  loadSavedSelection,
  matchesFilters,
  maxDate,
  parsePersonKey,
  personKey,
  samePerson,
  saveSelection,
  todayISO,
  useConfirmBulk,
  usePendingDecisions,
  type MapBed,
  type MapStay,
  type PendingDecision,
  type Person,
  type PersonFilters,
  type Stay,
  type StructureValue,
  DormBar,
} from '@/features/housing-shared'
import { useCandidates, useFloorMap, useLocatePerson, usePersonLookup } from './api'
import type { BedContext } from './bedStyle'
import { FloorPlan } from './FloorPlan'
import { GroupModal, type GroupPair } from './GroupModal'
import { Legend } from './Legend'
import { PendingPanel, decisionKey } from './PendingPanel'
import { PlacementModal, type Placement } from './PlacementModal'
import './floorMap.css'

const DEFAULT_STAY_DAYS = 14

/** A person the commandant is placing: dates and (for a move) the existing stay. */
type Selection = { person: Person; date_from: string; date_to: string; stayId?: number; decisionId?: number }

const numParam = (s: string | null) => (s && /^\d+$/.test(s) ? Number(s) : null)

function fromDecision(d: PendingDecision, date: string): Selection {
  const from = d.date_from ?? date
  return { person: d.person!, date_from: from, date_to: d.date_to ?? addDays(from, DEFAULT_STAY_DAYS), decisionId: d.id }
}

function fromStay(s: Pick<Stay | MapStay, 'id' | 'person' | 'date_from' | 'date_to'>, date: string): Selection {
  const from = maxDate(s.date_from, date)
  return { person: s.person, date_from: from < s.date_to ? from : s.date_from, date_to: s.date_to, stayId: s.id }
}

export default function FloorMapPage() {
  const { t } = useTranslation('floorMap')
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()

  // ---- URL state: ?camp=&building=&floor=&date=&bed=&person=&decision=&room=
  const date = isISODate(params.get('date')) ? params.get('date')! : todayISO()
  const structure: StructureValue = useMemo(
    () => ({ camp: numParam(params.get('camp')), building: numParam(params.get('building')), floor: numParam(params.get('floor')) }),
    [params],
  )
  const openBed = numParam(params.get('bed'))
  const roomParam = numParam(params.get('room'))
  const personRef = useMemo(() => parsePersonKey(params.get('person')), [params])
  const decisionParam = numParam(params.get('decision'))

  const patchParams = useCallback(
    (patch: Record<string, string | number | null | undefined>, replace = true) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === undefined || v === '') next.delete(k)
            else next.set(k, String(v))
          }
          return next
        },
        { replace },
      )
    },
    [setParams],
  )

  // No floor in the URL: a person link (search / decisions) jumps to where the person lives;
  // otherwise (or if the person is not housed) the last selection is restored.
  const restoreSaved = useCallback(() => {
    const s = loadSavedSelection()
    if (s.floor != null || s.camp != null) patchParams({ camp: s.camp, building: s.building, floor: s.floor })
  }, [patchParams])
  useEffect(() => {
    if (params.has('floor') || params.has('camp') || params.has('person')) return
    restoreSaved()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setStructure = useCallback(
    (v: StructureValue) => patchParams({ camp: v.camp, building: v.building, floor: v.floor, bed: null, room: null }),
    [patchParams],
  )

  // ---- Data
  const map = useFloorMap(structure.floor, date)
  const campId = structure.camp ?? map.data?.floor.building.camp_id ?? null
  const pending = usePendingDecisions(campId)
  const decisions = useMemo(() => (pending.data ?? []).filter((d) => d.person), [pending.data])

  // Keep camp/building selects in sync with the floor (links may carry only ?floor=).
  useEffect(() => {
    const f = map.data?.floor
    if (!f || f.id !== structure.floor) return
    if (structure.building !== f.building.id || structure.camp !== f.building.camp_id) {
      patchParams({ camp: f.building.camp_id, building: f.building.id })
    } else saveSelection(structure)
  }, [map.data, structure, patchParams])

  // ---- Selected person (from URL or the pending list)
  const urlDecision = decisions.find((d) => (decisionParam != null ? d.id === decisionParam : samePerson(d.person, personRef)))
  const location = useLocatePerson(personRef, date)
  const lookup = usePersonLookup(personRef, !!personRef && pending.isFetched && !urlDecision && location.isFetched && !location.data)

  // Jump to the floor where the person lives (search / decisions links have no floor).
  const hasFloorParam = params.has('floor')
  useEffect(() => {
    if (!personRef || hasFloorParam || !location.isFetched) return
    if (location.data) patchParams({ floor: location.data.floor, building: null, camp: null })
    else restoreSaved()
  }, [location.data, location.isFetched, personRef, hasFloorParam, patchParams, restoreSaved])

  const urlSelection: Selection | null = useMemo(() => {
    if (!personRef) return null
    if (urlDecision) return fromDecision(urlDecision, date)
    if (location.data) return fromStay(location.data.stay, date)
    if (lookup.data) {
      const from = lookup.data.date_from ?? date
      return { person: lookup.data.person, date_from: from, date_to: lookup.data.date_to ?? addDays(from, DEFAULT_STAY_DAYS) }
    }
    return null
  }, [personRef, urlDecision, location.data, lookup.data, date])

  // Move started from the bed card / drag.
  const [moving, setMoving] = useState<Selection | null>(null)

  // ---- Group mode
  const [groupMode, setGroupMode] = useState(false)
  const [group, setGroup] = useState<Selection[]>([])
  const [pairs, setPairs] = useState<Record<string, MapBed>>({})
  const groupKeys = useMemo(() => new Set(group.map((s) => personKey(s.person))), [group])
  const nextUnpaired = group.find((s) => !pairs[personKey(s.person)])

  const active: Selection | null = moving ?? (groupMode ? (nextUnpaired ?? null) : urlSelection)

  const candidates = useCandidates(
    active && structure.floor != null
      ? { person: { type: active.person.type, id: active.person.id }, date_from: active.date_from, date_to: active.date_to, floor: structure.floor }
      : null,
  )
  const candidateMap = useMemo(() => new Map((candidates.data ?? []).map((c) => [c.bed_id, c])), [candidates.data])

  // ---- Filters
  const [filters, setFilters] = useState<PersonFilters>({})
  const filtering = hasActiveFilters(filters)
  const departments = useMemo(() => {
    const s = new Set<string>()
    map.data?.rooms.forEach((r) =>
      r.beds.forEach((b) => {
        if (b.stay?.person.department) s.add(b.stay.person.department)
        b.partners.forEach((p) => p.department && s.add(p.department))
      }),
    )
    return [...s].sort()
  }, [map.data])

  // ---- Modals
  const [placement, setPlacement] = useState<Placement | null>(null)
  const [groupOpen, setGroupOpen] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const bulk = useConfirmBulk()

  const clearSelection = useCallback(() => {
    setMoving(null)
    patchParams({ person: null, decision: null })
  }, [patchParams])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !placement && !groupOpen && !bulkOpen && openBed == null) clearSelection()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [placement, groupOpen, bulkOpen, openBed, clearSelection])

  const selectDecision = (d: PendingDecision) => {
    setMoving(null)
    patchParams({ person: decisionKey(d), decision: d.id, bed: null }, false)
  }

  const toggleGroup = (d: PendingDecision) => {
    const key = decisionKey(d)
    if (groupKeys.has(key)) {
      setGroup((g) => g.filter((s) => personKey(s.person) !== key))
      setPairs(({ [key]: _drop, ...rest }) => rest)
    } else setGroup((g) => [...g, fromDecision(d, date)])
  }

  const pairOwner = useMemo(() => {
    const m = new Map<number, string>()
    Object.entries(pairs).forEach(([k, b]) => m.set(b.id, k))
    return m
  }, [pairs])

  const onBedClick = (bed: MapBed) => {
    if (groupMode && group.length) {
      const owner = pairOwner.get(bed.id)
      if (owner) setPairs(({ [owner]: _drop, ...rest }) => rest)
      else if (nextUnpaired) setPairs((p) => ({ ...p, [personKey(nextUnpaired.person)]: bed }))
      return
    }
    if (active) {
      setPlacement({
        mode: active.stayId ? 'move' : 'assign',
        person: active.person,
        stayId: active.stayId,
        date_from: active.date_from,
        date_to: active.date_to,
        bed: { id: bed.id, code: bed.code },
      })
      return
    }
    patchParams({ bed: bed.id }, false)
  }

  const contextFor = (bed: MapBed): BedContext => {
    const p = bed.stay?.person
    return {
      selected: pairOwner.has(bed.id) || openBed === bed.id,
      candidateMode: !!active && !!candidates.data,
      candidate: candidateMap.get(bed.id) ?? undefined,
      filteredOut: filtering && (!p || !matchesFilters(p, filters)),
      highlighted: (!!p && samePerson(p, personRef)) || (filtering && !!p && !!filters.q?.trim() && matchesFilters(p, filters)),
    }
  }

  const pairIndex = useMemo(() => {
    const m = new Map<number, string>()
    group.forEach((s, i) => {
      const b = pairs[personKey(s.person)]
      if (b) m.set(b.id, String(i + 1))
    })
    return m
  }, [group, pairs])

  const checkDrop = useCallback(
    (stay: MapStay, bedId: number) => {
      const sel = fromStay(stay, date)
      return fetchCheck(qc, {
        person: { type: stay.person.type, id: stay.person.id },
        bed_id: bedId,
        date_from: sel.date_from,
        date_to: sel.date_to,
        stay_id: stay.id,
      })
    },
    [qc, date],
  )

  const onDrop = useCallback(
    (stay: MapStay, bed: MapBed) => {
      const sel = fromStay(stay, date)
      setPlacement({ mode: 'move', person: stay.person, stayId: stay.id, date_from: sel.date_from, date_to: sel.date_to, bed: { id: bed.id, code: bed.code } })
    },
    [date],
  )

  const groupPairs: GroupPair[] = group
    .filter((s) => pairs[personKey(s.person)])
    .map((s) => ({ person: s.person, date_from: s.date_from, date_to: s.date_to, bed: { id: pairs[personKey(s.person)].id, code: pairs[personKey(s.person)].code } }))

  const proposedOnFloor = useMemo(
    () => map.data?.rooms.reduce((n, r) => n + r.beds.filter((b) => b.stay?.status === 'proposed').length, 0) ?? 0,
    [map.data],
  )

  const floor = map.data?.floor
  const floorStats = useMemo(() => {
    if (!map.data) return null
    const beds = map.data.rooms.flatMap((r) => r.beds)
    return { total: beds.length, taken: beds.filter((b) => b.stay).length }
  }, [map.data])

  return (
    <div>
      <DormBar
        where={<StructureSelect variant="address" value={structure} onChange={setStructure} autoSelect={!personRef || hasFloorParam} />}
        date={date}
        onDate={(d) => patchParams({ date: d })}
      />

      <div className="fm-layout">
        <PendingPanel
          decisions={decisions}
          loading={pending.isLoading}
          error={pending.error}
          activeKey={active && !moving ? personKey(active.person) : null}
          groupMode={groupMode}
          groupKeys={groupKeys}
          onSelect={selectDecision}
          onToggle={toggleGroup}
        />

        <div className="card" style={{ minWidth: 0 }}>
          {active && !groupMode && (
            <div className="fm-selection">
              <strong>{moving ? t('selection.moving') : t('selection.placing')}</strong>
              <span>{active.person.full_name}</span>
              <span className="muted">{formatRange(active.date_from, active.date_to)}</span>
              <span className="grow muted">
                {candidates.isLoading
                  ? t('housing:check.checking')
                  : candidates.data
                    ? t('selection.allowedCount', { count: candidates.data.filter((c) => c.ok).length })
                    : ''}
              </span>
              <Button size="sm" variant="ghost" onClick={clearSelection}>
                {t('selection.clear')}
              </Button>
            </div>
          )}
          {groupMode && (
            <div className="fm-selection">
              <strong>{t('group.mode')}</strong>
              {!group.length && <span className="muted">{t('group.pickPeople')}</span>}
              <div className="fm-pair-list grow">
                {group.map((s, i) => {
                  const b = pairs[personKey(s.person)]
                  return (
                    <Badge key={personKey(s.person)} tone={b ? 'accent' : undefined}>
                      {i + 1}. {s.person.full_name} → {b ? b.code : '?'}
                    </Badge>
                  )
                })}
              </div>
              {nextUnpaired && <span className="muted">{t('group.pickBedFor', { name: nextUnpaired.person.full_name })}</span>}
              <Button size="sm" disabled={!groupPairs.length} onClick={() => setGroupOpen(true)}>
                {t('group.review', { count: groupPairs.length })}
              </Button>
            </div>
          )}
          <ErrorBox error={candidates.error} />

          <div className="fm-floor-head">
            {floorStats && (
              <div className="fm-floor-stat">
                <b>{floorStats.taken}</b>
                <span>{t('floorTaken', { total: floorStats.total, free: floorStats.total - floorStats.taken })}</span>
              </div>
            )}
            {floor?.is_female && <Badge tone="accent">{t('housing:bedState.femaleFloor')}</Badge>}
            {proposedOnFloor > 0 && <Badge tone="primary">{t('proposedOnFloor', { count: proposedOnFloor })}</Badge>}
            <span className="grow" />
            <Button
              size="sm"
              variant={groupMode ? 'accent' : 'secondary'}
              onClick={() => {
                setGroupMode((g) => !g)
                setGroup([])
                setPairs({})
              }}
            >
              {groupMode ? t('group.exit') : t('group.enter')}
            </Button>
            <Button size="sm" onClick={() => setBulkOpen(true)} disabled={campId == null}>
              {t('confirmAll')}
            </Button>
          </div>

          <div className="fm-lens" role="group" aria-label={t('lens.title')}>
            <span className="fm-lens-label">{t('lens.title')}</span>
            <label className="fm-lens-search">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input
                placeholder={t('filters.searchPlaceholder')}
                aria-label={t('filters.search')}
                value={filters.q ?? ''}
                onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
              />
            </label>
            <div className="seg-sm" role="group" aria-label={t('filters.shift')}>
              {([['', 'all'], ['DAY', 'day'], ['NIGHT', 'night']] as const).map(([v, k]) => (
                <button key={k} type="button" aria-pressed={(filters.shift ?? '') === v} onClick={() => setFilters((f) => ({ ...f, shift: v || undefined }))}>{t(`lens.${k}`)}</button>
              ))}
            </div>
            <div className="seg-sm" role="group" aria-label={t('filters.sex')}>
              {([['', 'all'], ['M', 'male'], ['F', 'female']] as const).map(([v, k]) => (
                <button key={k} type="button" aria-pressed={(filters.sex ?? '') === v} title={v ? t(`filters.${k}`) : undefined} onClick={() => setFilters((f) => ({ ...f, sex: v || undefined }))}>{t(`lens.${k}`)}</button>
              ))}
            </div>
            <Select
              className="fm-lens-select"
              aria-label={t('filters.department')}
              value={filters.department ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value || undefined }))}
            >
              <option value="">{t('lens.anyDept')}</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
            {filtering && (
              <Button variant="ghost" size="sm" onClick={() => setFilters({})}>
                {t('filters.reset')}
              </Button>
            )}
          </div>

          {structure.floor == null && <EmptyState>{t('chooseFloor')}</EmptyState>}
          {map.isLoading && <Loading />}
          <ErrorBox error={map.error} />
          {map.data && (
            <FloorPlan
              map={map.data}
              contextFor={contextFor}
              pairLabelFor={(b) => pairIndex.get(b.id)}
              highlightRoom={roomParam}
              onBedClick={onBedClick}
              dragEnabled={!groupMode}
              checkDrop={checkDrop}
              onDrop={onDrop}
            />
          )}
          <div className="fm-foot">
            <Legend />
            <p className="fm-hint">{t('hint')}</p>
          </div>
        </div>
      </div>

      {openBed != null && (
        <BedCard
          bedId={openBed}
          date={date}
          onClose={() => patchParams({ bed: null })}
          onMove={(stay) => {
            patchParams({ bed: null })
            setMoving(fromStay(stay, date))
          }}
        />
      )}

      {placement && (
        <PlacementModal
          placement={placement}
          onClose={() => setPlacement(null)}
          onDone={() => {
            setPlacement(null)
            setMoving(null)
            if (personRef) patchParams({ person: null, decision: null })
          }}
        />
      )}

      {groupOpen && (
        <GroupModal
          pairs={groupPairs}
          onClose={() => setGroupOpen(false)}
          onDone={() => {
            setGroupOpen(false)
            setGroup([])
            setPairs({})
          }}
        />
      )}

      <Modal
        open={bulkOpen}
        onClose={() => {
          setBulkOpen(false)
          bulk.reset()
        }}
        title={t('bulk.title')}
        footer={
          bulk.isSuccess ? (
            <Button
              onClick={() => {
                setBulkOpen(false)
                bulk.reset()
              }}
            >
              {t('common:close')}
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setBulkOpen(false)}>
                {t('common:cancel')}
              </Button>
              <Button loading={bulk.isPending} onClick={() => bulk.mutate({ camp: campId })}>
                {t('confirmAll')}
              </Button>
            </>
          )
        }
      >
        {bulk.isSuccess ? (
          <div className="alert alert-norm">{t('bulk.done', { count: bulk.data.confirmed })}</div>
        ) : (
          <p>{t('bulk.text')}</p>
        )}
        <ErrorBox error={bulk.error} />
      </Modal>
    </div>
  )
}
