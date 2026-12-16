import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Badge } from '@/brand/components'
import { colors } from '@/brand/tokens'
import { formatDate, type MapBed } from '@/features/housing-shared'
import { BED_LOOKS, BED_STATUS, bedsInLook, countLooks, lookInRoom, type BedLook, type Building3D, type Room3D, type RoomState, type ViewMode } from './model'

const STATE_TONE: Record<RoomState, 'norm' | 'alarm' | 'primary' | 'accent' | undefined> = {
  free: 'norm',
  partial: 'primary',
  full: undefined,
  guest: 'accent',
  repair: 'alarm',
}

export function RoomPanel({
  r,
  date,
  link,
  selectedBed,
  onSelectBed,
  onClose,
}: {
  r: Room3D
  date: string
  link: { camp: number | null; building: number }
  selectedBed: number | null
  onSelectBed: (id: number) => void
  onClose: () => void
}) {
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
          <BedRow key={b.id} bed={b} look={lookInRoom(b, r)} selected={selectedBed === b.id} onClick={() => onSelectBed(b.id)} />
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

function BedRow({ bed, look, selected, onClick }: { bed: MapBed; look: BedLook; selected: boolean; onClick: () => void }) {
  const { t } = useTranslation('dorm3d')
  const person = bed.stay?.person ?? (bed.state === 'partner_away' ? bed.partners[0] : null)
  const meta = person ? [person.department ?? person.organization, person.shift ? t(`shift.${person.shift}`) : null].filter(Boolean).join(' · ') : null
  return (
    <button type="button" className={`d3-bed ${selected ? 'selected' : ''}`} onClick={onClick} title={t('zoomBed')}>
      <BedIcon look={look} size={26} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="d3-bed-code">{bed.code}</span>
          <span className="caps" style={{ fontSize: 11 }}>
            {t(`bedState.${look}`)}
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
          <div className="muted d3-small">{bed.state === 'repair' ? t(`legend.about.${look}`) : t('noOne')}</div>
        )}
        {bed.next_stay && (
          <div className="d3-small" style={{ color: colors.accent }}>
            {t('next', { name: bed.next_stay.person.full_name, date: formatDate(bed.next_stay.date_from, true) })}
          </div>
        )}
      </div>
    </button>
  )
}

export function BuildingPanel({ model, focusFloor, onFocus }: { model: Building3D; focusFloor: number | null; onFocus: (id: number | null) => void }) {
  const { t } = useTranslation('dorm3d')
  const stats = [
    { k: 'busy', v: model.busyBeds },
    { k: 'free', v: model.freeBeds, color: colors.norm },
    { k: 'guests', v: model.guestBeds, color: colors.accent },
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

/** A bed seen from above in the color of its state, with a sleeper when it is taken: the same picture as in 3D. */
export function BedIcon({ look, size = 22 }: { look: BedLook; size?: number }) {
  const fill = BED_STATUS[look]
  const dashed = look === 'pending'
  return (
    <svg className="d3-bed-icon" width={size} height={size} viewBox="0 0 22 22" aria-hidden>
      <rect x="1.5" y="1.5" width="19" height="19" rx="5" fill={fill} stroke={dashed ? colors.accent : 'none'} strokeWidth={dashed ? 1.5 : 0} strokeDasharray={dashed ? '3 2' : undefined} />
      <rect x="6" y="4.5" width="10" height="13" rx="2.5" fill={colors.white} opacity={look === 'repair' || look === 'broken' ? 0.35 : 0.9} />
      {look === 'broken' ? (
        <path d="M7 7l8 8M15 7l-8 8" stroke={colors.white} strokeWidth={2.2} strokeLinecap="round" />
      ) : look === 'repair' ? (
        <rect x="6.5" y="9.8" width="9" height="2.4" rx="1.2" fill={colors.white} />
      ) : look === 'occupied' || look === 'guest' ? (
        // Someone in the bed: a head on the pillow and a blanket.
        <>
          <circle cx="11" cy="7.6" r="2.5" fill={fill} />
          <rect x="6" y="10.5" width="10" height="7" rx="2.5" fill={fill} />
        </>
      ) : (
        <>
          <rect x="7.5" y="6" width="7" height="2.6" rx="1.3" fill={fill} opacity={0.55} />
          {look === 'partner_away' && <rect x="6" y="14.5" width="10" height="3" rx="1.5" fill={fill} />}
        </>
      )}
    </svg>
  )
}

/**
 * Bed states as buttons with counts: what each color means and how many such beds there are.
 * A click lights up beds of that state in the 3D (the rest turn grey); a second click turns it off.
 */
export function Legend({ mode, model, value = null, onChange, onPickBed }: {
  mode: ViewMode
  model: Building3D
  value?: BedLook | null
  onChange?: (v: BedLook | null) => void
  /** Open a bed from the list of found ones. */
  onPickBed?: (bedId: number, room: Room3D) => void
}) {
  const { t } = useTranslation('dorm3d')
  const counts = useMemo(() => countLooks(model), [model])
  const found = useMemo(() => (value ? bedsInLook(model, value, false) : []), [model, value])
  return (
    <div className="d3-legend" role="group" aria-label={t('legend.title')}>
      <div className="d3-legend-head">
        <span className="caps">{t('legend.title')}</span>
        <span className="muted">{value ? t('legend.on', { what: t(`bedState.${value}`).toLowerCase() }) : onChange ? t('legend.tip') : null}</span>
      </div>
      <div className="d3-legend-row">
        {/* Only states that exist in this building today: fewer chips, nothing to decode for nothing. */}
        {BED_LOOKS.filter((k) => counts[k] > 0 || value === k).map((k) => {
          const n = counts[k]
          return (
            <button
              key={k}
              type="button"
              className="d3-legend-chip-btn"
              aria-pressed={value === k}
              data-dim={value != null && value !== k ? '' : undefined}
              disabled={!onChange}
              title={t(`legend.about.${k}`)}
              onClick={() => onChange?.(value === k ? null : k)}
            >
              <BedIcon look={k} />
              <span className="d3-legend-label">{t(`bedState.${k}`)}</span>
              <span className="d3-legend-n num">{n}</span>
            </button>
          )
        })}
      </div>
      {value && <div className="d3-legend-about">{t(`legend.about.${value}`)}</div>}
      {value && found.length > 0 && found.length <= 12 && (
        <div className="d3-legend-found">
          <span className="muted">{t('legend.where')}</span>
          {found.map((f) => (
            <button key={f.bed.id} type="button" className="d3-found-bed" disabled={!onPickBed} onClick={() => onPickBed?.(f.bed.id, f.room)}>
              <BedIcon look={value} size={16} />
              {f.bed.code}
            </button>
          ))}
        </div>
      )}
      {mode === 'shift' && !value && (
        <div className="d3-legend-about d3-legend-blanket">
          <span>{t('legend.blanket')}</span>
          <span><i style={{ background: colors.primary }} />{t('shift.DAY')}</span>
          <span><i style={{ background: colors.darkGray }} />{t('shift.NIGHT')}</span>
          <span><i style={{ background: colors.lightGray }} />{t('shift.none').toLowerCase()}</span>
        </div>
      )}
    </div>
  )
}
