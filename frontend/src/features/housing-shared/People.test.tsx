// A bed chip carries a «В здании» (3D) button for the housing roles only (others cannot read floor maps).
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import '@/i18n'
import { Bed3DButton, BedChip } from './People'

const auth = { me: { camp: 1, role: 'commandant' } as { camp: number; role: string } | null }
vi.mock('@/app/auth', () => ({ useAuth: () => ({ ...auth, loading: false }) }))
// The real dialog loads three.js; a stand-in with a control inside is enough here.
vi.mock('@/features/dorm-3d/BedSpot3D', () => ({
  default: () => <div role="dialog"><button type="button">inside</button></div>,
  BedSpot3D: () => null,
}))

const chip = () =>
  render(
    <MemoryRouter>
      <BedChip code="П1-201-1" bedId={7} personKey="employee:1" />
    </MemoryRouter>,
  )

describe('BedChip «В здании» button', () => {
  beforeEach(() => {
    auth.me = { camp: 1, role: 'commandant' }
  })

  test('commandant sees the in-building button next to the bed code', () => {
    chip()
    expect(screen.getByText('П1-201-1')).toBeTruthy()
    expect(screen.getByRole('button', { name: /в здании/i })).toBeTruthy()
  })

  test('hr sees only the code', () => {
    auth.me = { camp: 1, role: 'hr' }
    chip()
    expect(screen.queryByRole('button', { name: /в здании/i })).toBeNull()
  })

  test('no bed, no button', () => {
    render(<MemoryRouter><BedChip code={null} /></MemoryRouter>)
    expect(screen.queryByRole('button')).toBeNull()
  })

  test('a room alone also opens in its building', () => {
    render(<Bed3DButton roomId={5} />)
    expect(screen.getByRole('button', { name: /комнату в здании/i })).toBeTruthy()
  })

  test('clicks in the opened dialog do not reach the row behind it', async () => {
    const row = vi.fn()
    const press = vi.fn()
    render(<div onClick={row} onMouseDown={press}><Bed3DButton code="П1-201-1" /></div>)
    const open = screen.getByRole('button', { name: /в здании/i })
    fireEvent.mouseDown(open)
    fireEvent.click(open)
    const inside = await screen.findByRole('button', { name: 'inside' })
    fireEvent.mouseDown(inside)
    fireEvent.click(inside)
    expect(row).not.toHaveBeenCalled()
    expect(press).not.toHaveBeenCalled()
  })
})
