import type { TFunction } from 'i18next'
import type { Notification } from './api'

type Payload = { title_key?: string; params?: Record<string, unknown>; text?: string; link?: string } & Record<string, unknown>

/** Human text of a notification: payload.title_key (translatable on the client), then kind, then payload.text. */
export function notificationText(t: TFunction, n: Pick<Notification, 'kind' | 'payload'>): string {
  const p = (n.payload ?? {}) as Payload
  const params = { ...p, ...(p.params ?? {}) }
  if (p.title_key) {
    const v = t(p.title_key, { ...params, defaultValue: '' })
    if (v) return v
  }
  const byKind = t(`notifications:kinds.${n.kind}`, { ...params, defaultValue: '' })
  if (byKind) return byKind
  if (typeof p.text === 'string') return p.text
  return n.kind
}

/** Where a notification leads; admins go to admin pages, workers to the mobile app. */
export function notificationLink(n: Pick<Notification, 'kind' | 'payload'>, role?: string): string | null {
  const p = (n.payload ?? {}) as Payload
  const admin = !!role && !['worker', 'guest'].includes(role)
  if (typeof p.link === 'string' && admin !== p.link.startsWith('/m')) return p.link
  switch (n.kind) {
    case 'bed_assigned':
    case 'moved':
      return admin ? null : '/m'
    case 'session_cancelled':
    case 'session_changed':
    case 'booking_auto_cancelled':
    case 'booking_rejected':
    case 'seat_freed':
      return admin ? (role === 'sport_admin' || role === 'superadmin' ? '/sports' : role === 'instructor' ? '/instructor' : '/notifications') : '/m/sport'
    case 'request_new':
      return admin ? '/requests' : null
    case 'request_status':
      return admin ? null : '/m/requests'
    case 'decision_new':
      return admin ? '/decisions' : null
    case 'proposals_new':
      return admin ? '/decisions?tab=proposals' : null
    case 'unknown_email':
      return admin ? '/audit' : null
    default:
      return null
  }
}
