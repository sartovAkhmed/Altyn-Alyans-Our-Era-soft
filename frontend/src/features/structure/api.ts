import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'

export type Camp = { id: number; name: string; code: string; shift_warning_minutes?: number; noshow_block_count?: number | null; noshow_block_days?: number }
export type Building = { id: number; camp: number; code: string; name?: string; purpose?: string; is_guest_default?: boolean }
export type Floor = { id: number; building: number; number: number; is_female: boolean }
export type RoomStatus = 'active' | 'repair'
export type Room = {
  id: number
  floor: number
  code: string
  capacity: number
  status: RoomStatus
  plan_x: number | null
  plan_y: number | null
  plan_side: 'top' | 'bottom' | '' | null
  beds_count: number
}
export type BedStatus = 'active' | 'repair' | 'broken'
export type Bed = { id: number; room: number; code: string; number?: number; partner_a?: number | null; partner_b?: number | null; status?: BedStatus }
export type Department = { id: number; name: string }
/** S1 mapping row: empty field = any. */
export type BuildingDepartment = { id: number; building: number; department: number | null; category: string; shift: string; sex: string; is_guest: boolean }

type Q = Record<string, string | number | undefined>

export const useCamps = () => useQuery({ queryKey: ['camps'], queryFn: () => api.get<Camp[]>('camps') })
export const useBuildings = (camp?: number, enabled = true) =>
  useQuery({ queryKey: ['buildings', camp ?? null], enabled, queryFn: () => api.get<Building[]>('buildings', { camp }) })
export const useFloors = (building?: number) =>
  useQuery({ queryKey: ['floors', building], enabled: !!building, queryFn: () => api.get<Floor[]>('floors', { building }) })
export const useCampFloors = (camp?: number) =>
  useQuery({ queryKey: ['floors', 'camp', camp], enabled: !!camp, queryFn: () => api.get<Floor[]>('floors', { camp }) })
export const useRooms = (q: { floor?: number; building?: number; camp?: number }, enabled = true) =>
  useQuery({ queryKey: ['rooms', q], enabled, queryFn: () => api.get<Room[]>('rooms', q) })
export const useBeds = (room?: number) =>
  useQuery({ queryKey: ['beds', room], enabled: !!room, queryFn: () => api.get<Bed[]>('beds', { room }) })
export const useDepartments = () => useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('departments') })
export const useBuildingDepartments = () =>
  useQuery({ queryKey: ['building-departments'], queryFn: () => api.get<BuildingDepartment[]>('building-departments') })

export type CrudResource = 'camps' | 'buildings' | 'floors' | 'rooms' | 'beds' | 'building-departments'

/** Create / update / delete for any structure resource; invalidates all structure caches. */
export function useStructureMutations(resource: CrudResource) {
  const qc = useQueryClient()
  const inv = () => {
    for (const k of ['camps', 'buildings', 'floors', 'rooms', 'beds', 'building-departments', 'floor-map']) void qc.invalidateQueries({ queryKey: [k] })
  }
  return {
    create: useMutation({ mutationFn: (b: Q | object) => api.post(resource, b), onSuccess: inv }),
    update: useMutation({ mutationFn: ({ id, ...b }: { id: number } & object) => api.patch(`${resource}/${id}`, b), onSuccess: inv }),
    remove: useMutation({ mutationFn: (id: number) => api.delete(`${resource}/${id}`), onSuccess: inv }),
  }
}

export function useSetRoomStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status, reason }: { id: number; status: RoomStatus; reason: string }) => api.post(`rooms/${id}/set-status`, { status, reason }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rooms'] })
      void qc.invalidateQueries({ queryKey: ['floor-map'] })
    },
  })
}

/** One bed in or out of service (H5): repair / broken / active. */
export function useSetBedStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status, reason }: { id: number; status: BedStatus; reason: string }) => api.post<Bed>(`beds/${id}/set-status`, { status, reason }),
    onSuccess: () => {
      for (const k of ['beds', 'rooms', 'floor-map', 'decisions']) void qc.invalidateQueries({ queryKey: [k] })
    },
  })
}

export function useRoomPosition() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...b }: { id: number; plan_x: number; plan_y: number; plan_side: string }) => api.patch<Room>(`rooms/${id}/position`, b),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rooms'] })
      void qc.invalidateQueries({ queryKey: ['floor-map'] })
    },
  })
}
