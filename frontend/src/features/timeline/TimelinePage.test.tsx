import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@/i18n'
import CommandPalette from '@/features/search'
import TimelinePage from './index'

const beds = Array.from({ length: 600 }, (_, i) => ({ id: i + 1, code: `П4-${100 + i}-1`, room_code: `П4-${100 + i}`, building_code: 'П4', floor_is_female: false }))
const get = vi.fn(async (path: string): Promise<unknown> => {
  if (path === 'camps') return [{ id: 1, name: 'Пионерский', code: 'P' }]
  if (path === 'buildings') return []
  if (path === 'timeline')
    return {
      from: '2026-12-09',
      to: '2027-01-08',
      beds,
      items: [{ bed_id: 1, stay_id: 1, person: { type: 'guest', id: 1, full_name: 'Гость ГорТехСервис' }, date_from: '2026-12-14', date_to: '2026-12-20', status: 'proposed', kind: 'guest' }],
      shortages: [{ date: '2026-12-14', kind: 'guest', needed: 50, free: 49, missing: 1 }],
    }
  if (path === 'search') return { people: [{ type: 'employee', id: 7, full_name: 'Иванов Пётр', tab_number: '1002', sex: 'M', bed_code: 'П1-201-1' }], rooms: [], bookings: [{ id: 3, external_id: 'Г-003', full_name: 'Петров' }] }
  return []
})
vi.mock('@/api/client', async (orig) => ({ ...(await orig<typeof import('@/api/client')>()), api: { get: (p: string) => get(p) } }))
vi.mock('@/app/auth', () => ({ useAuth: () => ({ me: { camp: 1, role: 'commandant' }, loading: false }) }))

const wrap = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )

test('timeline virtualizes 600 beds and shows the guest shortage', async () => {
  wrap(<TimelinePage />)
  expect(await screen.findByText('П4-100-1')).toBeInTheDocument()
  expect(document.querySelectorAll('.tl-row:not(.tl-shortage-row)').length).toBeLessThan(100)
  expect(screen.getByText(/нужно 50, свободно 49, не хватает 1/)).toBeInTheDocument()
  expect(document.querySelector('.tl-bar.tl-guest.tl-proposed')).not.toBeNull()
})

beforeEach(() => localStorage.clear())

test('timeline period presets, free-beds row and bed filter', async () => {
  wrap(<TimelinePage />)
  expect(await screen.findByText('П4-100-1')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Неделя' }))
  expect(document.querySelectorAll('.tl-day')).toHaveLength(7)
  expect(document.querySelectorAll('.tl-free')).toHaveLength(7)
  expect(JSON.parse(localStorage.getItem('timeline.view')!)).toMatchObject({ period: 7 })
  // Every bed has free days in the period, so "busy all period" leaves nothing.
  fireEvent.click(screen.getByRole('button', { name: 'Заняты весь период' }))
  expect(await screen.findByText('Нет коек по условиям')).toBeInTheDocument()
})

test('Ctrl+K palette searches and navigates with the keyboard', async () => {
  const onClose = vi.fn()
  wrap(<CommandPalette onClose={onClose} />)
  const input = screen.getByRole('combobox')
  fireEvent.change(input, { target: { value: 'Иван' } })
  expect(await screen.findByText('Иванов Пётр')).toBeInTheDocument()
  expect(screen.getByText('Петров')).toBeInTheDocument()
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  expect(screen.getByText('Петров').closest('[role=option]')).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(onClose).toHaveBeenCalled()
})
