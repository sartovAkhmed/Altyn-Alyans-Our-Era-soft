// Brand select: same API as <select> (value, onChange(e.target.value), <option> children) with our own list,
// so every filter and form looks the same in every browser.
import { Children, Fragment, isValidElement, useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactElement, type ReactNode } from 'react'
import { FloatingPanel, useFloating } from './Floating'

type Opt = { value: string; label: ReactNode; text: string; disabled: boolean }
type OptionProps = { value?: string | number; children?: ReactNode; disabled?: boolean }

function textOf(n: ReactNode): string {
  if (n == null || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(textOf).join('')
  if (isValidElement(n)) return textOf((n.props as { children?: ReactNode }).children)
  return ''
}

function collect(children: ReactNode, out: Opt[] = []): Opt[] {
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return
    const el = c as ReactElement<OptionProps & { children?: ReactNode }>
    if (el.type === 'option') {
      const text = textOf(el.props.children)
      out.push({ value: String(el.props.value ?? text), label: el.props.children ?? ' ', text, disabled: !!el.props.disabled })
    } else if (el.type === Fragment || el.type === 'optgroup') collect(el.props.children, out)
  })
  return out
}

export type SelectProps = {
  value?: string | number | null
  onChange?: (e: { target: { value: string } }) => void
  children?: ReactNode
  className?: string
  style?: CSSProperties
  disabled?: boolean
  required?: boolean
  id?: string
  name?: string
  title?: string
  'aria-label'?: string
  /** "address": large light text without a box (page title made of selects). */
  variant?: 'field' | 'address'
}

export function Select({ value, onChange, children, className = '', style, disabled, required, variant = 'field', ...aria }: SelectProps) {
  const options = collect(children)
  const current = String(value ?? '')
  const selIndex = options.findIndex((o) => o.value === current)
  const shown = options[selIndex >= 0 ? selIndex : 0]
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()
  const close = useCallback(() => setOpen(false), [])
  const pos = useFloating(open, close, btn, list)

  useEffect(() => {
    if (!open) return
    list.current?.focus()
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, pos])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const pick = (o: Opt | undefined) => {
    if (!o || o.disabled) return
    setOpen(false)
    btn.current?.focus()
    if (o.value !== current) onChange?.({ target: { value: o.value } })
  }
  const openList = () => {
    if (disabled) return
    setActive(Math.max(0, selIndex))
    setOpen(true)
  }
  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i].disabled) return i
    return from
  }
  const onListKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setActive((a) => step(a, 1))
    else if (e.key === 'ArrowUp') setActive((a) => step(a, -1))
    else if (e.key === 'Home') setActive(step(-1, 1))
    else if (e.key === 'End') setActive(step(options.length, -1))
    else if (e.key === 'Enter' || e.key === ' ') pick(options[active])
    else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false)
      btn.current?.focus()
      if (e.key === 'Tab') return
    } else if (e.key.length === 1) {
      const k = e.key.toLowerCase()
      const i = options.findIndex((o, j) => j > active && o.text.toLowerCase().startsWith(k))
      const j = i >= 0 ? i : options.findIndex((o) => o.text.toLowerCase().startsWith(k))
      if (j >= 0) setActive(j)
      return
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`${variant === 'address' ? 'addr-select' : 'select'} sel ${className}`}
        style={style}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
            e.preventDefault()
            openList()
          }
        }}
        {...aria}
      >
        <span className="sel-value">{shown?.label ?? ' '}</span>
      </button>
      {required && <input className="sel-hidden" tabIndex={-1} aria-hidden required value={current} onChange={() => {}} />}
      {open && (
        <FloatingPanel pos={pos} panelRef={list} className="sel-list" role="listbox" id={listId} tabIndex={-1} aria-label={aria['aria-label']} onKeyDown={onListKey}>
          {options.map((o, i) => (
            <div
              key={`${o.value}-${i}`}
              data-i={i}
              role="option"
              aria-selected={o.value === current}
              aria-disabled={o.disabled || undefined}
              className={`sel-opt ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
            >
              <span className="sel-opt-label">{o.label}</span>
              {o.value === current && (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5 9-10" /></svg>
              )}
            </div>
          ))}
        </FloatingPanel>
      )}
    </>
  )
}
