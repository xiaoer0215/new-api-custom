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
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { DashboardAnnouncementDialog } from '../dashboard-announcement-dialog'

it('shows one typed notice badge without a duplicate platform label', () => {
  render(
    <DashboardAnnouncementDialog
      open
      onOpenChange={vi.fn()}
      announcements={[
        { id: 1, content: 'Scheduled maintenance', type: 'warning' },
      ]}
      index={0}
      onIndexChange={vi.fn()}
    />
  )

  const priority = screen.getByText('Important information')
  expect(priority).toHaveAttribute('data-slot', 'badge')
  expect(screen.queryByText('Platform update')).not.toBeInTheDocument()
})
