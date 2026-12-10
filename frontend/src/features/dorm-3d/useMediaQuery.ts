import { useSyncExternalStore } from 'react'

/** True while the CSS media query matches (e.g. narrow screens get a sticky bottom bar instead of a side panel). */
export function useMediaQuery(query: string): boolean {
  const has = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  return useSyncExternalStore(
    (on) => {
      if (!has) return () => {}
      const m = window.matchMedia(query)
      m.addEventListener('change', on)
      return () => m.removeEventListener('change', on)
    },
    () => has && window.matchMedia(query).matches,
    () => false,
  )
}

/** Same breakpoint as the picker's one-column layout in dorm3d.css. */
export const NARROW = '(max-width: 1000px)'
