// Brand tokens from the official «Альянс Алтын» design system (colors_and_type.css, Гайдлайн §01).
// Never invent new colors: base palette + the design system's derived state/surface tints only.
export const colors = {
  yellow: '#FCB018', // primary
  orange: '#FF760D', // accent only
  white: '#FFFFFF',
  black: '#000000',
  darkGray: '#333333',
  gray: '#646464',
  lightGray: '#A7A7A7',
  norm: '#00948D', // «Норма» - allowed / success
  alarm: '#E22D00', // «Авария» - error / forbidden
  // Derived tokens from the design system (states and surfaces).
  yellowHover: '#F0990F',
  yellowPress: '#F08811',
  yellowSoft: '#FFECC5',
  orangeHover: '#EE5306',
  inverted: '#262626', // dark buttons
  invertedHover: '#010101',
  controls: '#222222', // active tab / dark controls
  gray100: '#F4F4F4', // page surface
  gray200: '#EAEAEA', // default border
  gray300: '#D9D9D9',
  gray400: '#B2B2B2',
  disabled: '#D3D3D3',
  // Bed legend (SPEC 7, Q49).
  bedFree: '#E6E6E6',
  surface: '#F4F4F4',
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
  // Large numbers (KPI, counters) use Lato per the design system.
  number: "'Lato', 'Onest', sans-serif",
  light: 300,
  regular: 400,
  medium: 500,
} as const

// Design system radii: controls 12, buttons 16 (12 small), cards 24, panels 20.
export const radius = { xs: '4px', sm: '8px', md: '12px', button: '16px', lg: '20px', card: '24px', pill: '999px' } as const

export const space = { xs: '4px', sm: '8px', md: '16px', lg: '24px', xl: '32px', xxl: '40px' } as const

// Worker screens: font >= 18px, buttons >= 56px (SPEC 9, Q13). Design system control height is 52px.
export const worker = { fontSize: '18px', buttonHeight: '56px' } as const
export const controlHeight = '52px'

/** Writes tokens to CSS custom properties so CSS files use var(--c-yellow) etc. */
export function applyTokensToCss(root: HTMLElement = document.documentElement) {
  const set = (k: string, v: string) => root.style.setProperty(k, v)
  set('--c-yellow', colors.yellow)
  set('--c-yellow-hover', colors.yellowHover)
  set('--c-yellow-press', colors.yellowPress)
  set('--c-yellow-soft', colors.yellowSoft)
  set('--c-orange', colors.orange)
  set('--c-orange-hover', colors.orangeHover)
  set('--c-white', colors.white)
  set('--c-black', colors.black)
  set('--c-dark', colors.darkGray)
  set('--c-gray', colors.gray)
  set('--c-light', colors.lightGray)
  set('--c-norm', colors.norm)
  set('--c-alarm', colors.alarm)
  set('--c-inverted', colors.inverted)
  set('--c-inverted-hover', colors.invertedHover)
  set('--c-controls', colors.controls)
  set('--c-gray-100', colors.gray100)
  set('--c-gray-200', colors.gray200)
  set('--c-gray-300', colors.gray300)
  set('--c-gray-400', colors.gray400)
  set('--c-disabled', colors.disabled)
  set('--c-bed-free', colors.bedFree)
  set('--c-surface', colors.surface)
  set('--font', font.family)
  set('--font-number', font.number)
  set('--r-xs', radius.xs)
  set('--r-sm', radius.sm)
  set('--r-md', radius.md)
  set('--r-btn', radius.button)
  set('--r-lg', radius.lg)
  set('--r-card', radius.card)
  set('--r-pill', radius.pill)
  set('--h-control', controlHeight)
}
