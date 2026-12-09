// Smoke test: the floor map renders rooms, beds, legend and the pending list from API data.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@/i18n'
import type { FloorMap, Person } from '@/features/housing-shared'
import FloorMapPage from './index'

const person = (id: number, name: string): Person => ({
  type: 'employee', id, tab_number: String(1000 + id), external_id: null, full_name: name, sex: 'M', department: 'ЗИФ',
  position: null, category: 'WORKER', shift: 'DAY', rotation_group: null, camp_id: 1, organization: null,
})

const map: FloorMap = {
  floor: { id: 11, number: 2, is_female: true, building: { id: 1, code: 'П3', camp_id: 1 } },
  date: '2026-12-12',
  rooms: [
    { id: 1, code: 'П3-201', capacity: 2, status: 'active', plan_x: null, plan_y: null, plan_side: null, shift: 'DAY', beds: [
      { id: 101, code: 'П3-201-1', number: 1, state: 'occupied', is_assigned: true, partners: [], next_stay: null,
        stay: { id: 5, status: 'proposed', date_from: '2026-12-01', date_to: '2026-12-24', person: person(1, 'Асанова Айгуль') } },
      { id: 102, code: 'П3-201-2', number: 2, state: 'free', is_assigned: false, partners: [], stay: null, next_stay: null },
    ] },
    { id: 2, code: 'П3-202', capacity: 1, status: 'repair', plan_x: null, plan_y: null, plan_side: null, shift: null, beds: [
      { id: 103, code: 'П3-202-1', number: 1, state: 'repair', is_assigned: false, partners: [], stay: null, next_stay: null },
    ] },
  ],
}

const decision = { id: 7, kind: 'no_bed', person: person(9, 'Новикова Мария'), camp_id: 1, date_from: '2026-12-14', date_to: '2026-12-28',
  rule_code: 'H4', reason: { code: 'x', text: 'Нет свободных женских коек' }, created_at: '2026-12-09T00:00:00Z', import_batch: null }

const get = vi.fn(async (path: string): Promise<unknown> => {
  if (path === 'camps') return [{ id: 1, name: 'Пионерский', code: 'P' }]
  if (path === 'buildings') return [{ id: 1, camp: 1, code: 'П3' }]
  if (path === 'floors') return [{ id: 11, building: 1, number: 2, is_female: true }]
  if (path === 'floors/11/map') return map
  if (path === 'pending-decisions') return [decision]
  if (path === 'candidates') return [{ bed_id: 102, bed_code: 'П3-201-2', ok: true, score: 55, violations: [], warnings: [] }]
  return []
})
const post = vi.fn(async (): Promise<unknown> => ({ ok: true, violations: [], warnings: [], score: 55 }))

vi.mock('@/api/client', async (orig) => ({ ...(await orig<typeof import('@/api/client')>()), api: { get: (p: string) => get(p), post: () => post() } }))
vi.mock('@/app/auth', () => ({ useAuth: () => ({ me: { camp: 1, role: 'commandant' }, loading: false }) }))

test('floor map renders the corridor plan, pending list and candidate highlight', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/floor-map?camp=1&building=1&floor=11&date=2026-12-12']}>
        <FloorMapPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  expect(await screen.findByText('П3-201')).toBeInTheDocument()
  expect(screen.getByText('П3-202')).toBeInTheDocument()
  expect(screen.getAllByText(/Женский этаж/).length).toBeGreaterThan(0)
  const occupied = document.querySelector('[data-bed-id="101"]') as HTMLElement
  expect(occupied.style.borderStyle).toBe('dashed')
  expect(document.querySelector('[data-bed-id="103"] svg')).not.toBeNull()

  // Pick a person from "Требует решения" → allowed bed gets the score badge.
  fireEvent.click(await screen.findByText('Новикова Мария'))
  await waitFor(() => expect(screen.getByText('55')).toBeInTheDocument())

  // Click the allowed bed → confirmation modal with the rule check.
  fireEvent.click(document.querySelector('[data-bed-id="102"]')!)
  expect(await screen.findByText('Назначить на койку П3-201-2')).toBeInTheDocument()
  expect(await screen.findByText('Все жёсткие правила соблюдены')).toBeInTheDocument()
})
