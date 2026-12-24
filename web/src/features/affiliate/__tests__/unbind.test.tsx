import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { UnbindInviteRelation } from '../unbind-invite-relation'

afterEach(() => {
  vi.restoreAllMocks()
})

function renderRelation(unboundAt?: number) {
  const client = new QueryClient({
    defaultOptions: { mutations: { gcTime: 0 } },
  })
  const onUnbound = vi.fn()
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <UnbindInviteRelation
        relation={{
          inviter_id: 12,
          inviter_username: 'referrer',
          invitee_id: 34,
          invitee_username: 'friend',
          created_at: 100,
          unbound_at: unboundAt,
        }}
        onUnbound={onUnbound}
      />
    </QueryClientProvider>
  )
  return { user, onUnbound }
}

it('shows both identities and the impact before confirmation and allows Escape to cancel', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const { user } = renderRelation()
  const trigger = screen.getByRole('button', { name: 'Unbind' })
  trigger.focus()
  await user.keyboard('{Enter}')
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog).toHaveTextContent('referrer #12')
  expect(dialog).toHaveTextContent('friend #34')
  expect(dialog).toHaveAccessibleDescription(/future recharges.*held earnings/)
  await user.keyboard('{Escape}')
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  expect(post).not.toHaveBeenCalled()
})

it('unbinds only the confirmed pair and refreshes the list after success', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  const { user, onUnbound } = renderRelation(0)
  await user.click(screen.getByRole('button', { name: 'Unbind' }))
  expect(post).not.toHaveBeenCalled()
  await user.click(
    await screen.findByRole('button', { name: 'Confirm Unbind' })
  )
  expect(await screen.findByText('Unbound')).toBeVisible()
  expect(post).toHaveBeenCalledWith(
    '/api/user/admin/affiliate/invite-relations/unbind',
    { inviter_id: 12, invitee_id: 34 }
  )
  expect(onUnbound).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})

it('keeps the relation unchanged and lets the admin retry a failed operation', async () => {
  vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: false, message: 'Unbind failed' },
  })
  const { user, onUnbound } = renderRelation()
  await user.click(screen.getByRole('button', { name: 'Unbind' }))
  const confirm = await screen.findByRole('button', { name: 'Confirm Unbind' })
  await user.click(confirm)
  expect(await screen.findByRole('alert')).toHaveTextContent('Unbind failed')
  expect(confirm).toBeEnabled()
  expect(onUnbound).not.toHaveBeenCalled()
})

it('blocks repeat confirmation until the server responds', async () => {
  let finish!: () => void
  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })
  const post = vi.spyOn(api, 'post').mockImplementation(async () => {
    await pending
    return { data: { success: true } }
  })
  const { user } = renderRelation()
  await user.click(screen.getByRole('button', { name: 'Unbind' }))
  const confirm = await screen.findByRole('button', { name: 'Confirm Unbind' })
  await user.click(confirm)
  await waitFor(() => expect(confirm).toBeDisabled())
  await user.keyboard('{Escape}')
  expect(screen.getByRole('alertdialog')).toBeVisible()
  expect(post).toHaveBeenCalledOnce()
  finish()
  expect(await screen.findByText('Unbound')).toBeVisible()
})

it('shows an unbound history entry without another unbind action', () => {
  renderRelation(1735689600)
  expect(screen.getByText('Unbound')).toBeVisible()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
