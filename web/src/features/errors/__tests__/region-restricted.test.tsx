import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import i18next from 'i18next'
import { expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'
import * as clipboard from '@/lib/copy-to-clipboard'
import { useAuthStore } from '@/stores/auth-store'

import { RegionRestricted } from '../region-restricted'

it('uses the public site header and follows system language without showing API status', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(['status'], {})
  useAuthStore.getState().auth.reset('complete')
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <RegionRestricted returnTo='/pricing' />,
    }),
    history: createMemoryHistory(),
  })
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  try {
    await screen.findByRole('heading', {
      name: 'New API is unavailable in your region.',
    })
    expect(screen.getByRole('main').textContent).toBe(
      'New API is unavailable in your region.Support teamBack'
    )
    expect(screen.queryByRole('link', { name: 'Home' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Dashboard' })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Toggle navigation menu' })
    ).toBeNull()
    expect(
      screen.getAllByRole('button', { name: 'English' }).length
    ).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('button', { name: 'Toggle theme' }).length
    ).toBeGreaterThan(0)
    expect(
      within(screen.getByRole('banner')).getByRole('link')
    ).toHaveAttribute('href', '/')
    expect(document.querySelector('main .region-access-icon')).toBeNull()
    expect(screen.queryByText('Model API')).toBeNull()
    expect(screen.queryByText('HTTP 403')).toBeNull()
    expect(
      screen.queryByRole('heading', {
        name: 'This is not an account suspension',
      })
    ).toBeNull()
    expect(
      screen.queryByRole('heading', { name: 'Regional access is restricted' })
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Back' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Support team' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Contact details are not available yet. Please try again later.'
    )
    act(() =>
      client.setQueryData(['status'], {
        contact_methods: [
          {
            kind: 'telegram_group',
            enabled: true,
            address: '@example_support',
            image: '/uploads/support-qr.png',
            title: '',
            title_zh: '',
            caption: '',
            caption_zh: '',
          },
          {
            kind: 'email',
            enabled: true,
            address: 'help@example.com',
            image: '',
            title: '',
            title_zh: '',
            caption: '',
            caption_zh: '',
          },
          {
            kind: 'telegram_personal',
            enabled: true,
            address: '@private_support',
            image: '/uploads/private-qr.png',
            title: '',
            title_zh: '',
            caption: '',
            caption_zh: '',
          },
        ],
      })
    )
    const supportDialog = await screen.findByRole('dialog')
    expect(within(supportDialog).getByText('help@example.com')).toHaveAttribute(
      'href',
      'mailto:help@example.com'
    )
    expect(
      within(supportDialog).getByRole('link', {
        name: '@example_support',
      })
    ).toHaveAttribute('href', 'https://t.me/example_support')
    const copyId = vi
      .spyOn(clipboard, 'copyToClipboard')
      .mockResolvedValue(true)
    fireEvent.click(
      within(supportDialog).getByRole('button', { name: 'Copy to clipboard' })
    )
    expect(copyId).toHaveBeenCalledWith('@example_support')
    copyId.mockRestore()
    expect(within(supportDialog).queryByRole('img')).toBeNull()
    expect(within(supportDialog).queryByText('@private_support')).toBeNull()
    expect(within(supportDialog).getAllByRole('link')).toHaveLength(2)
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' })
    )
    act(() =>
      client.setQueryData(['status'], {
        contact_enabled: true,
        contact_title: 'Email',
        contact_caption: 'legacy@example.com',
        telegram_group_enabled: true,
        telegram_group_url: 'https://t.me/example_support',
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Support team' }))
    const legacyDialog = await screen.findByRole('dialog')
    expect(
      within(legacyDialog).getByRole('link', { name: 'legacy@example.com' })
    ).toHaveAttribute('href', 'mailto:legacy@example.com')
    expect(
      within(legacyDialog).getByRole('link', {
        name: '@example_support',
      })
    ).toHaveAttribute('href', 'https://t.me/example_support')
    expect(within(legacyDialog).queryByRole('img')).toBeNull()
    fireEvent.click(within(legacyDialog).getByRole('button', { name: 'Close' }))
    i18next.addResourceBundle('zh', 'translation', zh.translation)
    await act(() => i18next.changeLanguage('zh'))
    expect(
      screen.getAllByRole('button', { name: '简体中文' }).length
    ).toBeGreaterThan(0)
    expect(
      await screen.findByRole('heading', {
        name: 'New API 在你所在的地区不可用。',
      })
    ).toBeVisible()
    expect(screen.getByRole('button', { name: '支持团队' })).toBeVisible()
    expect(screen.getByRole('button', { name: '返回' })).toBeVisible()
    expect(screen.queryByText(/If you are in a supported region/)).toBeNull()
    expect(screen.queryByRole('button', { name: '重新检查' })).toBeNull()
  } finally {
    view.unmount()
    client.clear()
    await i18next.changeLanguage('en')
    i18next.removeResourceBundle('zh', 'translation')
  }
})
