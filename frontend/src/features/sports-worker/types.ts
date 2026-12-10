// Response shapes of the sports API (docs/API.md, section "Спорт"). Shared by worker, admin and instructor screens.
export type LayoutTemplate = 'cards' | 'seats' | 'teams' | 'gym'
/** 3D scene of a field with teams (layout.sport); the backend accepts only these (services.TEAM_SPORTS). */
export const TEAM_SPORTS = ['football', 'volleyball', 'basketball'] as const
export type TeamSport = (typeof TEAM_SPORTS)[number]
export const MACHINE_KINDS = ['treadmill', 'bike', 'rower', 'bench', 'rack', 'station'] as const
export type MachineKind = (typeof MACHINE_KINDS)[number]

/** Layout JSON as stored by the backend (services.layout_slots):
 *  seats: {seats: [{code}], rows?, cols?}   teams: {teams: [{code, size}]} (seat code "T1-3")   gym: {machines: [{code, name}]} */
export type Layout = {
  rows?: number
  cols?: number
  seats?: { code: string }[]
  teams?: { code: string; size: number }[]
  /** gym: kind picks the 3D model; name is optional (e.g. «Дорожка у окна»). */
  machines?: { code: string; name: string; kind?: MachineKind }[]
  /** teams only: which 3D scene to show (football when not chosen). */
  sport?: TeamSport
}

export type SessionItem = {
  id: number
  section: { id: number; name: string; activity_type: string; layout_template: LayoutTemplate; instructor_name?: string | null }
  object: { id: number; name: string }
  starts_at: string
  ends_at: string
  capacity: number
  booked: number
  free: number
  my_booking: { id: number; status: BookingStatus; seat_code: string | null } | null
  can_book: boolean
  block: { rule_code: string; text: string } | null
  warning: { rule_code: string; text: string } | null
  interested: boolean
}

/** team_names: SP19, team code -> name given by its first player; layout_overridden: SP20, the session has its own layout. */
export type SessionDetail = SessionItem & { layout?: Layout | null; seats?: string[]; taken_seats?: string[]; team_names?: Record<string, string>; layout_overridden?: boolean }

export type BookingStatus = 'booked' | 'pending' | 'cancelled' | 'rejected'

export type Booking = {
  id: number
  session: number
  status: BookingStatus
  seat_code: string
  /** SP19: name of the booking's team (teams template). */
  team_name?: string
  attendance: '' | 'attended' | 'no_show'
  warning?: { rule_code: string; text: string } | null
  session_info?: {
    id: number
    starts_at: string
    ends_at: string
    is_cancelled: boolean
    cancel_window_minutes: number
    section: { id: number; name: string }
    object: { id: number; name: string }
  }
}

export type Person = { id: number; full_name: string; tab_number?: string | null; sex?: string; department?: string | null; shift?: string | null }

/** The signed-in person as shown on the pass (GET my/bed -> me). Guest-only fields are set when type is 'guest'. */
export type PassPerson = Person & {
  type: 'employee' | 'guest'
  external_id: string | null
  rotation_group: string | null
  organization: string | null
  purpose?: string
  date_from?: string
  date_to?: string
}

export type MyBed = {
  me: PassPerson | null
  stay: { id: number; bed: { id: number; code: string; room_code: string; building_code: string; camp_id: number }; date_from: string; date_to: string; status: string } | null
  next_stay: { id: number; bed: { code: string; room_code: string; building_code: string }; date_from: string; date_to: string } | null
  partner: Person | null
  roommates: Person[]
}

export type RecurringResult = {
  created: Booking[]
  failed: { session_id: number; starts_at: string; rule_code: string; text: string }[]
}
