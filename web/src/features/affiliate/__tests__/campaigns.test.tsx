import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { AffiliateCampaigns } from '../affiliate-campaigns'

const primary = {
  id: 0,
  name: '',
  source: '',
  code: 'legacy',
  enabled: true,
  invite_count: 7,
  top_up_quota: 50000,
  commission_quota: 5000,
}
const secondary = {
  id: 3,
  name: 'Conference',
  source: 'Poster',
  code: 'r_031',
  enabled: true,
  invite_count: 1,
  top_up_quota: 10000,
  commission_quota: 1000,
}
const response = {
  data: {
    success: true,
    data: {
      history_quota: 6000,
      adjustment_quota: 0,
      items: [primary, secondary],
    },
  },
}

afterEach(() => vi.restoreAllMocks())

function mountCampaigns(adminUserId?: number) {
  const interaction = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AffiliateCampaigns adminUserId={adminUserId} />
    </QueryClientProvider>
  )
  return interaction
}

it('keeps the original referral link intact while disabling an additional code', async () => {
  const get = vi
    .spyOn(api, 'get')
    .mockResolvedValueOnce(response)
    .mockResolvedValue({
      data: {
        success: true,
        data: {
          ...response.data.data,
          items: [primary, { ...secondary, enabled: false }],
        },
      },
    })
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const user = mountCampaigns()
  await user.click(screen.getByRole('button', { name: 'Referral codes' }))
  await user.click(await screen.findByRole('button', { name: 'Edit' }))
  expect(get).toHaveBeenCalledWith('/api/user/affiliate/codes')
  await user.click(screen.getByRole('switch', { name: 'Enabled' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/api/user/affiliate/codes', {
      id: 3,
      name: 'Conference',
      source: 'Poster',
      enabled: false,
    })
  )
  expect(await screen.findByText('Disabled')).toBeVisible()
  expect(screen.getByText('legacy')).toBeVisible()
  expect(
    screen.queryByRole('button', { name: 'Copy referral link Conference' })
  ).toBeNull()
})

it('allows administrators to inspect a selected ranking row without changing its codes', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue(response)
  const user = mountCampaigns(12)
  await user.click(screen.getByRole('button', { name: 'Referral codes' }))
  expect(await screen.findByText('Conference')).toBeVisible()
  expect(get).toHaveBeenCalledWith('/api/user/admin/affiliate/codes/12')
  expect(
    screen.queryByRole('button', { name: 'Create referral code' })
  ).toBeNull()
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})
