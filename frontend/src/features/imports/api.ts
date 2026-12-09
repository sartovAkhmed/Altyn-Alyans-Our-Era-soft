import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'

export type Issue = string | { code?: string; field?: string; text?: string; detail?: string }
/** Per-field difference between the system value and the incoming file value (SPEC 6, Q9). */
export type DiffEntry = { system: unknown; file: unknown; choice?: 'system' | 'file' }

export type RowDiff = { change?: 'new' | 'changed' | 'removed' | 'same'; fields?: Record<string, DiffEntry> }

export type ImportStats = {
  arrival: number
  departure: number
  errors: number
  warnings: number
  newcomers: number
  changed?: number
  removed?: number
  unchanged?: number
  allocated?: number
  pending?: number
}

export type ImportBatch = {
  id: number
  file_name: string
  shift_date: string | null
  status: 'parsed' | 'applied' | 'rejected' | 'superseded'
  uploaded_at: string
  applied_at: string | null
  file_errors: { code?: string; text: string }[]
  stats: ImportStats
  is_repeat: boolean
  is_identical?: boolean
  previous: number | null
  rows?: ImportRow[]
}

export type ImportRow = {
  id: number
  sheet: 'arrival' | 'departure'
  row_no: number
  raw: Record<string, unknown>
  status: string
  errors: Issue[]
  warnings: Issue[]
  diff: RowDiff | null
  is_newcomer: boolean
  applied_at?: string | null
}

export type ApplyResult = {
  stats: { released: number; allocated: number; own_bed: number; pending: number; newcomers_created: number; already_housed?: number; not_living?: number; removed?: number }
  proposals: unknown[]
  decisions: unknown[]
}

export const useImports = () => useQuery({ queryKey: ['imports'], queryFn: () => api.get<ImportBatch[]>('imports') })
export const useImport = (id: number) => useQuery({ queryKey: ['imports', id], queryFn: () => api.get<ImportBatch>(`imports/${id}`) })

export function useUpload() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return api.post<ImportBatch>('imports', fd)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['imports'] }),
  })
}

export function usePatchRow(batchId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ rowId, raw, diff_choices }: { rowId: number; raw?: Record<string, unknown>; diff_choices?: Record<string, 'system' | 'file'> }) =>
      api.patch<ImportRow>(`imports/${batchId}/rows/${rowId}`, { raw, diff_choices }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['imports', batchId] }),
  })
}

export function useApply(batchId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<ApplyResult>(`imports/${batchId}/apply`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['imports'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useConfirmBulk() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (batchId: number) => api.post<{ confirmed: number }>('stays/confirm-bulk', { import_batch: batchId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dashboard'] }),
  })
}
