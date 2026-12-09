// Pure mapping: bed state + UI context → colors (legend SPEC 7, Q49). Colors only from brand tokens.
import { bedColors, colors } from '@/brand/tokens'
import type { BedState, MapBed } from '@/features/housing-shared'

export type DragHint = 'checking' | 'ok' | 'bad'

export type BedContext = {
  selected?: boolean
  /** A person is selected and candidates are loaded. */
  candidateMode?: boolean
  /** Candidate entry for this bed (undefined = not offered). */
  candidate?: { ok: boolean; score: number | null }
  dragHint?: DragHint
  /** Filtered out by shift/sex/department/search. */
  filteredOut?: boolean
  /** Matches the search / the person from the URL. */
  highlighted?: boolean
}

export type BedVisual = {
  fill: string
  stroke: string
  text: string
  dashed: boolean
  crossed: boolean
  opacity: number
  ring: string | null
  legendKey: BedState | 'selected'
}

const stateKey = { free: 'free', occupied: 'occupied', partner_away: 'partnerAway', guest: 'guest', repair: 'repair' } as const

export function baseColors(state: BedState) {
  return bedColors[stateKey[state] ?? 'free']
}

export function bedVisual(bed: Pick<MapBed, 'state' | 'stay'>, ctx: BedContext = {}): BedVisual {
  const base = baseColors(bed.state)
  const v: BedVisual = {
    fill: base.fill,
    stroke: base.stroke,
    text: bed.state === 'occupied' || bed.state === 'repair' ? colors.white : colors.darkGray,
    dashed: bed.stay?.status === 'proposed',
    crossed: bed.state === 'repair',
    opacity: 1,
    ring: null,
    legendKey: bed.state,
  }
  // Proposed stays: dashed outline that contrasts with the fill.
  if (v.dashed) v.stroke = bed.state === 'occupied' ? colors.lightGray : bed.state === 'guest' ? colors.orange : colors.darkGray
  if (ctx.selected) {
    v.fill = bedColors.selected.fill
    v.stroke = bedColors.selected.stroke
    v.text = colors.white
    v.legendKey = 'selected'
  }
  if (ctx.candidateMode) {
    if (ctx.candidate?.ok) v.ring = colors.norm
    else if (!ctx.selected) v.opacity = 0.25
  }
  if (ctx.filteredOut && !ctx.selected) v.opacity = Math.min(v.opacity, 0.25)
  if (ctx.highlighted) {
    v.ring = colors.orange
    v.opacity = 1
  }
  if (ctx.dragHint === 'ok') v.ring = colors.norm
  if (ctx.dragHint === 'bad') v.ring = colors.alarm
  if (ctx.dragHint === 'checking') v.ring = colors.lightGray
  if (ctx.dragHint) v.opacity = 1
  return v
}

/** Legend entries in SPEC order. */
export const LEGEND: { key: BedState | 'selected'; fill: string; stroke: string; crossed?: boolean }[] = [
  { key: 'free', ...bedColors.free },
  { key: 'occupied', ...bedColors.occupied },
  { key: 'partner_away', ...bedColors.partnerAway },
  { key: 'guest', ...bedColors.guest },
  { key: 'selected', ...bedColors.selected },
  { key: 'repair', ...bedColors.repair, crossed: true },
]
