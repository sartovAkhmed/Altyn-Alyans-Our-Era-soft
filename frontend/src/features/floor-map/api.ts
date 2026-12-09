// Floor map queries (docs/API.md: floors/{id}/map, candidates, stays?person=).
import { useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import {
  housingKeys,
  unwrapList,
  type BedCardData,
  type Candidate,
  type FloorMap,
  type Paginated,
  type Person,
  type PersonRef,
  type Stay,
} from '@/features/housing-shared'

export function useFloorMap(floor: number | null, date: string) {
  return useQuery({
    queryKey: housingKeys.floorMap(floor, date),
    enabled: floor != null,
    queryFn: () => api.get<FloorMap>(`floors/${floor}/map`, { date }),
    placeholderData: (prev) => (prev?.floor.id === floor ? prev : undefined),
  })
}

export function useCandidates(params: { person: PersonRef; date_from: string; date_to: string; floor: number } | null) {
  return useQuery({
    queryKey: ['candidates', params],
    enabled: !!params && params.date_from < params.date_to,
    queryFn: async () =>
      unwrapList(
        await api.get<Candidate[] | Paginated<Candidate>>('candidates', {
          person_type: params!.person.type,
          person_id: params!.person.id,
          date_from: params!.date_from,
          date_to: params!.date_to,
          floor: params!.floor,
        }),
      ),
  })
}

type GuestBookingLite = {
  id: number
  external_id: string | null
  full_name: string
  sex: 'M' | 'F'
  organization: string | null
  date_from: string
  date_to: string
  camp: number | null
}

export type PersonLookup = { person: Person; date_from?: string; date_to?: string }

/** Resolve a person from the URL (?person=employee:12) when it is not in the pending list. */
export function usePersonLookup(ref: PersonRef | null, enabled: boolean) {
  return useQuery({
    queryKey: ['person-lookup', ref?.type, ref?.id],
    enabled: !!ref && enabled,
    retry: false,
    queryFn: async (): Promise<PersonLookup> => {
      if (ref!.type === 'employee') return { person: await api.get<Person>(`employees/${ref!.id}`) }
      const b = await api.get<GuestBookingLite>(`guest-bookings/${ref!.id}`)
      return {
        person: {
          type: 'guest',
          id: b.id,
          tab_number: null,
          external_id: b.external_id,
          full_name: b.full_name,
          sex: b.sex,
          department: null,
          position: null,
          category: null,
          shift: null,
          rotation_group: null,
          camp_id: b.camp,
          organization: b.organization,
        },
        date_from: b.date_from,
        date_to: b.date_to,
      }
    },
  })
}

export type PersonLocation = { stay: Stay; floor: number; bed: number }

/** Where does the person live on a date? (stays?person=employee:12&date=) → bed → floor. */
export function useLocatePerson(ref: PersonRef | null, date: string) {
  return useQuery({
    queryKey: ['locate-person', ref?.type, ref?.id, date],
    enabled: !!ref,
    retry: false,
    queryFn: async (): Promise<PersonLocation | null> => {
      const stays = unwrapList(await api.get<Stay[] | Paginated<Stay>>('stays', { person: `${ref!.type}:${ref!.id}`, date }))
      const stay =
        stays.find((s) => s.status !== 'cancelled' && s.date_from <= date && date < s.date_to) ??
        stays.find((s) => s.status !== 'cancelled' && s.date_from >= date)
      if (!stay) return null
      const card = await api.get<BedCardData>(`beds/${stay.bed.id}/card`, { date })
      const floor = card.room.floor_id ?? card.room.floor
      return floor != null ? { stay, floor, bed: stay.bed.id } : null
    },
  })
}
