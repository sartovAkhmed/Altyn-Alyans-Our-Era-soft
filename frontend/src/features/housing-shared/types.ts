// Shared housing types — mirror docs/API.md. Used by floor-map, decisions, timeline, search, guests, staff.

export type PersonType = 'employee' | 'guest'
export type Sex = 'M' | 'F'
export type Shift = 'DAY' | 'NIGHT'

export type Person = {
  type: PersonType
  id: number
  tab_number: string | null
  external_id: string | null
  full_name: string
  sex: Sex
  department: string | null
  position: string | null
  category: 'ITR' | 'WORKER' | null
  shift: Shift | null
  rotation_group: string | null
  camp_id: number | null
  organization: string | null
  bed_code?: string | null
}

export type PersonRef = { type: PersonType; id: number }

export type Reason = { code: string; text: string; params?: Record<string, unknown> }
export type RuleApplied = { code: string; points: number; text: string }

export type StayStatus = 'proposed' | 'confirmed' | 'cancelled'

/** Stay as returned by GET stays / beds/{id}. */
export type Stay = {
  id: number
  bed: { id: number; code: string; room_code: string; building_code: string; camp_id: number }
  person: Person
  date_from: string
  date_to: string
  status: StayStatus
  source?: string
  score?: number | null
  reason?: Reason | null
  rules_applied?: RuleApplied[]
  confirmed_by?: string | number | null
  confirmed_at?: string | null
  /** Disputed proposal: confirm-bulk without ids skips it. */
  contested?: boolean
  import_batch?: number | null
}

/** Stay embedded into the floor map bed. */
export type MapStay = { id: number; status: StayStatus; date_from: string; date_to: string; person: Person }

export type BedState = 'free' | 'occupied' | 'partner_away' | 'guest' | 'repair'

export type MapBed = {
  id: number
  code: string
  number: number
  state: BedState
  /** The bed itself: in service, under repair or broken (H5). `state` is `repair` for the last two. */
  status?: 'active' | 'repair' | 'broken'
  is_assigned: boolean
  partners: Person[]
  stay: MapStay | null
  next_stay: MapStay | null
  /** Free today, but someone is booked to arrive later. */
  booked?: boolean
  /** Current stay is proposed and waits for the commandant's confirmation. */
  pending?: boolean
  /** Only in GET my/floor: the current user's own bed. */
  mine?: boolean
}

export type MapRoom = {
  id: number
  code: string
  capacity: number
  status: 'active' | 'repair'
  plan_x: number | null
  plan_y: number | null
  plan_side: 'top' | 'bottom' | '' | null
  shift: Shift | null
  beds: MapBed[]
}

export type FloorMap = {
  floor: { id: number; number: number; is_female: boolean; building: { id: number; code: string; camp_id: number } }
  date: string
  rooms: MapRoom[]
}

export type Camp = { id: number; name: string; code: string }
export type Building = { id: number; camp: number; code: string; name?: string }
export type Floor = { id: number; building: number; number: number; is_female: boolean }

export type RuleViolation = { rule_code: string; text: string }
export type RuleWarning = { rule_code: string; text: string; points: number }

/** POST stays/check */
export type CheckResult = { ok: boolean; violations: RuleViolation[]; warnings: RuleWarning[]; score: number | null }

/** GET candidates */
export type Candidate = { bed_id: number; bed_code: string; ok: boolean; score: number | null; violations: RuleViolation[]; warnings: RuleWarning[] }

export type BedCardData = {
  bed: { id: number; code: string; number?: number; is_assigned?: boolean }
  room: { id: number; floor?: number; floor_id?: number; code: string; capacity: number; status: 'active' | 'repair' }
  partners: Person[]
  current: Stay | null
  history: Stay[]
  future: Stay[]
}

export type DecisionKind = 'newcomer' | 'no_bed' | 'own_bed_busy' | 'conflict' | 'repair' | 'warning' | 'guest_shortage'

export type PendingDecision = {
  id: number
  kind: DecisionKind | string
  person: Person | null
  camp_id: number | null
  date_from: string | null
  date_to: string | null
  rule_code: string
  reason: Reason | null
  created_at: string
  import_batch: number | null
}

export type Paginated<T> = { count: number; results: T[] }
