// Brand confirm dialog instead of window.confirm: `await confirmDialog({...})` resolves true on «Delete»/«OK».
// One <ConfirmHost/> is mounted at the app root; the dialog sits above side sheets.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './components'

type Ask = { title: ReactNode; text?: ReactNode; ok?: string; danger?: boolean; resolve: (v: boolean) => void }
let current: Ask | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export function confirmDialog(o: Omit<Ask, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    current?.resolve(false)
    current = { ...o, resolve }
    emit()
  })
}

function close(v: boolean) {
  const c = current
  current = null
  emit()
  c?.resolve(v)
}

export function ConfirmHost() {
  const { t } = useTranslation()
  const ask = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => current)
  const okRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!ask) return
    const prev = document.activeElement as HTMLElement | null
    okRef.current?.focus()
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(false) } }
    window.addEventListener('keydown', h, true)
    return () => { window.removeEventListener('keydown', h, true); prev?.focus?.() }
  }, [ask])
  if (!ask) return null
  return (
    <div className="confirm-backdrop" onMouseDown={() => close(false)}>
      <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onMouseDown={(e) => e.stopPropagation()}>
        <span className={`confirm-icon ${ask.danger ? 'danger' : ''}`} aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {ask.danger ? <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /></> : <><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></>}
          </svg>
        </span>
        <h2 id="confirm-title">{ask.title}</h2>
        {ask.text && <p>{ask.text}</p>}
        <div className="confirm-actions">
          <Button variant="secondary" onClick={() => close(false)}>{t('common:cancel')}</Button>
          <Button ref={okRef} variant={ask.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{ask.ok ?? t('common:confirm')}</Button>
        </div>
      </div>
    </div>
  )
}
