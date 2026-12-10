// Small building blocks for people lists: initials + name + quiet line, bed chip, shift with sun/moon.
import { Suspense, lazy, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '@/app/auth'

// Lazy: the 3D code (three.js) loads only when someone opens a bed in 3D, and no import cycle with dorm-3d.
const Bed3DDialog = lazy(() => import('@/features/dorm-3d/BedSpot3D'))
const BedSpot3D = lazy(() => import('@/features/dorm-3d/BedSpot3D').then((m) => ({ default: m.BedSpot3D })))

/** Target of a 3D view: a bed (id or code) or a room. */
type Spot = { bedId?: number | null; code?: string | null; roomId?: number | null; roomCode?: string | null; camp?: number | null; date?: string }
const canSee = (role: string | undefined) => role === 'superadmin' || role === 'commandant'
const hasTarget = (s: Spot) => s.bedId != null || !!s.code || s.roomId != null || !!s.roomCode

/** The bed right in the page, in its building in 3D (settling, bed card). Nothing for roles without floor maps. */
export function Bed3DInline({ height = 260, ...spot }: Spot & { height?: number | string }) {
  const { me } = useAuth()
  if (!canSee(me?.role) || !hasTarget(spot)) return null
  return (
    <Suspense fallback={<div style={{ height }} />}>
      <BedSpot3D {...spot} height={height} />
    </Suspense>
  )
}

/**
 * «В здании» button next to a bed or a room: opens it in the 3D maquette of its whole building, the bed marked,
 * one tap flies into the room. Only for housing roles (they can read floor maps). Pass the id when known, else the code.
 */
export function Bed3DButton(spot: Spot) {
  const { t } = useTranslation('common')
  const { me } = useAuth()
  const [open, setOpen] = useState(false)
  if (!canSee(me?.role) || !hasTarget(spot)) return null
  const label = spot.bedId != null || spot.code ? t('bed3d', { code: spot.code ?? '' }) : t('room3d')
  return (
    <>
      <button type="button" className="bed-3d-btn" title={label} aria-label={label}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <path d="M2.5 14V5.5L8 2l5.5 3.5V14" /><path d="M5.5 14v-3h5v3M5.5 7.5h1M9.5 7.5h1" />
        </svg>
        {t('inBuilding')}
      </button>
      {open &&
        createPortal(
          // On top of the page (lists, search overlay); React events still bubble to the row that holds the button,
          // so its clicks and keys stop here and do not open that row too.
          <span onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Suspense fallback={null}>
              <Bed3DDialog {...spot} onClose={() => setOpen(false)} />
            </Suspense>
          </span>,
          document.body,
        )}
    </>
  )
}

export function initials(name: string): string {
  const parts = name.replace(/[«»"]/g, '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '·'
}

export function Who({ name, sex, sub, guest, after }: { name: string; sex?: 'M' | 'F'; sub?: ReactNode; guest?: boolean; after?: ReactNode }) {
  const { t } = useTranslation('common')
  return (
    <div className="who">
      <span className={`avatar ${sex === 'F' ? 'f' : ''} ${guest ? 'guest' : ''}`} title={sex ? t(`sex.${sex}`) : undefined} aria-hidden>{initials(name)}</span>
      <div style={{ minWidth: 0 }}>
        <div className="who-name">{name}{after}</div>
        {sub && <div className="who-sub">{sub}</div>}
      </div>
    </div>
  )
}

/** Bed code as a dark chip; links to the floor plan focused on that person. */
export function BedChip({ code, personKey, none, bedId, date }: { code: string | null | undefined; personKey?: string; none?: ReactNode; bedId?: number; date?: string }) {
  const { t } = useTranslation('common')
  if (!code) return <span className="bed-chip none">{none ?? t('noBed')}</span>
  const chip = !personKey ? (
    <span className="bed-chip">{code}</span>
  ) : (
    <Link className="bed-chip" to={`/floor-map?person=${personKey}`} title={t('showOnPlan')} onClick={(e) => e.stopPropagation()}>
      {code}
    </Link>
  )
  return (
    <span className="bed-chip-wrap">
      {chip}
      <Bed3DButton bedId={bedId} code={code} date={date} />
    </span>
  )
}

export function ShiftIcon({ shift }: { shift: 'DAY' | 'NIGHT' | string | null | undefined }) {
  const { t } = useTranslation('common')
  if (shift !== 'DAY' && shift !== 'NIGHT') return <>—</>
  return (
    <span className={`shift-ic ${shift === 'DAY' ? 'day' : 'night'}`}>
      {shift === 'DAY' ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
      )}
      {t(`shift.${shift}`)}
    </span>
  )
}
