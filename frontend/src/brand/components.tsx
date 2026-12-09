// Base UI components built on brand tokens. Feature code should reuse these.
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
}

export function Button({ variant = 'primary', size = 'md', loading, className = '', children, disabled, ...rest }: BtnProps) {
  const cls = ['btn', variant !== 'primary' && `btn-${variant}`, size !== 'md' && `btn-${size}`, className].filter(Boolean).join(' ')
  return (
    <button className={cls} disabled={disabled || loading} {...rest}>
      {loading && <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />}
      {children}
    </button>
  )
}

export function Card({ title, children, onClick, className = '', actions }: { title?: ReactNode; children?: ReactNode; onClick?: () => void; className?: string; actions?: ReactNode }) {
  return (
    <div className={`card ${onClick ? 'card-link' : ''} ${className}`} onClick={onClick} role={onClick ? 'button' : undefined}>
      {(title || actions) && (
        <div className="row" style={{ marginBottom: 8 }}>
          {title && <div className="caps grow">{title}</div>}
          {actions}
        </div>
      )}
      {children}
    </div>
  )
}

export function Badge({ tone, children }: { tone?: 'norm' | 'alarm' | 'yellow' | 'orange'; children: ReactNode }) {
  return <span className={`badge ${tone ? `badge-${tone}` : ''}`}>{children}</span>
}

export function Spinner() {
  return <div className="spinner" role="status" aria-label="loading" />
}

export function Loading() {
  return (
    <div className="row" style={{ padding: 24, justifyContent: 'center' }}>
      <Spinner />
    </div>
  )
}

/** Shows an API error; rule violations are shown as "H2: text". */
export function ErrorBox({ error }: { error: unknown }) {
  const { t } = useTranslation()
  if (!error) return null
  const text = error instanceof ApiError ? error.display : error instanceof Error ? error.message : t('common:error')
  return <div className="alert alert-alarm">{text}</div>
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        {title && <h2>{title}</h2>}
        {children}
        {footer && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  )
}

export function PageHeader({ title, actions, subtitle }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="row wrap" style={{ marginBottom: 16 }}>
      <div className="grow">
        <h1 style={{ marginBottom: 4 }}>{title}</h1>
        {subtitle && <div className="muted">{subtitle}</div>}
      </div>
      {actions}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="muted" style={{ padding: 24, textAlign: 'center' }}>{children}</div>
}
