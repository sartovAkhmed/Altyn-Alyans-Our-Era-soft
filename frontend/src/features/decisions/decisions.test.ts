import type { PendingDecision } from '@/features/housing-shared'
import { groupByKind } from './index'

const d = (id: number, kind: string) => ({ id, kind }) as PendingDecision

test('groups pending decisions by kind, most urgent first', () => {
  const g = groupByKind([d(1, 'newcomer'), d(2, 'no_bed'), d(3, 'newcomer'), d(4, 'custom')])
  expect(g.map(([k, items]) => [k, items.map((i) => i.id)])).toEqual([
    ['no_bed', [2]],
    ['newcomer', [1, 3]],
    ['custom', [4]],
  ])
})
