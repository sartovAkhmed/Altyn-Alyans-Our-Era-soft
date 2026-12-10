// Small building blocks for people lists: initials + name + quiet line, bed chip, shift with sun/moon.
import { Suspense, lazy, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '@/app/auth'

// Lazy: the 3D code (three.js) loads only when someone opens a bed in 3D, and no import cycle with dorm-3d.
const Bed3DDialog = lazy(() => import('@/features/dorm-3d/BedSpot3D'))
const BedSpot3D = lazy(() => import('@/features/dorm-3d/BedSpot3D').then((m) => ({ default: m.BedSpot3D })))

/** The bed right in the page, in 3D (settling, bed card). Nothing for roles without floor maps. */
export function Bed3DInline({ bedId, code, date, height = 260 }: { bedId?: number | null; code?: string | null; date?: string; height?: number }) {
  const { me } = useAuth()
  if (!(me?.role === 'superadmin' || me?.role === 'commandant') || (bedId == null && !code)) return null
  return (
    <Suspense fallback={<div style={{ height }} />}>
      <BedSpot3D bedId={bedId} code={code} date={date} height={height} />
    </Suspense>
  )
}

/**
 * «3D» button next to a bed: opens the bed in the 3D maquette of its floor. Only for housing roles
 * (they can read floor maps). Pass the id when known, else the code.
 */
export function Bed3DButton({ bedId, code, date }: { bedId?: number | null; code?: string | null; date?: string }) {
  const { t } = useTranslation('common')
  const { me } = useAuth()
  const [open, setOpen] = useState(false)
  if (!(me?.role === 'superadmin' || me?.role === 'commandant') || (bedId == null && !code)) return null
  return (
    <>
      <button type="button" className="bed-3d-btn" title={t('bed3d', { code: code ?? '' })} aria-label={t('bed3d', { code: code ?? '' })}
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}>
        3D
      </button>
      {open && (
        <Suspense fallback={null}>
          <Bed3DDialog bedId={bedId} code={code} date={date} onClose={() => setOpen(false)} />
        </Suspense>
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
