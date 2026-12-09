import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { Modal } from './components'

test('typing in a sheet keeps focus in the field when the parent re-renders with a new onClose', () => {
  const view = (v: string) => (
    <Modal open onClose={() => {}} title="t">
      <input aria-label="name" value={v} onChange={() => {}} />
    </Modal>
  )
  const { rerender } = render(view(''))
  const input = screen.getByLabelText('name')
  input.focus()
  rerender(view('А'))
  rerender(view('Аб'))
  expect(document.activeElement).toBe(screen.getByLabelText('name'))
})
