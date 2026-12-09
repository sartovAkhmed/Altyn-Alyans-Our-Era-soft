import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'

export type Employee = {
  type: 'employee'
  id: number
  tab_number: string
  full_name: string
  sex: 'M' | 'F'
  department: string | null
  department_id: number | null
  position: string
  category: 'ITR' | 'WORKER'
  shift: 'DAY' | 'NIGHT'
  rotation_group: string
  camp_id: number
  email: string | null
  is_active: boolean
  partner: { id: number; tab_number: string; full_name: string } | null
  bed_code: string | null
  manual_overrides: Record<string, unknown>
}

export type StaffWarning = { code: string; text: string; params?: Record<string, unknown> }
export type EmployeeSaved = Employee & { warnings?: StaffWarning[] }

export type Page<T> = { count: number; results: T[] }

export type EmployeeFilters = { search?: string; camp?: string; department?: string; shift?: string; sex?: string; category?: string; is_active?: string; page: number }
export const PAGE_SIZE = 25

export type EmployeeInput = {
  tab_number: string
  full_name: string
  sex: string
  email?: string | null
  department?: number | null
  position?: string
  category?: string
  camp: number
  shift?: string
  rotation_group?: string
}

export const useEmployees = (f: EmployeeFilters) =>
  useQuery({
    queryKey: ['employees', f],
    placeholderData: keepPreviousData,
    queryFn: () => api.get<Page<Employee>>('employees', { ...f, page_size: PAGE_SIZE }),
  })

function useInvalidate() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['employees'] })
}

export function useSaveEmployee() {
  const inv = useInvalidate()
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<EmployeeInput> & { id?: number }) => (id ? api.patch<EmployeeSaved>(`employees/${id}`, body) : api.post<EmployeeSaved>('employees', body)),
    onSuccess: inv,
  })
}

export function useDeactivate() {
  const inv = useInvalidate()
  return useMutation({ mutationFn: ({ id, reason }: { id: number; reason: string }) => api.post(`employees/${id}/deactivate`, { reason }), onSuccess: inv })
}

export function useLinkEmail() {
  const inv = useInvalidate()
  return useMutation({ mutationFn: ({ id, email }: { id: number; email: string }) => api.post(`employees/${id}/link-email`, { email }), onSuccess: inv })
}
