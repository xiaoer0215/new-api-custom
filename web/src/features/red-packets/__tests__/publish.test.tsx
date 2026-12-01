import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { RedPacketsPage } from '../red-packets-page'

beforeEach(() => {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'admin', role: 10 })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/group/') return { data: { success: true, data: [] } }
    if (url === '/api/red-packets') return { data: { success: true, data: [] } }
    if (url === '/api/user/security-key/status') {
      return {
        data: {
          success: true,
          data: {
            has_security_key: true,
            has_email: true,
            locked_until: 0,
            attempts_remaining: 5,
          },
        },
      }
    }
    throw new Error(`Unexpected GET ${url}`)
  })
})

afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})

async function openPublishForm(role = 10, quick = false) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: role >= 10 ? 'admin' : 'user', role })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const root = createRootRoute()
  const redPackets = createRoute({
    getParentRoute: () => root,
    path: '/red-packets',
    component: RedPacketsPage,
  })
  const security = createRoute({
    getParentRoute: () => root,
    path: '/security',
    component: () => null,
  })
  const router = createRouter({
    routeTree: root.addChildren([redPackets, security]),
    history: createMemoryHistory({ initialEntries: ['/red-packets'] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  const user = userEvent.setup()
  if (quick || role < 10) {
    await user.click(screen.getByRole('button', { name: 'Publish Red Packet' }))
  } else {
    await user.click(screen.getByRole('tab', { name: 'Publish Red Packet' }))
  }
  return user
}

async function openValidPublishDialog() {
  const user = await openPublishForm()
  await user.type(
    screen.getByRole('textbox', { name: 'Chinese title' }),
    'Holiday packet'
  )
  const [amount, count] = screen.getAllByRole('spinbutton')
  await user.type(amount, '10')
  await user.type(count, '2')
  await user.click(screen.getByRole('button', { name: 'Publish Red Packet' }))
  return {
    user,
    dialog: screen.getByRole('dialog', {
      name: 'Confirm with payment password',
    }),
  }
}

describe('red packet publishing', () => {
  it('keeps the management tab for admins', async () => {
    await openPublishForm()
    expect(
      screen.getByRole('tab', { name: 'Publish Red Packet' })
    ).toBeVisible()
    expect(
      screen.getByText('Publish Red Packet', {
        selector: '[data-slot="card-title"]',
      })
    ).toBeVisible()
  })

  it('hides the management tab and opens the floating publisher for regular users', async () => {
    await openPublishForm(1)
    expect(
      screen.queryByRole('tab', { name: 'Publish Red Packet' })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('dialog', { name: 'Publish Red Packet' })
    ).toBeVisible()
    expect(screen.getByLabelText('Message')).toBeVisible()
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Chinese title')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Start')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('End')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Eligibility mode')).not.toBeInTheDocument()
  })

  it('also exposes the simplified floating publisher to admins', async () => {
    await openPublishForm(10, true)
    expect(
      screen.getByRole('tab', { name: 'Publish Red Packet' })
    ).toBeVisible()
    expect(
      screen.getByRole('dialog', { name: 'Publish Red Packet' })
    ).toBeVisible()
    expect(screen.getByLabelText('Message')).toBeVisible()
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Chinese title')).not.toBeInTheDocument()
  })

  it('publishes the simplified form with a fixed English title and a 24-hour window', async () => {
    const post = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url !== '/api/red-packets') throw new Error(`Unexpected POST ${url}`)
      return { data: { success: true, data: {} } }
    })

    const user = await openPublishForm(1)
    await user.type(screen.getByLabelText('Packet count'), '2')
    await user.type(screen.getByLabelText('Amount'), '10')
    await user.type(screen.getByLabelText('Message'), 'Good luck')
    await user.click(screen.getByRole('button', { name: 'Publish Red Packet' }))

    const dialog = screen.getByRole('dialog', {
      name: 'Confirm with payment password',
    })
    await user.type(within(dialog).getByLabelText('Payment password'), '123456')
    await user.click(
      within(dialog).getByRole('button', { name: 'Publish Red Packet' })
    )

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    const payload = post.mock.calls[0]?.[1] as Record<string, unknown>
    expect(payload.title).toBe('Red Packet')
    expect(payload.description).toBe('Good luck')
    expect(payload.title_i18n).toEqual({ en: 'Red Packet' })
    expect(payload.description_i18n).toEqual({ en: 'Good luck' })
    expect((payload.expire_at as number) - (payload.start_at as number)).toBe(
      24 * 60 * 60
    )
    expect(payload.min_registration_days).toBe(0)
    expect(payload.min_consumed_quota).toBe(0)
    expect(payload.eligibility_mode).toBe('any')
  })

  it('opens a dialog and names invalid fields when the publish button is clicked with incomplete settings', async () => {
    const user = await openPublishForm()

    await user.click(screen.getByRole('button', { name: 'Publish Red Packet' }))

    const dialog = screen.getByRole('dialog', {
      name: 'Confirm with payment password',
    })
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Title')
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Amount')
    expect(
      within(dialog).getByRole('button', { name: 'Publish Red Packet' })
    ).toBeDisabled()
  })

  it('opens payment password confirmation for a valid red packet', async () => {
    const { user, dialog } = await openValidPublishDialog()
    expect(within(dialog).getByLabelText('Payment password')).toBeVisible()
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Payment password'), '123456')
    await waitFor(() => {
      expect(
        within(dialog).getByRole('button', { name: 'Publish Red Packet' })
      ).toBeEnabled()
    })
  })

  it('shows a persistent inline error and the server remaining count after an incorrect password', async () => {
    let attemptsRemaining = 5
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/api/group/' || url === '/api/red-packets')
        return { data: { success: true, data: [] } }
      if (url === '/api/user/security-key/status')
        return {
          data: {
            success: true,
            data: {
              has_security_key: true,
              has_email: true,
              locked_until: 0,
              attempts_remaining: attemptsRemaining,
            },
          },
        }
      throw new Error(`Unexpected GET ${url}`)
    })
    vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url !== '/api/red-packets') throw new Error(`Unexpected POST ${url}`)
      attemptsRemaining = 4
      return { data: { success: false, message: 'incorrect security key' } }
    })

    const { user, dialog } = await openValidPublishDialog()
    await user.type(within(dialog).getByLabelText('Payment password'), 'badkey')
    await user.click(
      within(dialog).getByRole('button', { name: 'Publish Red Packet' })
    )

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'Incorrect payment password'
      )
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        '4 attempts remaining before a 24-hour lock.'
      )
    })
    expect(within(dialog).getByLabelText('Payment password')).toHaveValue('')
    expect(
      within(dialog).getByRole('link', { name: 'Forgot payment password' })
    ).toHaveAttribute('href', '/security#payment-password')
  })

  it('disables payment submission and recovery when the server reports a 24-hour lock', async () => {
    const lockedUntil = Math.floor(Date.now() / 1000) + 24 * 60 * 60
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/api/group/' || url === '/api/red-packets')
        return { data: { success: true, data: [] } }
      if (url === '/api/user/security-key/status')
        return {
          data: {
            success: true,
            data: {
              has_security_key: true,
              has_email: true,
              locked_until: lockedUntil,
              attempts_remaining: 0,
            },
          },
        }
      throw new Error(`Unexpected GET ${url}`)
    })

    const { dialog } = await openValidPublishDialog()
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'It cannot be reset during this period.'
      )
    )
    expect(within(dialog).getByLabelText('Payment password')).toBeDisabled()
    expect(
      within(dialog).getByRole('button', { name: 'Publish Red Packet' })
    ).toBeDisabled()
    expect(
      within(dialog).queryByRole('link', { name: 'Forgot payment password' })
    ).not.toBeInTheDocument()
  })
})
