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


/** "stay.assign" -> "Заселение на койку"; unknown codes stay as they are. */
export function actionLabel(code: string): string {
  return i18n.t(`audit:actions.${code.replace(/\./g, '__')}`, { defaultValue: code })
}

/** "housing.stay", "514" -> "Проживание №514". */
export function objectLabel(type: string, id: string | number | null | undefined): string {
  const model = type.split('.').pop() ?? type
  const name = type ? i18n.t(`audit:objects.${model}`, { defaultValue: type }) : ''
  return [name, id ? `№${id}` : ''].filter(Boolean).join(' ')
}
