import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ErrorBox, Loading, Logo } from '@/brand/components'
import { WorkerBell } from '@/features/notifications/WorkerBell'
import { formatTime } from './format'
import { useMyBed, useMyBookings } from './hooks'
import { MyBed3D } from './MyBed3D'
import type { Person } from './types'
import { initials, shortDate } from './ui'

function PersonRow({ p, caption }: { p: Person; caption: string }) {
  return (
    <div className="worker-list-row">
      <span className="worker-avatar">{initials(p.full_name)}</span>
      <div className="grow" style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span className="muted" style={{ fontSize: 15 }}>{caption}</span>
        <span style={{ fontWeight: 500 }}>{p.full_name}</span>
      </div>
    </div>
  )
}

/** Pass screen for shift workers and guests: bed, key facts, QR button. */
export default function MyBed() {
  const { t, i18n } = useTranslation('worker')
  const q = useMyBed()
  const bookings = useMyBookings()
  if (q.isLoading) return <Loading />
  if (q.error && !q.data) return <ErrorBox error={q.error} />
  const bed = q.data
  const me = bed?.me
  const stay = bed?.stay
  const guest = me?.type === 'guest'
  const now = new Date().toISOString()
  const nextBooking = (bookings.data ?? [])
    .filter((b) => b.status === 'booked' && b.session_info && !b.session_info.is_cancelled && b.session_info.ends_at > now)
    .sort((a, b) => a.session_info!.starts_at.localeCompare(b.session_info!.starts_at))[0]
  const lang = i18n.language
  const status = !stay ? 'none' : stay.status === 'proposed' ? 'proposed' : 'live'

  const stats: [string, string][] = guest
    ? [
        [t('pass.arrival'), me?.date_from ? shortDate(me.date_from, lang) : '—'],
        [t('pass.departure'), me?.date_to ? shortDate(me.date_to, lang) : '—'],
        [t('pass.purpose'), me?.purpose || '—'],
      ]
    : [
        [t('pass.shift'), me?.shift ? t(`shiftName.${me.shift}`, { defaultValue: me.shift }) : '—'],
        [t('pass.group'), me?.rotation_group || '—'],
        [t('pass.until'), stay ? shortDate(stay.date_to, lang) : '—'],
      ]

  return (
    <div className="worker-body" style={{ alignItems: 'stretch' }}>
      <div className="worker-pass">
        <div className="row worker-pass-head" style={{ gap: 12 }}>
          <Logo variant="gradient" height={46} />
          <div className="grow" style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
            <span style={{ fontSize: 18, fontWeight: 600 }}>{t('appName', { ns: 'common' })}</span>
            <span className="sub" style={{ fontSize: 15 }}>{guest ? t('pass.guestPass') : t('pass.workerPass')}</span>
          </div>
          <span className={`worker-pass-status ${status}`}>
            <i aria-hidden />
            {t(`pass.status${status === 'live' ? 'Live' : status === 'proposed' ? 'Proposed' : 'None'}`)}
          </span>
          <WorkerBell />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 26, fontWeight: 500, lineHeight: 1.15 }}>{me?.full_name}</span>
          <span className="sub" style={{ fontSize: 16 }}>
            {guest
              ? [t('pass.guest'), me?.organization].filter(Boolean).join(' · ')
              : [me?.tab_number && `${t('pass.tabNo')} ${me.tab_number}`, me?.department].filter(Boolean).join(' · ')}
          </span>
        </div>
        {stay ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="caps" style={{ color: 'var(--c-light)', letterSpacing: '0.08em' }}>{t('bed.bed')}</span>
            <span style={{ fontSize: 54, fontWeight: 300, lineHeight: 1, color: 'var(--c-primary)', whiteSpace: 'nowrap' }}>{stay.bed.code}</span>
            <span style={{ fontSize: 18 }}>{t('pass.building')} {stay.bed.building_code} · {t('pass.room')} {stay.bed.room_code}</span>
            {stay.status === 'proposed' && <span style={{ color: 'var(--c-accent)', fontSize: 16 }}>{t('bed.proposed')}</span>}
          </div>
        ) : (
          <div className="sub">{t('bed.none')}</div>
        )}
        <div className="worker-stats">
          {stats.map(([label, value]) => (
            <div key={label}>
              <span className="sub" style={{ fontSize: 15 }}>{label}</span>
              <span className="v">{value}</span>
            </div>
          ))}
        </div>
      </div>

      {stay && me && (
        <Link to="qr" className="btn" style={{ textDecoration: 'none', gap: 10 }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
            <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M20 20h.01M17 17h3v3" />
          </svg>
          {t('pass.showQr')}
        </Link>
      )}

      {stay && <MyBed3D />}

      {(bed?.partner || (bed?.roommates.length ?? 0) > 0 || nextBooking || bed?.next_stay) && (
        <div className="worker-list">
          {bed?.partner && <PersonRow p={bed.partner} caption={t('pass.partner')} />}
          {bed?.roommates.map((p) => <PersonRow key={p.id} p={p} caption={t('pass.roommate')} />)}
          {nextBooking?.session_info && (
            <div className="worker-list-row">
              <span className="worker-avatar" style={{ borderRadius: 12, fontWeight: 600 }}>{formatTime(nextBooking.session_info.starts_at, lang)}</span>
              <div className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="muted" style={{ fontSize: 15 }}>{t('pass.nextBooking')}</span>
                <span style={{ fontWeight: 500 }}>{nextBooking.session_info.section.name}</span>
              </div>
            </div>
          )}
          {bed?.next_stay && (
            <div className="worker-list-row">
              <span className="worker-avatar" style={{ borderRadius: 12, fontWeight: 600 }}>{bed.next_stay.bed.code}</span>
              <div className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="muted" style={{ fontSize: 15 }}>{t('bed.next')}</span>
                <span style={{ fontWeight: 500 }}>{shortDate(bed.next_stay.date_from, lang)} — {shortDate(bed.next_stay.date_to, lang)}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
