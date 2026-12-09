// Occupancy calendar "beds × dates" (SPEC 7, Q46). Virtualized rows, absolutely positioned bars.
import { useLayoutEffect, useMemo, useState, type UIEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, EmptyState, ErrorBox, Field, Loading, PageHeader } from '@/brand/components'
import {
  StructureSelect,
  addDays,
  dateRange,
  diffDays,
  formatDate,
  formatRange,
  isWeekend,
  loadSavedSelection,
  personKey,
  todayISO,
  type StructureValue,
} from '@/features/housing-shared'
import { useTimeline, type TimelineBed, type TimelineItem } from './api'
import { barGeometry, shortageRuns, visibleRows } from './geometry'
import './timeline.css'

const ROW_H = 28
const HEAD_H = 44
const LABEL_W = 180
const ZOOMS = [16, 28, 44]

export default function TimelinePage() {
  const { t } = useTranslation('timeline')
  const navigate = useNavigate()
  const today = todayISO()
  const [structure, setStructure] = useState<StructureValue>(() => ({ ...loadSavedSelection(), floor: null, building: null }))
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(addDays(today, 30))
  const [dayW, setDayW] = useState(28)
  const [q, setQ] = useState('')
  const tl = useTimeline({ camp: structure.camp, building: structure.building, from, to })

  const days = useMemo(() => dateRange(from, to), [from, to])
  const data = tl.data
  const itemsByBed = useMemo(() => {
    const m = new Map<number, TimelineItem[]>()
    data?.items.forEach((i) => m.set(i.bed_id, [...(m.get(i.bed_id) ?? []), i]))
    return m
  }, [data])

  const beds = useMemo(() => {
    const all = data?.beds ?? []
    const s = q.trim().toLowerCase()
    if (!s) return all
    return all.filter(
      (b) =>
        b.code.toLowerCase().includes(s) ||
        b.room_code.toLowerCase().includes(s) ||
        itemsByBed.get(b.id)?.some((i) => i.person.full_name.toLowerCase().includes(s) || i.person.tab_number?.includes(s)),
    )
  }, [data, q, itemsByBed])

  const shortages = useMemo(() => data?.shortages ?? [], [data])
  const shortageKinds = useMemo(() => [...new Set(shortages.filter((s) => s.missing > 0).map((s) => s.kind))], [shortages])
  const runs = useMemo(() => shortageRuns(shortages), [shortages])

  // Virtualization
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportH, setViewportH] = useState(600)
  useLayoutEffect(() => {
    const el = scroller
    if (!el) return
    setViewportH(el.clientHeight || 600)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setViewportH(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [scroller])
  const bodyOffset = HEAD_H + shortageKinds.length * ROW_H
  const { start, end } = visibleRows(scrollTop, viewportH, bodyOffset, ROW_H, beds.length)
  const width = LABEL_W + days.length * dayW
  const todayOffset = diffDays(from, today)

  const onScroll = (e: UIEvent<HTMLDivElement>) => setScrollTop(e.currentTarget.scrollTop)

  const openItem = (i: TimelineItem) => navigate(`/floor-map?person=${personKey(i.person)}&date=${i.date_from > from ? i.date_from : from}`)

  const renderRow = (bed: TimelineBed, idx: number) => {
    const prev = beds[idx - 1]
    const newRoom = !prev || prev.room_code !== bed.room_code
    return (
      <div key={bed.id} className={`tl-row ${newRoom ? 'tl-room-start' : ''}`} style={{ top: idx * ROW_H, height: ROW_H, width }}>
        <div className="tl-label" style={{ width: LABEL_W }} title={`${bed.building_code} · ${bed.room_code}`}>
          <span className="hs-code-badge">{bed.code}</span>
          {bed.floor_is_female && <span className="tl-female">{t('femaleShort')}</span>}
        </div>
        {itemsByBed.get(bed.id)?.map((i) => {
          const g = barGeometry(i.date_from, i.date_to, from, to, dayW)
          if (!g) return null
          return (
            <button
              key={i.stay_id}
              type="button"
              className={`tl-bar tl-${i.kind} ${i.status === 'proposed' ? 'tl-proposed' : ''}`}
              style={{ left: LABEL_W + g.left + 1, width: g.width - 2 }}
              title={`${i.person.full_name}${i.person.organization ? ` · ${i.person.organization}` : ''}\n${formatRange(i.date_from, i.date_to)} · ${t(`housing:stayStatus.${i.status}`)}`}
              onClick={() => openItem(i)}
            >
              {g.width > 40 ? i.person.full_name : ''}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <div className="row wrap" style={{ alignItems: 'flex-end', marginBottom: 12, gap: 12 }}>
        <StructureSelect value={structure} onChange={setStructure} levels="building" allowAllBuildings />
        <Field label={t('common:from')}>
          <input className="input" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </Field>
        <Field label={t('common:to')}>
          <input className="input" type="date" value={to} min={addDays(from, 1)} onChange={(e) => e.target.value && setTo(e.target.value)} />
        </Field>
        <Field label={t('search')}>
          <input className="input" value={q} placeholder={t('searchPlaceholder')} onChange={(e) => setQ(e.target.value)} />
        </Field>
        <div className="row">
          {ZOOMS.map((z, i) => (
            <Button key={z} size="sm" variant={dayW === z ? 'primary' : 'secondary'} onClick={() => setDayW(z)}>
              {t(`zoom.${i}`)}
            </Button>
          ))}
        </div>
      </div>

      <div className="row wrap tl-legend">
        <span className="tl-legend-item">
          <span className="tl-swatch tl-employee" /> {t('legend.employee')}
        </span>
        <span className="tl-legend-item">
          <span className="tl-swatch tl-guest" /> {t('legend.guest')}
        </span>
        <span className="tl-legend-item">
          <span className="tl-swatch tl-employee tl-proposed" /> {t('legend.proposed')}
        </span>
        <span className="tl-legend-item">
          <span className="tl-swatch tl-shortage-swatch" /> {t('legend.shortage')}
        </span>
        {data && <span className="muted">{t('bedsCount', { count: beds.length })}</span>}
      </div>

      {runs.length > 0 && (
        <div className="alert alert-alarm" style={{ marginBottom: 12 }}>
          <div className="caps text-alarm" style={{ marginBottom: 4 }}>
            {t('shortage.title')}
          </div>
          {runs.map((r) => (
            <div key={`${r.kind}-${r.from}`}>
              <strong>{t(`shortage.kind.${r.kind}`, { defaultValue: r.kind })}</strong> {formatRange(r.from, addDays(r.to, -1))}:{' '}
              {t('shortage.text', { needed: r.needed, free: r.free, missing: r.missing })}
            </div>
          ))}
        </div>
      )}

      {tl.isLoading && <Loading />}
      <ErrorBox error={tl.error} />
      {structure.camp == null && <EmptyState>{t('chooseCamp')}</EmptyState>}

      {data && (
        <div className="tl-scroll" ref={setScroller} onScroll={onScroll}>
          <div style={{ width, position: 'relative' }}>
            <div className="tl-head" style={{ height: HEAD_H, width }}>
              <div className="tl-corner" style={{ width: LABEL_W }}>
                {t('bed')}
              </div>
              {days.map((d, i) => (
                <div
                  key={d}
                  className={`tl-day ${isWeekend(d) ? 'weekend' : ''} ${d === today ? 'today' : ''}`}
                  style={{ left: LABEL_W + i * dayW, width: dayW }}
                  title={formatDate(d)}
                >
                  {dayW >= 28 || i % 2 === 0 ? (
                    <>
                      <span>{d.slice(8, 10)}</span>
                      <span className="tl-month">{d.slice(5, 7)}</span>
                    </>
                  ) : null}
                </div>
              ))}
            </div>

            {shortageKinds.map((kind) => (
              <div key={kind} className="tl-row tl-shortage-row" style={{ position: 'relative', height: ROW_H, width }}>
                <div className="tl-label" style={{ width: LABEL_W }}>
                  <Badge tone="alarm">{t(`shortage.kind.${kind}`, { defaultValue: kind })}</Badge>
                </div>
                {shortages
                  .filter((s) => s.kind === kind && s.missing > 0)
                  .map((s) => {
                    const g = barGeometry(s.date, addDays(s.date, 1), from, to, dayW)
                    if (!g) return null
                    return (
                      <div
                        key={s.date}
                        className="tl-shortage"
                        style={{ left: LABEL_W + g.left, width: g.width }}
                        title={`${formatDate(s.date)}: ${t('shortage.text', { needed: s.needed, free: s.free, missing: s.missing })}`}
                      >
                        {dayW >= 28 ? `−${s.missing}` : ''}
                      </div>
                    )
                  })}
              </div>
            ))}

            <div
              className="tl-body"
              style={{ height: beds.length * ROW_H, width, backgroundSize: `${dayW}px ${ROW_H}px`, backgroundPosition: `${LABEL_W}px 0` }}
            >
              {days.map((d, i) =>
                isWeekend(d) ? <div key={d} className="tl-weekend" style={{ left: LABEL_W + i * dayW, width: dayW }} /> : null,
              )}
              {todayOffset >= 0 && todayOffset < days.length && (
                <div className="tl-today" style={{ left: LABEL_W + todayOffset * dayW + dayW / 2 }} />
              )}
              {beds.slice(start, end).map((b, k) => renderRow(b, start + k))}
            </div>
          </div>
        </div>
      )}
      {data && !beds.length && <EmptyState>{t('noBeds')}</EmptyState>}
    </div>
  )
}
