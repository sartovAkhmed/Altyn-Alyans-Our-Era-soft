import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'

export type Report = { code: string; title: string; fields: { key: string; label: string }[]; filters: string[] }
export type ExportFormat = 'xlsx' | 'csv' | 'pdf'
export type ExportTemplate = { id: number; name: string; report: string; fields: string[]; format: ExportFormat; filters: Record<string, unknown> }
export type ExportRequest = { report: string; fields: string[]; format: ExportFormat; filters: Record<string, unknown> }

export const useReports = () => useQuery({ queryKey: ['export-reports'], queryFn: () => api.get<Report[]>('exports/reports') })
export const useTemplates = () => useQuery({ queryKey: ['export-templates'], queryFn: () => api.get<ExportTemplate[]>('export-templates') })

export function useRunExport() {
  return useMutation({
    mutationFn: (r: ExportRequest) => api.download('exports', r, `${r.report}.${r.format}`),
  })
}

export function useSaveTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: Omit<ExportTemplate, 'id'> & { id?: number }) => (id ? api.patch<ExportTemplate>(`export-templates/${id}`, body) : api.post<ExportTemplate>('export-templates', body)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['export-templates'] }),
  })
}

export function useDeleteTemplate() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: (id: number) => api.delete(`export-templates/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['export-templates'] }) })
}
