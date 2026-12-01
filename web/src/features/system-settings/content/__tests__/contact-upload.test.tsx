import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { ContactSection } from '../contact-section'

function openSettings(values: Record<string, unknown> = {}) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const user = userEvent.setup()
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  render(
    <QueryClientProvider client={client}>
      <ContactSection values={values} />
    </QueryClientProvider>
  )
  return { user, put }
}

it('previews each uploaded QR in its own Telegram method and saves both in one update', async () => {
  const { user, put } = openSettings()
  const post = vi.spyOn(api, 'post')
  for (const [label, name] of [
    ['Telegram group', 'group'],
    ['Telegram direct message', 'personal'],
  ]) {
    const card = within(screen.getByRole('group', { name: label }))
    const url = `/uploads/contact/${name}.png`
    post.mockResolvedValueOnce({ data: { success: true, data: { url } } })
    await user.upload(
      card.getByLabelText('Upload QR code'),
      new File([name], `${name}.png`, { type: 'image/png' })
    )
    expect(await card.findByRole('img', { name: 'QR code' })).toHaveAttribute(
      'src',
      new URL(url, window.location.origin).href
    )
    await user.click(card.getByRole('switch'))
  }
  const group = within(screen.getByRole('group', { name: 'Telegram group' }))
  expect(group.getByRole('img')).toHaveAttribute(
    'src',
    expect.stringContaining('/group.png')
  )
  expect(post.mock.calls.map(([url]) => url)).toEqual([
    '/api/site/contact/upload',
    '/api/site/contact/upload',
  ])
  await user.click(screen.getByRole('button', { name: 'Save Settings' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  const [url, raw] = put.mock.calls[0]
  const option = raw as { key: string; value: string }
  expect(url).toBe('/api/option/')
  expect(option.key).toBe('console_setting.contact_methods')
  expect(JSON.parse(option.value)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        kind: 'telegram_group',
        enabled: true,
        image: '/uploads/contact/group.png',
      }),
      expect.objectContaining({
        kind: 'telegram_personal',
        enabled: true,
        image: '/uploads/contact/personal.png',
      }),
    ])
  )
})

it('saves Telegram group and email as the two public contact methods', async () => {
  const { user, put } = openSettings()
  const group = within(screen.getByRole('group', { name: 'Telegram group' }))
  const email = within(screen.getByRole('group', { name: 'Email' }))

  await user.click(group.getByRole('switch'))
  await user.type(group.getByLabelText('Telegram address'), '@example_group')
  await user.click(email.getByRole('switch'))
  await user.type(
    email.getByPlaceholderText('support@example.com'),
    'support@example.com'
  )
  await user.click(screen.getByRole('button', { name: 'Save Settings' }))

  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  const option = put.mock.calls[0][1] as { key: string; value: string }
  expect(option.key).toBe('console_setting.contact_methods')
  expect(JSON.parse(option.value)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        kind: 'telegram_group',
        enabled: true,
        address: '@example_group',
      }),
      expect.objectContaining({
        kind: 'email',
        enabled: true,
        address: 'support@example.com',
      }),
    ])
  )
})

it('makes the remaining switches unavailable at the limit and restores them after turning one off', async () => {
  const { user } = openSettings()
  const first = screen.getByRole('switch', { name: 'Telegram group' })
  const second = screen.getByRole('switch', { name: 'Email' })
  const third = screen.getByRole('switch', { name: 'Support tickets' })
  await user.click(first)
  await user.click(second)
  expect(third).toHaveAttribute('aria-disabled', 'true')
  await user.click(third)
  expect(third).not.toBeChecked()
  await user.click(first)
  await user.click(third)
  expect(third).toBeChecked()
})

it('keeps legacy information when saving a different method', async () => {
  const { user, put } = openSettings({
    contact_enabled: true,
    contact_image: '/uploads/contact/old.png',
    contact_title: 'Community',
    contact_caption_zh_tw: '欢迎',
  })
  await user.click(screen.getByRole('switch', { name: 'Support tickets' }))
  await user.click(screen.getByRole('button', { name: 'Save Settings' }))
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
  const option = put.mock.calls[0][1] as { value: string }
  expect(JSON.parse(option.value)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        kind: 'legacy_primary',
        enabled: true,
        image: '/uploads/contact/old.png',
        title: 'Community',
        caption_zh: '欢迎',
      }),
      expect.objectContaining({ kind: 'ticket', enabled: true }),
    ])
  )
})

it('rejects an enabled Telegram method with neither an address nor a QR code', async () => {
  const { user, put } = openSettings()
  await user.click(screen.getByRole('switch', { name: 'Telegram group' }))
  await user.click(screen.getByRole('button', { name: 'Save Settings' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Enter a Telegram address or upload a QR code.'
  )
  expect(put).not.toHaveBeenCalled()
})
