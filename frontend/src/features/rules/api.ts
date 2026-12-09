import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'

export type RuleConfig = { code: string; enabled: boolean; is_hard: boolean; weight: number; params: Record<string, unknown> }

export const useRuleConfigs = () => useQuery({ queryKey: ['rules'], queryFn: () => api.get<RuleConfig[]>('rules') })

export function usePatchRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ code, ...body }: { code: string } & Partial<Pick<RuleConfig, 'enabled' | 'is_hard' | 'weight'>>) => api.patch<RuleConfig>(`rules/${code}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  })
}
