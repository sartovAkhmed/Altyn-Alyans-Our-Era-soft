import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '@/api/client'
import type { LoginResponse, Role } from '@/app/auth'

export type AuthConfig = { demo_login: boolean; google_client_id: string }
export type DemoUser = { username: string; role: Role; full_name: string; camp_name: string | null }

export function useAuthConfig() {
  return useQuery({ queryKey: ['auth-config'], queryFn: () => api.get<AuthConfig>('auth/config'), retry: 1 })
}

export function useDemoUsers(enabled: boolean) {
  return useQuery({ queryKey: ['demo-users'], enabled, queryFn: () => api.get<DemoUser[]>('auth/demo-users') })
}

export function useDemoLogin() {
  return useMutation({ mutationFn: (username: string) => api.post<LoginResponse>('auth/demo', { username }) })
}

export function useGoogleLogin() {
  return useMutation({ mutationFn: (credential: string) => api.post<LoginResponse>('auth/google', { credential }) })
}

export function useGuestLogin() {
  return useMutation({
    mutationFn: (v: { booking_id: string; code: string }) => api.post<LoginResponse>('auth/guest', v),
  })
}
