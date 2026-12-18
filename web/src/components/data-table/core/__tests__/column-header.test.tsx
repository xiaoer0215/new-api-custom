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
import { getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import { DataTableColumnHeader } from '../column-header'

function SortableHeader() {
  // eslint-disable-next-line react/incompatible-library -- TanStack table is the project's table model.
  const table = useReactTable({
    data: [{ name: 'production' }],
    columns: [{ accessorKey: 'name' }],
    getCoreRowModel: getCoreRowModel(),
  })

  const column = table.getColumn('name')
  if (!column) return null

  return <DataTableColumnHeader column={column} title='Recently used' />
}

it('uses a compact, clear sort mark and updates it when sorting is selected', async () => {
  const user = userEvent.setup()
  render(<SortableHeader />)

  const headerButton = screen.getByRole('button', { name: 'Recently used' })
  expect(headerButton.querySelector('svg')).toHaveClass(
    'lucide-arrow-down-up',
    'size-3.5',
    'shrink-0'
  )

  await user.click(headerButton)
  await user.click(screen.getByRole('menuitem', { name: 'Desc' }))

  expect(
    screen.getByRole('button', { name: 'Recently used' }).querySelector('svg')
  ).toHaveClass('lucide-arrow-down', 'size-3.5', 'shrink-0')
})
