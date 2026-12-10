import i18n from 'i18next'

// Action codes written by backend services (log_action). Order = how they are listed in the filter.
export const AUDIT_ACTIONS = [
  'activitytype.create',
  'activitytype.delete',
  'activitytype.update',
  'auth.unknown_login',
  'auth.unknown_login.resolve',
  'bed.create',
  'bed.delete',
  'bed.set_status',
  'bed.update',
  'booking.attendance',
  'booking.attendance_late',
  'booking.auto_cancel',
  'booking.cancel',
  'booking.cancel_admin',
  'booking.create',
  'booking.offline_reject',
  'building.create',
  'building.delete',
  'building.update',
  'building_department.create',
  'building_department.delete',
  'building_department.update',
  'camp.create',
  'camp.delete',
  'camp.update',
  'decision.create',
  'decision.resolve',
  'decision.update',
  'employee.create',
  'employee.deactivate',
  'employee.link_email',
  'employee.update',
  'export.generate',
  'export_template.create',
  'export_template.delete',
  'export_template.update',
  'floor.create',
  'floor.delete',
  'floor.update',
  'guest.assigned',
  'guest.blocked',
  'guest.cancel',
  'guest.create',
  'guest.reissue_code',
  'guest.unblocked',
  'guest.update',
  'guest_booking.reissue_code',
  'import.apply',
  'import.rejected',
  'import.row_update',
  'import.upload',
  'interest.create',
  'interest.delete',
  'room.create',
  'room.delete',
  'room.position',
  'room.set_status',
  'room.update',
  'rule.update',
  'scheduletemplate.create',
  'scheduletemplate.delete',
  'scheduletemplate.update',
  'section.create',
  'section.delete',
  'section.update',
  'service_request.cancel',
  'service_request.create',
  'service_request.set_status',
  'session.cancel',
  'session.layout',
  'session.team_name',
  'session.team_name_clear',
  'session.team_rename',
  'session.update',
  'sessions.capacity_sync',
  'sessions.generate',
  'sportobject.create',
  'sportobject.delete',
  'sportobject.update',
  'stay.assign',
  'stay.cancel',
  'stay.checkout',
  'stay.confirm',
  'stay.departure',
  'stay.extend',
  'stay.move',
  'stay.propose',
  'stay.release',
  'user.create',
] as const

// Object types (Django model labels) that appear in the journal.
export const AUDIT_OBJECTS = ['housing.stay', 'camps.room', 'camps.bed', 'housing.guestbooking', 'housing.pendingdecision', 'staff.employee', 'sports.booking', 'sports.session', 'service_requests.servicerequest', 'imports.importbatch', 'housing.ruleconfig', 'camps.camp', 'camps.building', 'camps.floor', 'sports.sportobject', 'sports.section', 'sports.activitytype', 'sports.scheduletemplate'] as const


/**
 * "stay.assign" -> "Заселение на койку". A code without its own text falls back to
 * "<object>: <verb>" ("bed.set_status" -> "Койка: изменение статуса") instead of the raw code.
 */
export function actionLabel(code: string): string {
  const own = i18n.t(`audit:actions.${code.replace(/\./g, '__')}`, { defaultValue: '' })
  if (own) return own
  const [model = '', ...rest] = code.split('.')
  const verb = rest.join('_')
  const name = i18n.t(`audit:objects.${model}`, { defaultValue: '' })
  if (!name || !verb) return code
  return `${name}: ${i18n.t(`audit:verbs.${verb}`, { defaultValue: verb.replace(/_/g, ' ') })}`
}

/** Where a journal object lives on the floor map (from the API). */
export type ObjectRef = { floor?: number; room?: number; bed?: number; person?: string | null; date?: string }

/**
 * "Койка П1-209-2" when the API knows the object's name, else "Койка №38".
 * The type name is dropped when the label already says it all (a person's name for a case).
 */
export function objectName(e: { object_type: string; object_id: string | number; object_label?: string | null }): string {
  if (!e.object_label) return objectLabel(e.object_type, e.object_id)
  const type = objectLabel(e.object_type, null)
  return type ? `${type} ${e.object_label}` : e.object_label
}

/** Floor-map link for the object, or null when it has no place on the map. */
export function objectLink(ref: ObjectRef | null | undefined): string | null {
  if (!ref || (ref.floor == null && !ref.person)) return null
  const p = new URLSearchParams()
  for (const k of ['floor', 'room', 'bed', 'person', 'date'] as const) if (ref[k] != null && ref[k] !== '') p.set(k, String(ref[k]))
  return `/floor-map?${p}`
}

/** "housing.stay", "514" -> "Проживание №514". */
export function objectLabel(type: string, id: string | number | null | undefined): string {
  const model = type.split('.').pop() ?? type
  const name = type ? i18n.t(`audit:objects.${model}`, { defaultValue: type }) : ''
  return [name, id ? `№${id}` : ''].filter(Boolean).join(' ')
}
