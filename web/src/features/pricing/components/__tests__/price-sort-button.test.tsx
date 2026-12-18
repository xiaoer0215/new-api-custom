import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PriceSortButton } from '../price-sort-button'

describe('pricing sort button', () => {
  it('uses a clear icon and updates its accessible pressed state when sorted', () => {
    const onSort = vi.fn()
    const { rerender } = render(
      <PriceSortButton label='Input' direction={null} onSort={onSort} />
    )
    const button = screen.getByRole('button', { name: 'Input' })

    expect(button).not.toBePressed()
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(button)
    expect(onSort).toHaveBeenCalledOnce()

    rerender(<PriceSortButton label='Input' direction='asc' onSort={onSort} />)
    expect(screen.getByRole('button', { name: 'Input' })).toBePressed()
  })
})
/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
