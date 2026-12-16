// The only place that talks HTTP. Components use TanStack Query hooks built on `api`.
import i18n from '@/i18n'

const TOKEN_KEY = 'vakhta.tokens'

export type Tokens = { access: string; refresh: string }

export function getTokens(): Tokens | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
    return raw ? (JSON.parse(raw) as Tokens) : null
  } catch {
    return null
  }
}

export function setTokens(tokens: Tokens | null) {
  if (tokens) localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens))
  else localStorage.removeItem(TOKEN_KEY)
}

/** Error returned by the API. Rule violations carry `ruleCode` (H1..H8, SP1..SP18, A1..A9). */
export class ApiError extends Error {
  status: number
  ruleCode?: string
  code?: string
  params?: Record<string, unknown>
  data: unknown
  constructor(status: number, data: unknown) {
    const d = (data ?? {}) as Record<string, unknown>
    super(typeof d.detail === 'string' ? d.detail : `HTTP ${status}`)
    this.status = status
    this.data = data
    this.ruleCode = typeof d.rule_code === 'string' ? d.rule_code : undefined
    this.code = typeof d.code === 'string' ? d.code : undefined
    this.params = (d.params as Record<string, unknown>) ?? undefined
  }
  /** "H2: text" for display */
  get display(): string {
    return this.ruleCode ? `${this.ruleCode}: ${this.message}` : this.message
  }
}

const BASE = '/api/v1/'

let refreshing: Promise<boolean> | null = null

async function refreshAccess(): Promise<boolean> {
  const tokens = getTokens()
  if (!tokens?.refresh) return false
  refreshing ??= (async () => {
    try {
      const r = await fetch(`${BASE}auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: tokens.refresh }),
      })
      if (!r.ok) return false
      const data = await r.json()
      setTokens({ access: data.access, refresh: data.refresh ?? tokens.refresh })
      return true
    } catch {
      return false
    } finally {
      setTimeout(() => (refreshing = null), 0)
    }
  })()
  return refreshing
}

type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>

function buildUrl(path: string, query?: Query) {
  const url = new URL(BASE + path.replace(/^\//, ''), window.location.origin)
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue
      if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, String(x)))
      else url.searchParams.set(k, String(v))
    }
  }
  return url.pathname + url.search
}

export type RequestOptions = { query?: Query; body?: unknown; headers?: Record<string, string>; raw?: boolean; signal?: AbortSignal }

async function request<T>(method: string, path: string, opts: RequestOptions = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = { 'Accept-Language': i18n.language || 'ru', ...(opts.headers ?? {}) }
  const tokens = getTokens()
  if (tokens?.access) headers.Authorization = `Bearer ${tokens.access}`
  let body: BodyInit | undefined
  if (opts.body instanceof FormData) body = opts.body
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  const res = await fetch(buildUrl(path, opts.query), { method, headers, body, signal: opts.signal })
  if (res.status === 401 && retry && tokens?.refresh && (await refreshAccess())) {
    return request<T>(method, path, opts, false)
  }
  if (opts.raw) {
    if (!res.ok) throw new ApiError(res.status, await safeJson(res))
    return res as unknown as T
  }
  const data = await safeJson(res)
  if (!res.ok) throw new ApiError(res.status, data)
  return data as T
}

async function safeJson(res: Response) {
  if (res.status === 204) return null
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { detail: text.slice(0, 300) }
  }
}

export const api = {
  get: <T>(path: string, query?: Query, opts?: RequestOptions) => request<T>('GET', path, { ...opts, query }),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PATCH', path, { ...opts, body }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, { ...opts, body }),
  delete: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('DELETE', path, { ...opts, body }),
  /** Download a file response (exports). */
  download: async (path: string, body: unknown, fallbackName: string) => {
    const res = await request<Response>('POST', path, { body, raw: true })
    const blob = await res.blob()
    const cd = res.headers.get('Content-Disposition') ?? ''
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)
    const name = m ? decodeURIComponent(m[1]) : fallbackName
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    URL.revokeObjectURL(a.href)
  },
}
