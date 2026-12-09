// Small building blocks for people lists: initials + name + quiet line, bed chip, shift with sun/moon.
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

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
export function BedChip({ code, personKey, none }: { code: string | null | undefined; personKey?: string; none?: ReactNode }) {
  const { t } = useTranslation('common')
  if (!code) return <span className="bed-chip none">{none ?? t('noBed')}</span>
  if (!personKey) return <span className="bed-chip">{code}</span>
  return (
    <Link className="bed-chip" to={`/floor-map?person=${personKey}`} title={t('showOnPlan')} onClick={(e) => e.stopPropagation()}>
      {code}
    </Link>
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
