import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Badge } from '@/brand/components'
import { colors } from '@/brand/tokens'
import { formatDate, type MapBed } from '@/features/housing-shared'
import { BED_FILL, type Building3D, type Room3D, type RoomState, type ViewMode } from './model'

const STATE_TONE: Record<RoomState, 'norm' | 'alarm' | 'yellow' | 'orange' | undefined> = {
  free: 'norm',
  partial: 'yellow',
  full: undefined,
  guest: 'orange',
  repair: 'alarm',
}

export function RoomPanel({ r, date, link, onClose }: { r: Room3D; date: string; link: { camp: number | null; building: number }; onClose: () => void }) {
  const { t } = useTranslation('dorm3d')
  const beds = [...r.room.beds].sort((a, b) => a.number - b.number)
  const free = beds.find((b) => b.state === 'free')
  const base = `/floor-map?${new URLSearchParams({
    ...(link.camp != null ? { camp: String(link.camp) } : {}),
    building: String(link.building),
    floor: String(r.floorId),
    date,
  })}`
  return (
    <div className="d3-panel-inner">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="caps">{t('roomKicker', { n: r.floorNumber })}</div>
          <div className="d3-room-code">{r.room.code}</div>
          <div className="muted">
            {t('capacity', { count: r.capacity })}
            {r.room.shift ? ` · ${t(`shift.${r.room.shift}`)}` : ''}
          </div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('close')}>
          {t('close')}
        </button>
      </div>
      <div>
        <Badge tone={STATE_TONE[r.state]}>{t(`state.${r.state}`)}</Badge>
      </div>

      <div className="decor-line">
        <span className="cross" />
      </div>

      <div className="d3-beds">
        {beds.map((b) => (
          <BedRow key={b.id} bed={b} />
        ))}
      </div>

      <div className="grow" />
      <div className="col">
        {free && r.state !== 'repair' && (
          <Link className="btn" to={`${base}&bed=${free.id}`}>
            {t('settle')}
          </Link>
        )}
        <Link className={`btn ${free && r.state !== 'repair' ? 'btn-secondary' : ''}`} to={`${base}&room=${r.room.id}`}>
          {t('openPlan')}
        </Link>
      </div>
    </div>
  )
}

function BedRow({ bed }: { bed: MapBed }) {
  const { t } = useTranslation('dorm3d')
  const person = bed.stay?.person ?? (bed.state === 'partner_away' ? bed.partners[0] : null)
  const meta = person ? [person.department ?? person.organization, person.shift ? t(`shift.${person.shift}`) : null].filter(Boolean).join(' · ') : null
  return (
    <div className="d3-bed">
      <span className="d3-bed-chip" style={{ background: BED_FILL[bed.state], boxShadow: bed.state === 'free' ? `inset 0 0 0 1px ${colors.lightGray}` : undefined }} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="d3-bed-code">{bed.code}</span>
          <span className="caps" style={{ fontSize: 11 }}>
            {t(`bedState.${bed.state}`)}
          </span>
        </div>
        {person ? (
          <>
            <div className="d3-bed-name">{person.full_name}</div>
            {meta && <div className="muted d3-small">{meta}</div>}
            {bed.stay && (
              <div className="muted d3-small">
                {t('until', { date: formatDate(bed.stay.date_to, true) })}
                {bed.stay.status === 'proposed' ? ` · ${t('proposed')}` : ''}
              </div>
            )}
          </>
        ) : (
          <div className="muted d3-small">{bed.state === 'repair' ? t('bedState.repair') : t('noOne')}</div>
        )}
        {bed.next_stay && (
          <div className="d3-small" style={{ color: colors.orange }}>
            {t('next', { name: bed.next_stay.person.full_name, date: formatDate(bed.next_stay.date_from, true) })}
          </div>
        )}
      </div>
    </div>
  )
}

export function BuildingPanel({ model, focusFloor, onFocus }: { model: Building3D; focusFloor: number | null; onFocus: (id: number | null) => void }) {
  const { t } = useTranslation('dorm3d')
  const stats = [
    { k: 'busy', v: model.busyBeds },
    { k: 'free', v: model.freeBeds, color: colors.norm },
    { k: 'guests', v: model.guestBeds, color: colors.orange },
    { k: 'repair', v: model.repairBeds, color: model.repairBeds ? colors.alarm : undefined },
  ]
  return (
    <div className="d3-panel-inner">
      <div className="caps">{t('building')}</div>
      <div className="d3-stats">
        {stats.map((s) => (
          <div key={s.k} className="d3-stat">
            <span className="num" style={{ fontSize: 32, color: s.color }}>
              {s.v}
            </span>
            <span className="caps" style={{ fontSize: 11 }}>
              {t(`stat.${s.k}`)}
            </span>
          </div>
        ))}
      </div>

      <div className="decor-line">
        <span className="cross" />
      </div>

      <div className="caps">{t('floors')}</div>
      <div className="col" style={{ gap: 4 }}>
        {[...model.floors].reverse().map((f) => {
          const pct = f.beds ? Math.round((f.busyBeds / f.beds) * 100) : 0
          const active = focusFloor === f.id
          return (
            <button key={f.id} className={`d3-floor-row ${active ? 'active' : ''}`} onClick={() => onFocus(active ? null : f.id)}>
              <span className="d3-floor-n num">{f.number}</span>
              <span className="grow" style={{ minWidth: 0 }}>
                <span className="d3-bar">
                  <span style={{ width: `${pct}%` }} />
                </span>
                <span className="d3-small muted">
                  {t('floorLine', { busy: f.busyBeds, total: f.beds, free: f.freeBeds })}
                  {f.isFemale ? ` · ${t('female')}` : ''}
                </span>
              </span>
              <span className="d3-small">{pct}%</span>
            </button>
          )
        })}
      </div>
      <div className="grow" />
      <div className="muted d3-small">{t('hint')}</div>
    </div>
  )
}

export function Legend({ mode }: { mode: ViewMode }) {
  const { t } = useTranslation('dorm3d')
  const items: { key: string; fill: string; edge: string }[] =
    mode === 'occupancy'
      ? [
          { key: 'legend.free', fill: colors.gray200, edge: colors.lightGray },
          { key: 'legend.occupied', fill: colors.darkGray, edge: colors.darkGray },
          { key: 'legend.partnerAway', fill: colors.yellow, edge: colors.yellow },
          { key: 'legend.guest', fill: colors.white, edge: colors.orange },
          { key: 'legend.repair', fill: colors.alarm, edge: colors.alarm },
        ]
      : [
          { key: 'shift.DAY', fill: colors.yellow, edge: colors.yellow },
          { key: 'shift.NIGHT', fill: colors.darkGray, edge: colors.darkGray },
          { key: 'legend.guest', fill: colors.white, edge: colors.orange },
          { key: 'legend.free', fill: colors.gray200, edge: colors.lightGray },
        ]
  return (
    <div className="d3-legend">
      {items.map((i) => (
        <span key={i.key} className="d3-legend-item">
          <span className="d3-legend-chip" style={{ background: i.fill, boxShadow: `inset 0 0 0 1.5px ${i.edge}` }} />
          {t(i.key)}
        </span>
      ))}
      <span className="d3-legend-item">
        <span className="d3-legend-chip" style={{ background: colors.yellow, boxShadow: `0 0 6px ${colors.orange}` }} />
        {t('selected')}
      </span>
    </div>
  )
}
