import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { api, getTokens, setTokens, type Tokens } from '@/api/client'

export type Role = 'superadmin' | 'commandant' | 'hr' | 'sport_admin' | 'instructor' | 'worker' | 'guest'

/** Shape of GET /api/v1/auth/me */
export type Me = {
  id: number
  username: string
  full_name: string
  email: string | null
  role: Role
  camp: number | null
  camp_name: string | null
  employee: number | null
  guest_booking: number | null
  language: string
  is_demo: boolean
}

export type LoginResponse = Tokens & { user: Me }

type AuthCtx = {
  me: Me | null
  loading: boolean
  login: (resp: LoginResponse) => void
  logout: () => void
}

const Ctx = createContext<AuthCtx | null>(null)

const OFFLINE_ME_KEY = 'vakhta.me'

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const hasTokens = !!getTokens()
  const meQuery = useQuery({
    queryKey: ['me'],
    enabled: hasTokens,
    queryFn: async () => {
      try {
        const me = await api.get<Me>('auth/me')
        localStorage.setItem(OFFLINE_ME_KEY, JSON.stringify({ me, at: Date.now() }))
        return me
      } catch (e) {
        // Offline session lives 7 days after last online check (A4).
        if (!navigator.onLine) {
          const raw = localStorage.getItem(OFFLINE_ME_KEY)
          if (raw) {
            const { me, at } = JSON.parse(raw) as { me: Me; at: number }
            if (Date.now() - at < 7 * 24 * 3600 * 1000) return me
          }
        }
        throw e
      }
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  })

  const login = useCallback(
    (resp: LoginResponse) => {
      setTokens({ access: resp.access, refresh: resp.refresh })
      localStorage.setItem(OFFLINE_ME_KEY, JSON.stringify({ me: resp.user, at: Date.now() }))
      qc.setQueryData(['me'], resp.user)
    },
    [qc],
  )

  const logout = useCallback(() => {
    void api.post('auth/logout', { refresh: getTokens()?.refresh }).catch(() => undefined)
    setTokens(null)
    localStorage.removeItem(OFFLINE_ME_KEY)
    qc.clear()
    window.location.assign('/login')
  }, [qc])

  const value = useMemo<AuthCtx>(
    () => ({
      me: hasTokens ? (meQuery.data ?? null) : null,
      loading: hasTokens && meQuery.isLoading,
      login,
      logout,
    }),
    [hasTokens, meQuery.data, meQuery.isLoading, login, logout],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}

/** Home route for a role. */
export function homeFor(role: Role): string {
  switch (role) {
    case 'worker':
    case 'guest':
      return '/m'
    case 'instructor':
      return '/instructor'
    case 'sport_admin':
      return '/sports'
    case 'hr':
      return '/staff'
    default:
      return '/dashboard'
  }
}
