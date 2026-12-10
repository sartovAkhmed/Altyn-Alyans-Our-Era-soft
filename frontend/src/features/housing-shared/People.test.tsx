// A bed chip carries a «3D» button for the housing roles only (others cannot read floor maps).
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import '@/i18n'
import { BedChip } from './People'

const auth = { me: { camp: 1, role: 'commandant' } as { camp: number; role: string } | null }
vi.mock('@/app/auth', () => ({ useAuth: () => ({ ...auth, loading: false }) }))

const chip = () =>
  render(
    <MemoryRouter>
      <BedChip code="П1-201-1" bedId={7} personKey="employee:1" />
    </MemoryRouter>,
  )

describe('BedChip 3D button', () => {
  beforeEach(() => {
    auth.me = { camp: 1, role: 'commandant' }
  })

  test('commandant sees the 3D button next to the bed code', () => {
    chip()
    expect(screen.getByText('П1-201-1')).toBeTruthy()
    expect(screen.getByRole('button', { name: /3D/ })).toBeTruthy()
  })

  test('hr sees only the code', () => {
    auth.me = { camp: 1, role: 'hr' }
    chip()
    expect(screen.queryByRole('button', { name: /3D/ })).toBeNull()
  })

  test('no bed, no button', () => {
    render(<MemoryRouter><BedChip code={null} /></MemoryRouter>)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
