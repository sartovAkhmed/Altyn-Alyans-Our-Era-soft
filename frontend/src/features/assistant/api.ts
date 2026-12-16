import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'

export type ChatMessage = { role: 'user' | 'assistant'; text: string }

/** Is the assistant on (a key is set on the server). Off → no button at all. */
export function useAssistantEnabled() {
  return useQuery({
    queryKey: ['assistant'],
    queryFn: () => api.get<{ enabled: boolean }>('assistant'),
    staleTime: 10 * 60_000,
    retry: false,
  })
}

export function useAssistantChat() {
  return useMutation({
    mutationFn: (body: { messages: ChatMessage[]; page: string; lang: string }) => api.post<{ reply: string }>('assistant', body),
  })
}
