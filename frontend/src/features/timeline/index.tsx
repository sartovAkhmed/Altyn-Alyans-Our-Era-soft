// Occupancy calendar "beds × dates" (SPEC 7, Q46). Virtualized rows, absolutely positioned bars.
import { useEffect, useLayoutEffect, useMemo, useState, type MouseEvent, type UIEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, DateInput, EmptyState, ErrorBox, Field, Loading, PageHeader } from '@/brand/components'
import {
  BedCard,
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
import { barGeometry, busyGrid, freeDays, freePerDay, monthSpans, shortageRuns, visibleRows } from './geometry'
import './timeline.css'

const ROW_H = 28
const MONTH_H = 20
const DAY_H = 32
const FREE_H = 24
const HEAD_H = MONTH_H + DAY_H + FREE_H
const LABEL_W = 150
const ZOOMS = [16, 28, 44]
const PERIODS = [7, 14, 30, 90]
const FILTERS = ['all', 'free', 'full'] as const
type BedFilter = (typeof FILTERS)[number]
const VIEW_KEY = 'timeline.view'

type View = { dayW: number; period: number }
function loadView(): View {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}') as Partial<View>
    return {
      dayW: ZOOMS.includes(v.dayW ?? 0) ? v.dayW! : 28,
      period: PERIODS.includes(v.period ?? 0) ? v.period! : 30,
    }
  } catch {
    return { dayW: 28, period: 30 }
  }
}

function toUtcDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export default function TimelinePage() {
  const { t, i18n } = useTranslation('timeline')
  const navigate = useNavigate()
  const today = todayISO()
  const [structure, setStructure] = useState<StructureValue>(() => ({
    ...loadSavedSelection(),
    floor: null,
    building: null,
  }))
  const [from, setFrom] = useState(today)
  const [view, setView] = useState<View>(loadView)
  const { dayW: zoom, period } = view
  const to = addDays(from, period)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<BedFilter>('all')
  const [cell, setCell] = useState<{ bed: number; date: string } | null>(null)
  const tl = useTimeline({
    camp: structure.camp,
    building: structure.building,
    from,
    to,
  })

  useEffect(() => localStorage.setItem(VIEW_KEY, JSON.stringify(view)), [view])

  const days = useMemo(() => dateRange(from, to), [from, to])
  const months = useMemo(() => monthSpans(days), [days])
  const fmtMonth = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    [i18n.language],
  )
  const fmtWeekday = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        weekday: 'short',
        timeZone: 'UTC',
      }),
    [i18n.language],
  )

  // While a new range loads, the previous data stays visible (placeholderData) and is laid out on the new range.
  const data = tl.data
  const n = days.length
  const itemsByBed = useMemo(() => {
    const m = new Map<number, TimelineItem[]>()
    data?.items.forEach((i) => m.set(i.bed_id, [...(m.get(i.bed_id) ?? []), i]))
    return m
  }, [data])
  const grid = useMemo(
    () =>
      busyGrid(
        (data?.beds ?? []).map((b) => b.id),
        data?.items ?? [],
        from,
        n,
      ),
    [data, from, n],
  )
  const freeByDay = useMemo(() => freePerDay(grid, n), [grid, n])

  const beds = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (data?.beds ?? []).filter((b) => {
      if (filter !== 'all') {
        const f = freeDays(grid.get(b.id), n)
        if (filter === 'free' && f === 0) return false
        if (filter === 'full' && f > 0) return false
      }
      if (!s) return true
      return (
        b.code.toLowerCase().includes(s) ||
        b.room_code.toLowerCase().includes(s) ||
        !!itemsByBed.get(b.id)?.some((i) => i.person.full_name.toLowerCase().includes(s) || i.person.tab_number?.includes(s))
      )
    })
  }, [data, q, filter, grid, n, itemsByBed])

  const shortages = useMemo(() => data?.shortages ?? [], [data])
  const shortageKinds = useMemo(() => [...new Set(shortages.filter((s) => s.missing > 0).map((s) => s.kind))], [shortages])
  const runs = useMemo(() => shortageRuns(shortages), [shortages])

  // Virtualization
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportH, setViewportH] = useState(600)
  const [viewportW, setViewportW] = useState(0)
  useLayoutEffect(() => {
    const el = scroller
    if (!el) return
    const measure = () => {
      setViewportH(el.clientHeight || 600)
      setViewportW(el.clientWidth)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [scroller])
  const bodyOffset = HEAD_H + shortageKinds.length * ROW_H
  const { start, end } = visibleRows(scrollTop, viewportH, bodyOffset, ROW_H, beds.length)
  // Short periods stretch to the available width; the zoom is the minimum day width.
  const dayW = Math.max(zoom, Math.floor((viewportW - LABEL_W) / Math.max(1, n)))
  const width = LABEL_W + n * dayW
  const todayOffset = diffDays(from, today)

  const onScroll = (e: UIEvent<HTMLDivElement>) => setScrollTop(e.currentTarget.scrollTop)
  const shift = (k: number) => setFrom((f) => addDays(f, k * Math.max(7, Math.round(period / 2))))

  const openItem = (i: TimelineItem) => navigate(`/floor-map?person=${personKey(i.person)}&date=${i.date_from > from ? i.date_from : from}`)
  // Click on an empty cell opens the bed card on that date.
  const openCell = (bed: TimelineBed, e: MouseEvent<HTMLDivElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - LABEL_W
    const d = x < 0 ? 0 : Math.min(n - 1, Math.floor(x / dayW))
    setCell({ bed: bed.id, date: addDays(from, d) })
  }

  const renderRow = (bed: TimelineBed, idx: number) => {
    const prev = beds[idx - 1]
    const newRoom = !prev || prev.room_code !== bed.room_code
    const free = freeDays(grid.get(bed.id), n)
    return (
      <div
        key={bed.id}
        className={`tl-row ${newRoom ? 'tl-room-start' : ''}`}
        style={{ top: idx * ROW_H, height: ROW_H, width }}
        onClick={(e) => openCell(bed, e)}
      >
        <div className="tl-label" style={{ width: LABEL_W }} title={`${bed.building_code} · ${bed.room_code}`}>
          <span className="hs-code-badge">{bed.code}</span>
          {bed.floor_is_female && (
            <span className="tl-female" title={t('femaleShort')}>
              ♀
            </span>
          )}
          <span className={`tl-free-days ${free === 0 ? 'none' : ''}`} title={t('freeDaysHint', { count: free })}>
            {free}
          </span>
        </div>
        {itemsByBed.get(bed.id)?.map((i) => {
          const g = barGeometry(i.date_from, i.date_to, from, to, dayW)
          if (!g) return null
          const cls = [
            'tl-bar',
            `tl-${i.kind}`,
            i.status === 'proposed' && 'tl-proposed',
            g.clippedStart && 'tl-clip-start',
            g.clippedEnd && 'tl-clip-end',
          ]
          return (
            <button
              key={i.stay_id}
              type="button"
              className={cls.filter(Boolean).join(' ')}
              style={{ left: LABEL_W + g.left + 1, width: g.width - 2 }}
              title={`${i.person.full_name}${i.person.organization ? ` · ${i.person.organization}` : ''}\n${formatRange(i.date_from, i.date_to)} · ${t(`housing:stayStatus.${i.status}`)}`}
              onClick={(e) => {
                e.stopPropagation()
                openItem(i)
              }}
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
      <div className="toolbar">
        <StructureSelect value={structure} onChange={setStructure} levels="building" allowAllBuildings />
        <Field label={t('search')}>
          <input className="input" value={q} placeholder={t('searchPlaceholder')} onChange={(e) => setQ(e.target.value)} />
        </Field>
      </div>

      <div className="toolbar tl-controls">
        <div className="row">
          <Button size="sm" variant="secondary" onClick={() => shift(-1)} aria-label={t('prev')} title={t('prev')}>
            ‹
          </Button>
          <Button size="sm" variant={from === today ? 'primary' : 'secondary'} onClick={() => setFrom(today)}>
            {t('common:today')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => shift(1)} aria-label={t('next')} title={t('next')}>
            ›
          </Button>
          <Field label={t('common:from')}>
            <DateInput value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          </Field>
          <span className="muted tl-range">{formatRange(from, addDays(to, -1))}</span>
        </div>
        <div className="seg-sm" role="group" aria-label={t('periodLabel')}>
          {PERIODS.map((p) => (
            <button key={p} type="button" aria-pressed={period === p} onClick={() => setView((v) => ({ ...v, period: p }))}>
              {t(`period.d${p}`)}
            </button>
          ))}
        </div>
        <div className="seg-sm" role="group" aria-label={t('zoomLabel')}>
          {ZOOMS.map((z, i) => (
            <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setView((v) => ({ ...v, dayW: z }))}>
              {t(`zoom.${i}`)}
            </button>
          ))}
        </div>
        <div className="seg-sm" role="group" aria-label={t('filterLabel')}>
          {FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {t(`filter.${f}`)}
            </button>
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
        <span className="tl-legend-item">
          <span className="tl-today-swatch" /> {t('common:today')}
        </span>
        <span className="muted tl-hint">{t('cellHint')}</span>
        {data && <span className="muted tl-count">{t('bedsCount', { count: beds.length })}</span>}
      </div>

      {runs.length > 0 && (
        <div className="alert alert-alarm" style={{ marginBottom: 12 }}>
          <div className="caps text-alarm" style={{ marginBottom: 4 }}>
            {t('shortage.title')}
          </div>
          {runs.map((r) => (
            <div key={`${r.kind}-${r.from}`}>
              <button type="button" className="tl-run-link" onClick={() => setFrom(r.from)}>
                <strong>{t(`shortage.kind.${r.kind}`, { defaultValue: r.kind })}</strong> {formatRange(r.from, addDays(r.to, -1))}
              </button>
              :{' '}
              {t('shortage.text', {
                needed: r.needed,
                free: r.free,
                missing: r.missing,
              })}
            </div>
          ))}
        </div>
      )}

      {tl.isLoading && <Loading />}
      <ErrorBox error={tl.error} />
      {structure.camp == null && <EmptyState>{t('chooseCamp')}</EmptyState>}

      {data && (
        <div className={`tl-scroll ${tl.isFetching ? 'tl-fetching' : ''}`} ref={setScroller} onScroll={onScroll}>
          <div style={{ width, position: 'relative' }}>
            <div className="tl-head" style={{ height: HEAD_H, width }}>
              <div className="tl-head-line" style={{ height: MONTH_H + DAY_H, width }}>
                <div className="tl-corner" style={{ width: LABEL_W, height: MONTH_H + DAY_H }}>
                  {t('bed')}
                  <span className="tl-corner-sub" title={t('freeDaysColumn')}>
                    {t('freeDaysShort')}
                  </span>
                </div>
                {months.map((m) => (
                  <div
                    key={m.month}
                    className="tl-month"
                    style={{
                      left: LABEL_W + m.start * dayW,
                      width: m.length * dayW,
                      height: MONTH_H,
                    }}
                  >
                    <span>{m.length * dayW >= 60 ? fmtMonth.format(toUtcDate(`${m.month}-01`)) : ''}</span>
                  </div>
                ))}
                {days.map((d, i) => (
                  <div
                    key={d}
                    className={`tl-day ${isWeekend(d) ? 'weekend' : ''} ${d === today ? 'today' : ''} ${d.endsWith('-01') ? 'month-start' : ''}`}
                    style={{
                      left: LABEL_W + i * dayW,
                      width: dayW,
                      top: MONTH_H,
                      height: DAY_H,
                    }}
                    title={formatDate(d)}
                  >
                    {dayW >= 28 || i % 2 === 0 ? <span>{Number(d.slice(8, 10))}</span> : null}
                    {dayW >= 28 && <span className="tl-wd">{fmtWeekday.format(toUtcDate(d))}</span>}
                  </div>
                ))}
              </div>
              <div className="tl-head-line tl-free-line" style={{ height: FREE_H, width }}>
                <div className="tl-label tl-free-label" style={{ width: LABEL_W }} title={t('freeHintRow')}>
                  {t('freeRow')}
                </div>
                {freeByDay.map((f, i) => (
                  <div
                    key={days[i]}
                    className={`tl-free ${f === 0 ? 'none' : ''}`}
                    style={{ left: LABEL_W + i * dayW, width: dayW }}
                    title={`${formatDate(days[i])}: ${t('freeHint', { count: f })}`}
                  >
                    {dayW >= 28 || f === 0 ? f : ''}
                  </div>
                ))}
              </div>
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
              style={{
                height: beds.length * ROW_H,
                width,
                backgroundSize: `${dayW}px ${ROW_H}px`,
                backgroundPosition: `${LABEL_W}px 0`,
              }}
            >
              {days.map((d, i) =>
                isWeekend(d) ? <div key={d} className="tl-weekend" style={{ left: LABEL_W + i * dayW, width: dayW }} /> : null,
              )}
              {todayOffset >= 0 && todayOffset < n && (
                <div className="tl-today" style={{ left: LABEL_W + todayOffset * dayW + dayW / 2 }} />
              )}
              {beds.slice(start, end).map((b, k) => renderRow(b, start + k))}
            </div>
          </div>
        </div>
      )}
      {data && !beds.length && <EmptyState>{t('noBeds')}</EmptyState>}
      {cell && <BedCard bedId={cell.bed} date={cell.date} onClose={() => setCell(null)} />}
    </div>
  )
}
