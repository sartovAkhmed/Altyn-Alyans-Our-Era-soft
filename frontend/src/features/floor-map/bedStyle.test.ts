import { bedColors, colors } from '@/brand/tokens'
import type { MapBed } from '@/features/housing-shared'
import { bedVisual, LEGEND } from './bedStyle'
import { checkHintText } from './FloorPlan'

const bed = (state: MapBed['state'], status?: 'proposed' | 'confirmed'): Pick<MapBed, 'state' | 'stay'> => ({
  state,
  stay: status
    ? { id: 1, status, date_from: '2026-12-10', date_to: '2026-12-24', person: {} as MapBed['partners'][number] }
    : null,
})

describe('bedVisual — legend colors (SPEC 7, Q49)', () => {
  it('maps every bed state to its brand color', () => {
    expect(bedVisual(bed('free'))).toMatchObject({ fill: bedColors.free.fill, stroke: bedColors.free.stroke })
    expect(bedVisual(bed('occupied', 'confirmed'))).toMatchObject({ fill: colors.darkGray, dashed: false })
    expect(bedVisual(bed('partner_away')).fill).toBe(colors.primary)
    expect(bedVisual(bed('guest', 'confirmed'))).toMatchObject({ fill: colors.white, stroke: colors.accent })
    expect(bedVisual(bed('repair'))).toMatchObject({ fill: colors.alarm, crossed: true })
  })

  it('selected bed is accent', () => {
    expect(bedVisual(bed('free'), { selected: true })).toMatchObject({ fill: colors.accent, legendKey: 'selected' })
  })

  it('proposed stays are dashed with a contrasting outline', () => {
    const v = bedVisual(bed('occupied', 'proposed'))
    expect(v.dashed).toBe(true)
    expect(v.stroke).not.toBe(v.fill)
  })

  it('candidate mode: allowed beds get a green ring, others are dimmed', () => {
    expect(bedVisual(bed('free'), { candidateMode: true, candidate: { ok: true, score: 40 } })).toMatchObject({ ring: colors.norm, opacity: 1 })
    expect(bedVisual(bed('free'), { candidateMode: true, candidate: { ok: false, score: null } }).opacity).toBeLessThan(1)
    expect(bedVisual(bed('free'), { candidateMode: true }).opacity).toBeLessThan(1)
  })

  it('drag hints: green when allowed, red when forbidden', () => {
    expect(bedVisual(bed('free'), { dragHint: 'ok' }).ring).toBe(colors.norm)
    expect(bedVisual(bed('free'), { dragHint: 'bad', filteredOut: true })).toMatchObject({ ring: colors.alarm, opacity: 1 })
  })

  it('filtered-out beds are dimmed', () => {
    expect(bedVisual(bed('occupied'), { filteredOut: true }).opacity).toBeLessThan(1)
  })

  it('legend has all SPEC entries', () => {
    expect(LEGEND.map((l) => l.key)).toEqual(['free', 'occupied', 'partner_away', 'guest', 'selected', 'repair'])
  })
})

test('checkHintText shows the first hard violation as "H2: text"', () => {
  expect(
    checkHintText({ ok: false, violations: [{ rule_code: 'H2', text: 'в комнате ночная смена' }], warnings: [], score: null }),
  ).toBe('H2: в комнате ночная смена')
  expect(checkHintText({ ok: true, violations: [], warnings: [{ rule_code: 'S3', text: 'одноместная', points: -50 }], score: 10 })).toBe(
    'S3: одноместная',
  )
})
