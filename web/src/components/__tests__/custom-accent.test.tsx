import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { CustomAccentControl } from '../config-drawer'

it('keeps rapid color edits local until Apply and rejects an incomplete hex code', () => {
  const onChange = vi.fn()
  render(<CustomAccentControl color='#205bdc' onChange={onChange} />)
  const picker = screen.getByLabelText('Custom color')
  fireEvent.input(picker, { target: { value: '#484eab' } })
  fireEvent.input(picker, { target: { value: '#233891' } })
  const text = screen.getByRole('textbox', { name: 'Hex color' })
  expect(text).toHaveValue('#233891')
  expect(onChange).not.toHaveBeenCalled()
  const apply = screen.getByRole('button', { name: 'Apply' })
  fireEvent.click(apply)
  expect(onChange).toHaveBeenCalledWith('#233891')
  fireEvent.change(text, { target: { value: 'bb' } })
  expect(apply).toBeDisabled()
  expect(text).toHaveAttribute('aria-invalid', 'true')
})
