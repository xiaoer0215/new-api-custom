import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { userSchema } from '../../../types'
import { UserRestrictionDialog } from '../user-restriction-dialog'

it('saves and clears the red packet restriction without clearing existing restrictions', async () => {
  const user = userSchema.parse({
    id: 4,
    username: 'customer',
    display_name: 'Customer',
    quota: 10,
    used_quota: 0,
    request_count: 0,
    group: 'default',
    status: 1,
    role: 1,
    block_topup: true,
    block_red_packets: false,
  })
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  const interaction = userEvent.setup()
  const props = { open: true, onOpenChange: vi.fn(), onSuccess: vi.fn() }
  const view = render(<UserRestrictionDialog {...props} user={user} />)
  await interaction.click(
    screen.getByRole('checkbox', { name: /Block red packets/ })
  )
  await interaction.clear(
    screen.getByRole('spinbutton', { name: /Promotion rebate percentage/ })
  )
  await interaction.type(
    screen.getByRole('spinbutton', { name: /Promotion rebate percentage/ }),
    '12.5'
  )
  await interaction.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      '/api/user/',
      expect.objectContaining({
        id: 4,
        block_red_packets: true,
        block_topup: true,
        affiliate_commission_percentage: 12.5,
      }),
      undefined
    )
  )
  view.rerender(
    <UserRestrictionDialog
      {...props}
      user={{ ...user, block_red_packets: true }}
    />
  )
  await interaction.click(
    screen.getByRole('checkbox', { name: /Block red packets/ })
  )
  await interaction.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(put).toHaveBeenLastCalledWith(
      '/api/user/',
      expect.objectContaining({
        id: 4,
        block_red_packets: false,
        block_topup: true,
      }),
      undefined
    )
  )
})
