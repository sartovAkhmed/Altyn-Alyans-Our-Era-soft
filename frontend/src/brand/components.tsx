// Base UI components built on brand tokens. Feature code should reuse these.
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { colors } from './tokens'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>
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
        <div className="row card-head">
          {title && <div className="caps grow">{title}</div>}
          {actions}
        </div>
      )}
      {children}
    </div>
  )
}

export function Badge({ tone, children }: { tone?: 'norm' | 'alarm' | 'primary' | 'accent'; children: ReactNode }) {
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

/**
 * Forms and confirmations open in a sheet: a panel sliding in from the right on desktop
 * and from the bottom on phones. The page stays visible behind it; actions are pinned at the bottom.
 */
export function Modal({ open, onClose, title, children, footer, wide, full }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean; /** Almost the whole screen: maps, pickers. */ full?: boolean }) {
  const { t } = useTranslation()
  const panel = useRef<HTMLDivElement>(null)
  // Callers pass a new onClose on every render; keep it in a ref so typing in a field
  // does not re-run the effect below, which would pull focus back to the panel.
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', h)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const prevFocus = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => {
      window.removeEventListener('keydown', h)
      document.body.style.overflow = prevOverflow
      prevFocus?.focus?.()
    }
  }, [open])
  if (!open) return null
  return (
    <div className="sheet-backdrop" onMouseDown={onClose}>
      <div ref={panel} tabIndex={-1} className={`sheet ${wide ? 'wide' : ''} ${full ? 'full' : ''}`} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="sheet-grab" aria-hidden />
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={t('common:close')}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  )
}

/** Same component under the name the design uses. */
export const Sheet = Modal

/** On/off switch for settings. `label` sits to the right; without it pass `aria-label`. */
export function Toggle({ checked, onChange, label, disabled, 'aria-label': ariaLabel }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; 'aria-label'?: string }) {
  return (
    <label className={`toggle ${disabled ? 'is-disabled' : ''}`}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} aria-label={ariaLabel} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden><span className="toggle-knob" /></span>
      {label != null && <span className="toggle-label">{label}</span>}
    </label>
  )
}

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      {/* The caption activates its own control: opens a list or calendar, or focuses a text field. */}
      <label
        onClick={(e) => {
          const box = e.currentTarget.parentElement
          const ctl = box?.querySelector<HTMLElement>(':scope > .sel, :scope > .date-in, :scope > input, :scope > textarea')
          if (!ctl) return
          if (ctl.matches('.sel, .date-in')) ctl.click()
          else ctl.focus()
        }}
      >
        {label}
      </label>
      {children}
    </div>
  )
}

export function PageHeader({ title, actions, subtitle }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div className="grow">
        <h1>{title}</h1>
        {subtitle && <p className="page-sub">{subtitle}</p>}
      </div>
      {actions}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <span className="cross" aria-hidden />
      <div>{children}</div>
    </div>
  )
}

type LogoVariant = 'onDark' | 'onLight' | 'onPrimary' | 'gradient'

/** Product mark: a roof over a bunk bed in a rounded square (gradient primary → accent, or plain). */
export function LogoMark({ size = 36, mono }: { size?: number; mono?: string }) {
  const id = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden focusable="false" style={{ display: 'block', flex: 'none' }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor={colors.primary} />
          <stop offset="1" stopColor={colors.accent} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={mono ?? `url(#${id})`} />
      <path d="M9 18.5 20 10l11 8.5" fill="none" stroke={colors.white} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 22.5h16M12 29h16M12 20.5v11M28 20.5v11" fill="none" stroke={colors.white} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}

/** Logo: mark + the product name «Вахта» (from i18n). onDark for dark backgrounds, onPrimary is monochrome, gradient is the mark only. */
export function Logo({ variant = 'onLight', height = 36, className }: { variant?: LogoVariant; height?: number; className?: string }) {
  const { t } = useTranslation('common')
  const text = variant === 'onLight' || variant === 'onPrimary' ? colors.black : colors.white
  // The gradient variant is the mark alone: worker headers put the product name next to it themselves.
  if (variant === 'gradient') return <span className={className} role="img" aria-label={t('appName')} style={{ display: 'inline-flex' }}><LogoMark size={height} /></span>
  return (
    <span className={className} role="img" aria-label={t('appName')} style={{ display: 'inline-flex', alignItems: 'center', gap: height * 0.3, height }}>
      <LogoMark size={height} mono={variant === 'onPrimary' ? colors.black : undefined} />
      <span aria-hidden style={{ color: text, fontFamily: 'var(--font)', fontWeight: 500, fontSize: height * 0.6, letterSpacing: '-0.02em', lineHeight: 1 }}>
        {t('appName')}
      </span>
    </span>
  )
}

/** KPI value in Lato (design system StatCard). */
export function StatValue({ value, unit, tone = 'default' }: { value: ReactNode; unit?: ReactNode; tone?: 'default' | 'accent' | 'norm' | 'alarm' }) {
  const color = tone === 'accent' ? 'var(--c-accent)' : tone === 'norm' ? 'var(--c-norm)' : tone === 'alarm' ? 'var(--c-alarm)' : 'var(--c-black)'
  return (
    <span className="num-lg" style={{ color, display: 'inline-flex', alignItems: 'baseline', gap: 4 }}>
      {value}
      {unit && <span style={{ fontFamily: 'var(--font)', fontSize: 18, fontWeight: 400, color: 'var(--c-gray)' }}>{unit}</span>}
    </span>
  )
}

export { Select } from './Select'
export { DateInput } from './DateInput'
export { FeedDay, groupByDay, useDayLabel } from './Feed'
