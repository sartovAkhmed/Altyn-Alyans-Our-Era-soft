// Brand tokens from the Altyn Alyans brandbook. Never invent new colors: use only these.
export const colors = {
  yellow: '#FCB018', // primary
  orange: '#FF760D', // accent
  white: '#FFFFFF',
  black: '#000000',
  darkGray: '#333333',
  gray: '#646464',
  lightGray: '#A7A7A7',
  norm: '#00948D', // "Норма" - success / allowed
  alarm: '#E22D00', // "Авария" - error / forbidden
  // Neutral surfaces derived for the bed legend (SPEC 7, Q49).
  bedFree: '#E6E6E6',
  surface: '#F5F5F5',
} as const

export const bedColors = {
  free: { fill: colors.bedFree, stroke: colors.lightGray },
  occupied: { fill: colors.darkGray, stroke: colors.darkGray },
  partnerAway: { fill: colors.yellow, stroke: colors.yellow },
  guest: { fill: colors.white, stroke: colors.orange },
  selected: { fill: colors.orange, stroke: colors.orange },
  repair: { fill: colors.alarm, stroke: colors.alarm },
} as const

export const font = {
  family: "'Onest', system-ui, -apple-system, 'Segoe UI', sans-serif",
  // Brandbook hierarchy: Light for big headings, Regular for text, Medium for caps captions.
  light: 300,
  regular: 400,
  medium: 500,
} as const

export const radius = { sm: '6px', md: '10px', lg: '16px', pill: '999px' } as const

export const space = { xs: '4px', sm: '8px', md: '16px', lg: '24px', xl: '32px' } as const

// Worker screens: font >= 18px, buttons >= 56px (SPEC 9, Q13).
export const worker = { fontSize: '18px', buttonHeight: '56px' } as const

/** Writes tokens to CSS custom properties so CSS files use var(--c-yellow) etc. */
export function applyTokensToCss(root: HTMLElement = document.documentElement) {
  const set = (k: string, v: string) => root.style.setProperty(k, v)
  set('--c-yellow', colors.yellow)
  set('--c-orange', colors.orange)
  set('--c-white', colors.white)
  set('--c-black', colors.black)
  set('--c-dark', colors.darkGray)
  set('--c-gray', colors.gray)
  set('--c-light', colors.lightGray)
  set('--c-norm', colors.norm)
  set('--c-alarm', colors.alarm)
  set('--c-bed-free', colors.bedFree)
  set('--c-surface', colors.surface)
  set('--font', font.family)
  set('--r-sm', radius.sm)
  set('--r-md', radius.md)
  set('--r-lg', radius.lg)
  set('--r-pill', radius.pill)
}
