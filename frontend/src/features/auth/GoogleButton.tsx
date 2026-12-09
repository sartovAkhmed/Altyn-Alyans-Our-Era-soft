import { useEffect, useRef } from 'react'

type GoogleId = {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

const SRC = 'https://accounts.google.com/gsi/client'

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts) return resolve()
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`)
    if (!s) {
      s = document.createElement('script')
      s.src = SRC
      s.async = true
      document.head.appendChild(s)
    }
    s.addEventListener('load', () => resolve())
    s.addEventListener('error', () => reject(new Error('gsi')))
  })
}

/** Google Identity Services button; calls onCredential with the ID token. */
export function GoogleButton({ clientId, onCredential, onFail }: { clientId: string; onCredential: (c: string) => void; onFail?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const cb = useRef(onCredential)
  cb.current = onCredential
  useEffect(() => {
    let cancelled = false
    loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.google) return
        window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => cb.current(r.credential) })
        window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 320, text: 'signin_with' })
      })
      .catch(() => onFail?.())
    return () => {
      cancelled = true
    }
  }, [clientId, onFail])
  return <div ref={ref} />
}
