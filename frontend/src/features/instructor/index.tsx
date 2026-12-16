// Instructor (desktop) at /instructor/*: my sections -> sessions -> roster with attendance. Sport admins can use it too.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { api } from '@/api/client'
import { useAuth } from '@/app/auth'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, PageHeader } from '@/brand/components'
import type { AdminSession, Roster, RosterBooking, Section } from '../sports-admin/api'
import { SessionLayoutPanel } from '../sports-admin/SessionLayoutPanel'
import { teamLabel, teamOfSeat } from '../sports-worker/helpers'
import { addDays, dayKey, formatDateTime, formatTime, todayKey } from '../sports-worker/format'
import { attendanceState, changedItems, sessionDay, type Attendance } from './helpers'

function SessionsList() {
  const { t, i18n } = useTranslation('instructor')
  const sections = useQuery({ queryKey: ['instructor', 'sections'], queryFn: () => api.get<Section[]>('sections') })
  const [sectionId, setSectionId] = useState<number | null>(null)
  const from = useMemo(() => todayKey(), [])
  const active = sectionId ?? sections.data?.[0]?.id ?? null
  const sessions = useQuery({
    queryKey: ['instructor', 'sessions', active],
    queryFn: () => api.get<AdminSession[]>('sessions', { section: active ?? undefined, from, to: addDays(from, 14) }),
    enabled: active !== null,
  })
  if (sections.isLoading) return <Loading />
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <ErrorBox error={sections.error ?? sessions.error} />
      {sections.data?.length === 0 && <EmptyState>{t('noSections')}</EmptyState>}
      <div className="row wrap" style={{ marginBottom: 16 }}>
        {sections.data?.map((s) => (
          <Button key={s.id} variant={s.id === active ? 'primary' : 'secondary'} onClick={() => setSectionId(s.id)}>{s.name}</Button>
        ))}
      </div>
      {sessions.isLoading && <Loading />}
      <div className="grid-cards">
        {sessions.data?.map((s) => (
          <Link key={s.id} to={`session/${s.id}`} style={{ textDecoration: 'none' }}>
            <Card className={`card-link ${dayKey(s.starts_at) === from ? 'is-today' : ''}`}>
              <div className="caps">{dayKey(s.starts_at) === from ? `${t('today')} · ${sessionDay(s.starts_at, i18n.language)}` : sessionDay(s.starts_at, i18n.language)}</div>
              <div style={{ fontSize: 22, fontWeight: 300 }}>{formatTime(s.starts_at, i18n.language)}–{formatTime(s.ends_at, i18n.language)}</div>
              <Badge tone={s.booked > 0 ? 'primary' : undefined}>{t('booked', { booked: s.booked, capacity: s.capacity })}</Badge>
            </Card>
          </Link>
        ))}
      </div>
    </>
  )
}

function RosterPage() {
  const { t, i18n } = useTranslation('instructor')
  const { pathname } = useLocation()
  const { id } = useParams()
  const sid = Number(id)
  const { me } = useAuth()
  const qc = useQueryClient()
  const roster = useQuery({ queryKey: ['instructor', 'roster', sid], queryFn: () => api.get<Roster>(`sessions/${sid}/roster`) })
  const [edits, setEdits] = useState<Record<number, Attendance>>({})
  const [reason, setReason] = useState('')
  const save = useMutation({
    mutationFn: (items: { booking: number; attendance: Attendance }[]) => api.post(`sessions/${sid}/attendance`, { items, reason: reason.trim() || undefined }),
    onSuccess: () => {
      setEdits({})
      void qc.invalidateQueries({ queryKey: ['instructor', 'roster', sid] })
    },
  })
  if (roster.isLoading) return <Loading />
  if (roster.error || !roster.data) return <ErrorBox error={roster.error} />
  const { session, bookings, interested, team_names } = roster.data
  const place = (seat: string) => {
    const team = teamOfSeat(seat)
    return team ? `${teamLabel(team, team_names, (c) => t('worker:picker.unnamedTeam', { code: c }))} · ${seat}` : seat || '—'
  }
  const isAdmin = me?.role === 'superadmin' || me?.role === 'sport_admin'
  const win = attendanceState(session.starts_at, session.ends_at)
  const outside = win !== 'open'
  const locked = outside && !isAdmin // SP13: late marking is for the sport admin only
  const current = Object.fromEntries(bookings.map((b) => [b.id, b.attendance]))
  const items = changedItems(current, edits)
  const valueOf = (b: RosterBooking) => edits[b.id] ?? (b.attendance as Attendance | null)
  const needReason = outside && isAdmin

  const toggle = (b: RosterBooking, v: Attendance) => setEdits({ ...edits, [b.id]: v })
  return (
    <>
      <Link to={pathname.replace(/\/session\/.*$/, '')}>← {t('back')}</Link>
      <PageHeader title={typeof session.section === 'object' ? session.section.name : t('roster')} subtitle={`${formatDateTime(session.starts_at, i18n.language)} – ${formatTime(session.ends_at, i18n.language)}`} />
      {outside && (
        <div className="alert" style={{ marginBottom: 16, borderLeftColor: 'var(--c-accent)' }}>
          SP13: {win === 'before' ? t('sp13Before') : t('sp13After')} {locked ? t('sp13Locked') : t('sp13Admin')}
        </div>
      )}
      <ErrorBox error={save.error} />
      <table className="table">
        <thead><tr><th>{t('name')}</th><th>{t('room')}</th><th>{t('place')}</th><th>{t('attendance')}</th></tr></thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id}>
              <td>{b.full_name}</td><td>{b.room_code || '—'}</td><td>{place(b.seat_code)}</td>
              <td className="row">
                <Button size="sm" variant={valueOf(b) === 'attended' ? 'primary' : 'secondary'} disabled={locked} onClick={() => toggle(b, 'attended')}>{t('attended')}</Button>
                <Button size="sm" variant={valueOf(b) === 'no_show' ? 'danger' : 'secondary'} disabled={locked} onClick={() => toggle(b, 'no_show')}>{t('noShow')}</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {bookings.length === 0 && <EmptyState>{t('noBookings')}</EmptyState>}
      {needReason && items.length > 0 && <input className="input" style={{ marginTop: 12, maxWidth: 480 }} placeholder={t('reasonPh')} value={reason} onChange={(e) => setReason(e.target.value)} />}
      <div style={{ marginTop: 12 }}>
        <Button loading={save.isPending} disabled={locked || items.length === 0 || (needReason && !reason.trim())} onClick={() => save.mutate(items)}>{t('save', { count: items.length })}</Button>
        {save.isSuccess && <span className="text-norm" style={{ marginLeft: 12 }}>{t('saved')}</span>}
      </div>
      <h3 style={{ marginTop: 24 }}>{t('layout')}</h3>
      <div className="muted" style={{ marginBottom: 8 }}>{t('layoutHint')}</div>
      <SessionLayoutPanel sessionId={sid} />
      <h3 style={{ marginTop: 24 }}>{t('interested')} ({interested.length})</h3>
      {interested.length === 0 ? <div className="muted">{t('noInterested')}</div> : <ul>{interested.map((i, k) => <li key={k}>{i.full_name}{i.room_code ? ` · ${i.room_code}` : ''}</li>)}</ul>}
    </>
  )
}

export default function InstructorPage() {
  return (
    <Routes>
      <Route index element={<SessionsList />} />
      <Route path="session/:id" element={<RosterPage />} />
      <Route path="*" element={<Navigate to="." replace />} />
    </Routes>
  )
}
