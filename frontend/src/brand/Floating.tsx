// Anchored popover used by Select and DateInput: rendered into <body> so sheets and scroll boxes never clip it.
import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/** In a filter bar the whole pill («Тип объекта  Все ▾») is the control: the list opens under it, not under the value. */
const frame = (el: HTMLElement | null) => (el?.closest<HTMLElement>('.toolbar .field, .page-head .field') ?? el)

type Pos = { top: number; left: number; minWidth: number; maxHeight: number; above: boolean }

export function useFloating(open: boolean, close: () => void, anchor: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>, height = 320) {
  const [pos, setPos] = useState<Pos | null>(null)
  const place = useCallback(() => {
    const el = frame(anchor.current)
    if (!el) return
    const r = el.getBoundingClientRect()
    const below = window.innerHeight - r.bottom - 12
    const above = below < Math.min(height, 220) && r.top > below
    const maxHeight = Math.max(160, Math.min(height, above ? r.top - 12 : below))
    const left = Math.min(r.left, window.innerWidth - Math.max(r.width, 240) - 8)
    setPos({ top: above ? r.top - 6 : r.bottom + 6, left: Math.max(8, left), minWidth: r.width, maxHeight, above })
  }, [anchor, height])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (frame(anchor.current)?.contains(t) || panel.current?.contains(t)) return
      close()
    }
    const onScroll = (e: Event) => {
      if (panel.current?.contains(e.target as Node)) return
      place()
    }
    document.addEventListener('mousedown', onDown, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', place)
    }
  }, [open, close, place, anchor, panel])

  return pos
}

export function FloatingPanel({ pos, panelRef, className, children, ...rest }: { pos: Pos | null; panelRef: RefObject<HTMLDivElement | null>; className: string; children: ReactNode } & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'style'>) {
  if (!pos) return null
  const style: CSSProperties = {
    position: 'fixed',
    left: pos.left,
    minWidth: pos.minWidth,
    maxHeight: pos.maxHeight,
    ...(pos.above ? { bottom: window.innerHeight - pos.top } : { top: pos.top }),
  }
  return createPortal(
    <div ref={panelRef} className={`floating ${className} ${pos.above ? 'above' : ''}`} style={style} {...rest}>
      {children}
    </div>,
    document.body,
  )
}
