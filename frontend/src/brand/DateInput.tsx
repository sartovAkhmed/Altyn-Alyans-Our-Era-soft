// Brand date field: shows «10 дек. 2026» in the interface language and opens a month calendar (Monday first).
// Same API as <input type="date">: value "YYYY-MM-DD" or "", onChange(e.target.value), min, max.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { FloatingPanel, useFloating } from './Floating'

const pad = (n: number) => String(n).padStart(2, '0')
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export function fromISO(s: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), 28))

/** 6 weeks starting on the Monday on or before the 1st of the month. */
export function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = addDays(first, -((first.getDay() + 6) % 7))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

type Props = {
  value?: string | null
  onChange?: (e: { target: { value: string } }) => void
  min?: string
  max?: string
  required?: boolean
  disabled?: boolean
  className?: string
  style?: CSSProperties
  placeholder?: string
  'aria-label'?: string
}

export function DateInput({ value, onChange, min, max, required, disabled, className = '', style, placeholder, ...aria }: Props) {
  const { t, i18n } = useTranslation('common')
  const lang = i18n.language
  const sel = fromISO(value)
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => sel ?? new Date())
  const [focus, setFocus] = useState(() => sel ?? new Date())
  const btn = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const pos = useFloating(open, close, btn, panel, 380)

  const fmt = useMemo(() => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }), [lang])
  const monthFmt = useMemo(() => new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }), [lang])
  const weekdays = useMemo(() => {
    const f = new Intl.DateTimeFormat(lang, { weekday: 'short' })
    return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 1 + i)))
  }, [lang])
  const today = toISO(new Date())
  const blocked = (iso: string) => (!!min && iso < min) || (!!max && iso > max)

  const openCal = () => {
    if (disabled) return
    const start = sel ?? (min && today < min ? fromISO(min)! : new Date())
    setMonth(start)
    setFocus(start)
    setOpen(true)
  }
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('.cal-day.focus')?.focus()
  }, [open, focus, pos])

  const pick = (d: Date) => {
    const iso = toISO(d)
    if (blocked(iso)) return
    setOpen(false)
    btn.current?.focus()
    if (iso !== value) onChange?.({ target: { value: iso } })
  }
  const move = (d: Date) => {
    setFocus(d)
    if (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()) setMonth(d)
  }
  const onKey = (e: KeyboardEvent) => {
    const k = e.key
    if (k === 'ArrowLeft') move(addDays(focus, -1))
    else if (k === 'ArrowRight') move(addDays(focus, 1))
    else if (k === 'ArrowUp') move(addDays(focus, -7))
    else if (k === 'ArrowDown') move(addDays(focus, 7))
    else if (k === 'PageUp') move(addMonths(focus, -1))
    else if (k === 'PageDown') move(addMonths(focus, 1))
    else if (k === 'Enter' || k === ' ') pick(focus)
    else if (k === 'Escape') {
      setOpen(false)
      btn.current?.focus()
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  const title = monthFmt.format(month)
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`input date-in ${sel ? '' : 'is-empty'} ${className}`}
        style={style}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openCal())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            openCal()
          }
        }}
        {...aria}
      >
        <span className="date-in-value">{sel ? fmt.format(sel) : (placeholder ?? t('pickDate'))}</span>
        <svg className="date-in-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
      </button>
      {required && <input className="sel-hidden" tabIndex={-1} aria-hidden required value={value ?? ''} onChange={() => {}} />}
      {open && (
        <FloatingPanel pos={pos} panelRef={panel} className="cal" role="dialog" aria-label={aria['aria-label'] ?? t('pickDate')} onKeyDown={onKey}>
          <div className="cal-head">
            <button type="button" className="cal-nav" onClick={() => setMonth(addMonths(month, -1))} aria-label={t('prevMonth')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M15 6l-6 6 6 6" /></svg>
            </button>
            <span className="cal-title">{title.charAt(0).toUpperCase() + title.slice(1)}</span>
            <button type="button" className="cal-nav" onClick={() => setMonth(addMonths(month, 1))} aria-label={t('nextMonth')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
            </button>
          </div>
          <div className="cal-grid" role="grid">
            {weekdays.map((w, i) => <span key={i} className={`cal-wd ${i > 4 ? 'we' : ''}`}>{w}</span>)}
            {monthGrid(month).map((d) => {
              const iso = toISO(d)
              const out = d.getMonth() !== month.getMonth()
              const off = blocked(iso)
              return (
                <button
                  key={iso}
                  type="button"
                  tabIndex={iso === toISO(focus) ? 0 : -1}
                  className={`cal-day ${out ? 'out' : ''} ${iso === today ? 'today' : ''} ${iso === value ? 'sel' : ''} ${iso === toISO(focus) ? 'focus' : ''}`}
                  disabled={off}
                  aria-pressed={iso === value}
                  onClick={() => pick(d)}
                >
                  {d.getDate()}
                </button>
              )
            })}
          </div>
          <div className="cal-foot">
            <button type="button" className="cal-link" disabled={blocked(today)} onClick={() => pick(new Date())}>{t('today')}</button>
            {!required && value && (
              <button type="button" className="cal-link muted" onClick={() => { setOpen(false); onChange?.({ target: { value: '' } }) }}>{t('clearDate')}</button>
            )}
          </div>
        </FloatingPanel>
      )}
    </>
  )
}
