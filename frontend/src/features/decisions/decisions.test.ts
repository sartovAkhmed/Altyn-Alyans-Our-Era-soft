import type { PendingDecision } from '@/features/housing-shared'
import { casesInOtherCamps, groupByKind } from './index'

const d = (id: number, kind: string) => ({ id, kind }) as PendingDecision

test('groups pending decisions by kind, most urgent first', () => {
  const g = groupByKind([d(1, 'newcomer'), d(2, 'no_bed'), d(3, 'newcomer'), d(4, 'custom')])
  expect(g.map(([k, items]) => [k, items.map((i) => i.id)])).toEqual([
    ['no_bed', [2]],
    ['newcomer', [1, 3]],
    ['custom', [4]],
  ])
})

test('counts open cases in the other camps, busiest first', () => {
  const c = (id: number, camp_id: number | null) => ({ id, camp_id }) as PendingDecision
  expect(casesInOtherCamps([c(1, 1), c(2, 2), c(3, 2), c(4, 3), c(5, null)], 1)).toEqual([
    { camp: 2, n: 2 },
    { camp: 3, n: 1 },
  ])
  expect(casesInOtherCamps([c(1, 1)], 1)).toEqual([])
})
