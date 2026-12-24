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
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import {
  act,
  cleanup,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { Toaster, toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { apiKeySchema, type ApiKey } from '../../types'
import { ApiKeyQuotaCell } from '../api-key-quota-cell'
import { useApiKeysColumns } from '../api-keys-columns'
import { ApiKeysDialogs } from '../api-keys-dialogs'
import { ApiKeysProvider } from '../api-keys-provider'
import { ApiKeysTable } from '../api-keys-table'

const now = 1_700_000_000_000
const key = apiKeySchema.parse({
  id: 7,
  name: 'production',
  key: 'demo********1234',
  status: 1,
  remain_quota: 40_000_000,
  used_quota: 60_000_000,
  unlimited_quota: false,
  expired_time: -1,
  created_time: 0,
  accessed_time: 0,
  group: 'default',
  model_limits_enabled: false,
})
const i18n = createInstance()
await i18n.init({
  lng: 'en',
  resources: { en: { translation: {} } },
  initAsync: false,
})
const clients: QueryClient[] = []

function QuotaTable(props: { apiKey: ApiKey }) {
  const columns = useApiKeysColumns(now).columns.filter(
    (column) => column.id === 'quota'
  )
  const table = useReactTable({
    columns,
    data: [props.apiKey],
    getCoreRowModel: getCoreRowModel(),
  })
  return (
    <table>
      <thead>
        {table.getHeaderGroups().map((group) => (
          <tr key={group.id}>
            {group.headers.map((header) => (
              <th key={header.id}>
                {flexRender(
                  header.column.columnDef.header,
                  header.getContext()
                )}
              </th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id}>
            {row.getVisibleCells().map((cell) => (
              <td key={cell.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function renderQuota(apiKey: ApiKey = key) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, enabled: false } },
  })
  clients.push(client)
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <QuotaTable apiKey={apiKey} />
      </QueryClientProvider>
    </I18nextProvider>
  )
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  localStorage.clear()
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: {} } })
})
afterEach(() => {
  cleanup()
  toast.dismiss()
  localStorage.clear()
  clients.splice(0).forEach((client) => client.clear())
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
})

it('shows remaining and total amounts with currency in the same row', () => {
  renderQuota()
  expect(
    screen.getByRole('columnheader', { name: 'Remaining key quota' })
  ).toBeInTheDocument()
  const trigger = screen.getByRole('button', {
    name: /Remaining 80; Remaining percentage 40%; Used amount 120/,
  })
  expect(trigger).toHaveTextContent(/\$80\s*\/\s*\$200/)
  expect(trigger).not.toHaveTextContent(/Remaining|Used amount/)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
})

it.each([
  ['unused', 500000, 0, 100, 'text-(--status-good)'],
  ['low remaining', 150000, 350000, 30, 'text-(--status-caution)'],
  ['critical remaining', 50000, 450000, 10, 'text-(--status-error)'],
  ['exhausted', 0, 500000, 0, null],
  ['overdrawn', -50000, 500000, 0, null],
  ['zero total', 0, 0, 0, null],
  ['negative total', -500000, 100000, 0, null],
])(
  'renders the %s progress without invalid values or hiding negative balances',
  (_label, remaining, used, percentage, color) => {
    renderQuota({ ...key, remain_quota: remaining, used_quota: used })
    const button = screen.getByRole('button')
    const progress = screen.getByRole('progressbar')
    expect(progress).toHaveAttribute('aria-valuenow', String(percentage))
    if (color) expect(progress).toHaveClass(color)
    if (remaining < 0) {
      expect(
        within(button).getByText(remaining === -500000 ? /1$/ : /0\.1$/)
      ).toHaveClass('text-destructive')
    }
  }
)

it('shows unlimited without inline usage and explains it on demand', async () => {
  renderQuota({ ...key, unlimited_quota: true })
  const button = screen.getByRole('button', { name: /Unlimited/ })
  expect(button).toHaveTextContent('Unlimited')
  expect(button).not.toHaveTextContent('120')
  expect(button).not.toHaveTextContent(/Remaining|Used amount/)
  expect(button).toHaveTextContent('Unlimited quota')
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  await userEvent.click(button)
  const detail = await screen.findByRole('dialog')
  expect(within(detail).getByText('120')).toBeInTheDocument()
  expect(detail).toHaveTextContent(
    'This API key has no quota limit. Requests still require available wallet or subscription quota.'
  )
})

it('keeps small custom-currency amounts exact and shows full values in the detail', async () => {
  useSystemConfigStore.getState().setConfig({
    currency: {
      ...DEFAULT_CURRENCY_CONFIG,
      quotaDisplayType: 'CUSTOM',
      customCurrencySymbol: '🐱',
    },
  })
  renderQuota({ ...key, remain_quota: 1900, used_quota: 1100 })
  expect(
    screen.getByRole('columnheader', { name: 'Remaining key quota' })
  ).toBeInTheDocument()
  const button = screen.getByRole('button')
  expect(button).toHaveTextContent('0.0038')
  expect(button).toHaveTextContent('🐱')
  await userEvent.click(button)
  const detail = await screen.findByRole('dialog')
  expect(within(detail).getByText('0.0022')).toBeInTheDocument()
  expect(within(detail).getByText('0.006')).toBeInTheDocument()
})

it.each([
  ['disabled', { status: 2 }],
  ['expired status', { status: 3 }],
  ['exhausted status', { status: 4 }],
  ['expired timestamp', { expired_time: now / 1000 - 1 }],
])('renders the %s progress bar in a neutral color', (_label, overrides) => {
  renderQuota({ ...key, ...overrides })
  expect(screen.getByRole('progressbar')).toHaveClass(
    'text-muted-foreground/60'
  )
})

it('recalculates the progress when remaining quota is edited', () => {
  const { rerender } = render(
    <I18nextProvider i18n={i18n}>
      <ApiKeyQuotaCell apiKey={key} now={now} />
    </I18nextProvider>
  )
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
  rerender(
    <I18nextProvider i18n={i18n}>
      <ApiKeyQuotaCell
        apiKey={{ ...key, remain_quota: 90_000_000 }}
        now={now}
      />
    </I18nextProvider>
  )
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '60')
  expect(screen.getByText('$180')).toBeInTheDocument()
})

it('opens details with the keyboard and restores focus when Escape closes them', async () => {
  renderQuota()
  const user = userEvent.setup()
  const button = screen.getByRole('button')
  act(() => button.focus())
  await user.keyboard('{Enter}')
  const detail = await screen.findByRole('dialog')
  expect(within(detail).getByText('80')).toBeInTheDocument()
  expect(within(detail).getByText('120')).toBeInTheDocument()
  expect(within(detail).getByText('200')).toBeInTheDocument()
  expect(within(detail).getByText('Remaining percentage')).toBeInTheDocument()
  expect(within(detail).getByText('40%')).toBeInTheDocument()
  await user.keyboard('{Escape}')
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
  expect(button).toHaveFocus()
})

it('keeps a long amount within its column while showing the full amount in details', async () => {
  renderQuota({ ...key, remain_quota: 123456789000000, used_quota: 0 })
  const button = screen.getByRole('button')
  expect(button).toHaveClass('w-full', 'min-w-0')
  expect(button).not.toHaveTextContent('246,913,578')
  await userEvent.click(button)
  expect(
    within(await screen.findByRole('dialog')).getAllByText('246,913,578')
  ).toHaveLength(2)
})

function KeysPage() {
  return (
    <ApiKeysProvider>
      <ApiKeysTable />
      <ApiKeysDialogs />
      <Toaster />
    </ApiKeysProvider>
  )
}

async function renderKeysPage(
  status = 1,
  overrides: Partial<ApiKey> = {},
  extraKeys: ApiKey[] = [],
  systemStatus: Record<string, unknown> = {}
) {
  let currentKey = { ...key, status, ...overrides }
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url.startsWith('/api/status-board/status')) {
      return { data: { success: true, data: [] } }
    }
    if (url.startsWith('/api/token/')) {
      return {
        data: {
          success: true,
          data: {
            items: [currentKey, ...extraKeys],
            total: 1 + extraKeys.length,
          },
        },
      }
    }
    return { data: { success: true, data: { default: { ratio: 1 } } } }
  })
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: { key: 'fake-key-for-test-only' } },
  })
  const put = vi.spyOn(api, 'put').mockImplementation(async (_url, data) => {
    const update = data as { id: number; status: number }
    currentKey = { ...currentKey, status: update.status }
    return { data: { success: true, data: currentKey } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['status'], systemStatus)
  clients.push(client)
  const root = createRootRoute()
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const keysRoute = createRoute({
    getParentRoute: () => auth,
    path: 'keys/',
    component: KeysPage,
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([keysRoute])]),
    history: createMemoryHistory({ initialEntries: ['/keys/'] }),
  })
  await router.load()
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>
  )
  await screen.findByText(currentKey.name)
  return { post, put, router, client }
}

it('keeps the list on tab return and fetches once on manual refresh', async () => {
  await renderKeysPage()
  const requests = () =>
    vi
      .mocked(api.get)
      .mock.calls.filter(([url]) => url.startsWith('/api/token/'))
  const initial = requests().length
  await act(async () => {
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    focusManager.setFocused(undefined)
  })
  expect(requests()).toHaveLength(initial)
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  await waitFor(() => expect(requests()).toHaveLength(initial + 1))
})

it('submits key searches once and does not filter out the masked results or expose a key in navigation', async () => {
  const { router, client } = await renderKeysPage()
  const user = userEvent.setup()
  const term = 'test-only-unmasked-filter'
  await user.click(screen.getByRole('button', { name: 'View' }))
  const input = await screen.findByLabelText('Filter by API key...')
  await user.type(input, term)
  const searches = () =>
    vi
      .mocked(api.get)
      .mock.calls.filter(([url]) => url.startsWith('/api/token/search'))
  expect(searches()).toHaveLength(0)
  await user.keyboard('{Enter}')
  await waitFor(() => expect(searches()).toHaveLength(1))
  expect(searches()[0][0]).toContain(`token=${term}`)
  expect(await screen.findByText(key.name)).toBeVisible()
  expect(router.state.location.href).not.toContain(term)
  expect(
    JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey)
    )
  ).not.toContain(term)
  await user.click(screen.getByRole('button', { name: 'View' }))
  expect(await screen.findByLabelText('Filter by API key...')).toHaveValue('')
  await user.click(screen.getByRole('button', { name: 'Reset' }))
  await waitFor(() =>
    expect(
      screen.queryByLabelText('Filter by API key...')
    ).not.toBeInTheDocument()
  )
  expect(await screen.findByText(key.name)).toBeVisible()
})

it('shows selection actions above the table and clears them on cancel', async () => {
  await renderKeysPage()
  const table = screen.getByRole('table')
  await userEvent.click(
    within(table).getByRole('checkbox', { name: 'Select row' })
  )
  const actions = screen.getByRole('group', { name: 'Selected 1' })
  expect(
    actions.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  await userEvent.click(within(actions).getByRole('button', { name: 'Cancel' }))
  expect(
    within(table).getByRole('checkbox', { name: 'Select row' })
  ).not.toBeChecked()
  expect(actions).not.toBeInTheDocument()
})

it('skips unchanged keys and keeps only failed updates selected after refreshing', async () => {
  const { put, post } = await renderKeysPage(1, {}, [
    { ...key, id: 8, name: 'already disabled', status: 2 },
    { ...key, id: 9, name: 'not updated' },
    { ...key, id: 10, name: 'offline' },
  ])
  put.mockImplementation(async (_url, payload) => {
    const { id } = payload as { id: number }
    if (id === 10) throw new Error('offline')
    return { data: { success: id !== 9, data: { ...key, id, status: 2 } } }
  })
  const user = userEvent.setup()
  const table = screen.getByRole('table')
  const checks = within(table).getAllByRole('checkbox', { name: 'Select row' })
  for (const item of checks) await user.click(item)
  const actions = screen.getByRole('group', { name: 'Selected 4' })
  await user.click(within(actions).getByRole('button', { name: 'Disable' }))
  expect(await screen.findByRole('group', { name: 'Selected 2' })).toBeVisible()
  expect(put.mock.calls.map(([, payload]) => payload)).toEqual([
    { id: 7, status: 2 },
    { id: 9, status: 2 },
    { id: 10, status: 2 },
  ])
  expect(post).not.toHaveBeenCalled()
  for (const [index, item] of within(table)
    .getAllByRole('checkbox', { name: 'Select row' })
    .entries()) {
    expect(item).toHaveAttribute('aria-checked', String(index >= 2))
  }
})

it('keeps the header and rows together with inline pagination below them', async () => {
  await renderKeysPage()
  const table = screen.getByRole('table')
  expect(
    within(table).getByRole('columnheader', { name: 'Name' })
  ).toBeVisible()
  expect(within(table).getByText('production')).toBeVisible()
  const next = screen.getByRole('button', { name: 'Go to next page' })
  expect(
    table.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
})

it('shows last use in the table and keeps creation time in key details', async () => {
  await renderKeysPage()
  for (const name of ['Name', 'Key', 'Group', 'IP Restriction']) {
    expect(screen.getByRole('columnheader', { name })).toBeInTheDocument()
  }
  expect(
    screen.queryByRole('columnheader', { name: 'Models' })
  ).not.toBeInTheDocument()
  expect(
    screen.getByRole('columnheader', { name: 'Recently used' })
  ).toBeInTheDocument()
  expect(
    screen.getByRole('columnheader', { name: 'Expires at' })
  ).toBeInTheDocument()
  expect(within(screen.getByRole('table')).queryByText('Created')).toBeNull()
  await userEvent.click(
    screen.getByRole('button', { name: /View details.*production/ })
  )
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('Created')).toBeVisible()
  expect(within(dialog).getByText('Last Used')).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  const quotaHeader = screen.getByRole('columnheader', {
    name: 'Remaining key quota',
  })
  const quotaTrigger = screen.getByRole('button', {
    name: /Remaining 80; Remaining percentage 40%; Used amount 120/,
  })
  expect(quotaHeader).not.toHaveClass('pr-8')
  expect(quotaTrigger.closest('td')).not.toHaveClass('pr-8')
})

it('restores dates hidden by the old default and preserves unrelated column preferences', async () => {
  localStorage.setItem(
    'api-keys:column-visibility',
    JSON.stringify({
      created_time: false,
      accessed_time: false,
      expired_time: false,
      model_limits: false,
    })
  )
  await renderKeysPage()
  expect(
    screen.getByRole('columnheader', { name: 'Recently used' })
  ).toBeInTheDocument()
  expect(
    screen.getByRole('columnheader', { name: 'Expires at' })
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('columnheader', { name: 'Models' })
  ).not.toBeInTheDocument()
})

it.each([
  [1, 'Disable', 2, 'Disabled'],
  [2, 'Enable', 1, 'Enabled'],
])(
  'toggles status %s from the row menu without fetching a full key',
  async (status, action, nextStatus, nextLabel) => {
    const { post, put } = await renderKeysPage(status)
    const user = userEvent.setup()
    expect(
      screen.queryByRole('columnheader', { name: /Status/ })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const button = await screen.findByRole('menuitem', { name: action })
    act(() => button.focus())
    await user.keyboard('{Enter}')
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/token/?status_only=true', {
        id: 7,
        status: nextStatus,
      })
    )
    await user.click(screen.getByRole('button', { name: /View details/ }))
    await within(await screen.findByRole('dialog')).findByText(nextLabel)
    expect(post).not.toHaveBeenCalled()
  }
)

it('keeps expired status when the server refuses reactivation', async () => {
  const { put, post } = await renderKeysPage(3)
  put.mockResolvedValue({ data: { success: false, message: 'Token expired' } })
  await userEvent.click(screen.getByRole('button', { name: 'Open menu' }))
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Enable' }))
  await screen.findByText('Token expired')
  await userEvent.click(screen.getByRole('button', { name: /View details/ }))
  const dialog = within(await screen.findByRole('dialog'))
  expect(dialog.getByText('Expired')).toBeInTheDocument()
  expect(dialog.queryByText('Enabled')).not.toBeInTheDocument()
  expect(post).not.toHaveBeenCalled()
})

it.each([true, false])(
  'fetches a full key only on explicit copy and honors permission success=%s',
  async (success) => {
    const user = userEvent.setup()
    const { post } = await renderKeysPage()
    post.mockResolvedValue(
      success
        ? { data: { success: true, data: { key: 'fake-key-for-test-only' } } }
        : { data: { success: false, message: 'Verification required' } }
    )
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(post).not.toHaveBeenCalled()
    await user.click(screen.getByRole('menuitem', { name: 'Copy Key' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/token/7/key'))
    if (success) {
      await waitFor(() =>
        expect(copy).toHaveBeenCalledWith('sk-fake-key-for-test-only')
      )
    } else {
      await screen.findByText('Verification required')
      expect(copy).not.toHaveBeenCalled()
    }
  }
)

it('allows a key marked one-time during its reveal window', async () => {
  const { post } = await renderKeysPage(1, { key_reveal_once: true })
  const copyButtons = screen.getAllByRole('button', { name: 'Copy' })
  expect(copyButtons.some((button) => button.hasAttribute('disabled'))).toBe(
    false
  )
  await userEvent.click(screen.getByRole('button', { name: 'Open menu' }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Copy Key' }))
  await waitFor(() => expect(post).toHaveBeenCalledWith('/api/token/7/key'))
})

it.each([
  {
    policy: { key_reveal_policy: 'password' as const },
    iconName: 'Protected',
    iconClass: 'lucide-shield-check',
  },
  {
    policy: { key_reveal_policy: 'once' as const },
    iconName: 'Protected',
    iconClass: 'lucide-shield-check',
  },
  {
    policy: { key_reveal_once: true },
    iconName: 'Protected',
    iconClass: 'lucide-shield-check',
  },
  {
    policy: {},
    iconName: 'Needs attention',
    iconClass: 'lucide-shield-alert',
  },
])(
  'shows the expected icon for key policy $iconName',
  async ({ policy, iconName, iconClass }) => {
    await renderKeysPage(1, policy)
    const statusIcon = screen.getByRole('img', { name: iconName })
    expect(statusIcon.querySelector(`svg.${iconClass}`)).toBeInTheDocument()
  }
)

it.each(['', 'once', 'password'] as const)(
  'shows a green checked shield with an IP whitelist and reveal policy "%s"',
  async (policy) => {
    await renderKeysPage(1, {
      key_reveal_policy: policy,
      allow_ips: '10.0.0.0/8',
    })
    const badge = screen.getByRole('img', { name: 'Protected' })
    expect(badge).toHaveClass('bg-emerald-50', 'text-emerald-700')
    expect(badge.querySelector('svg.lucide-shield-check')).toBeInTheDocument()
  }
)

it('rechecks the server reveal window on every copy', async () => {
  const { post } = await renderKeysPage(1, {
    key_reveal_policy: 'once',
  })
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  const row = screen.getByRole('row', { name: /production/ })
  const copyButton = within(row).getByRole('button', { name: 'Copy' })
  await userEvent.click(copyButton)
  await waitFor(() =>
    expect(copy).toHaveBeenCalledWith('sk-fake-key-for-test-only')
  )
  await userEvent.click(copyButton)
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
})

it('copies a password-protected key without verification during its reveal window', async () => {
  const { post } = await renderKeysPage(1, { key_reveal_policy: 'password' })
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()

  await userEvent.click(screen.getByRole('button', { name: 'Copy' }))

  await waitFor(() =>
    expect(copy).toHaveBeenCalledWith('sk-fake-key-for-test-only')
  )
  expect(post).toHaveBeenCalledWith('/api/token/7/key')
  expect(screen.queryByText('Verify login password')).not.toBeInTheDocument()
})

it('requests the account password only after the reveal window expires', async () => {
  const { post } = await renderKeysPage(1, { key_reveal_policy: 'password' })
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  post
    .mockResolvedValueOnce({
      data: {
        success: false,
        code: 'TOKEN_KEY_PASSWORD_REQUIRED',
        message: 'Login password is required',
      },
    })
    .mockResolvedValueOnce({
      data: { success: true, data: { key: 'fake-key-for-test-only' } },
    })
  const prompt = vi.spyOn(window, 'prompt').mockImplementation(() => {
    throw new Error('Native prompts should not be used')
  })

  const row = screen.getByRole('row', { name: /production/ })
  await userEvent.click(within(row).getByRole('button', { name: 'Copy' }))
  await screen.findByText('Verify login password')
  expect(post).toHaveBeenNthCalledWith(1, '/api/token/7/key')
  const passwordField = document.querySelector<HTMLInputElement>(
    'input[type="password"][aria-label="Password"]'
  )
  expect(passwordField).not.toBeNull()
  if (!passwordField) return
  await userEvent.type(passwordField, 'account-password')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))

  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/api/token/7/key', {
      password: 'account-password',
    })
  )
  await screen.findByText('Save your API key')
  expect(screen.getByText('sk-fake-key-for-test-only')).toBeInTheDocument()
  await waitFor(() =>
    expect(copy).toHaveBeenCalledWith('sk-fake-key-for-test-only')
  )
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Copy' })
  )
  await waitFor(() =>
    expect(copy).toHaveBeenCalledTimes(2)
  )
  expect(prompt).not.toHaveBeenCalled()
})

it('shows an invalid login password inside the verification dialog and allows retry', async () => {
  const { post } = await renderKeysPage(1, { key_reveal_policy: 'password' })
  post
    .mockResolvedValueOnce({
      data: {
        success: false,
        code: 'TOKEN_KEY_PASSWORD_REQUIRED',
        message: 'Login password is required',
      },
    })
    .mockResolvedValueOnce({
      data: { success: false, message: 'Invalid login password' },
    })
    .mockResolvedValueOnce({
      data: { success: true, data: { key: 'fake-key-for-test-only' } },
    })
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()

  const row = screen.getByRole('row', { name: /production/ })
  await userEvent.click(within(row).getByRole('button', { name: 'Copy' }))
  await screen.findByText('Verify login password')
  const passwordField = document.querySelector<HTMLInputElement>(
    'input[type="password"][aria-label="Password"]'
  )
  expect(passwordField).not.toBeNull()
  if (!passwordField) return
  await userEvent.type(passwordField, 'wrong-password')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Invalid login password'
  )
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(copy).not.toHaveBeenCalled()

  await userEvent.type(passwordField, 'correct-password')
  await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  await screen.findByText('Save your API key')
  expect(screen.getByText('sk-fake-key-for-test-only')).toBeInTheDocument()
  await waitFor(() =>
    expect(copy).toHaveBeenCalledWith('sk-fake-key-for-test-only')
  )
})

it('offers key replacement when a protected key expires and the account has no login password', async () => {
  const { post } = await renderKeysPage(1, { key_reveal_policy: 'password' })
  post.mockResolvedValueOnce({
    data: {
      success: false,
      code: 'TOKEN_KEY_PASSWORD_NOT_SET',
      message: 'Set a login password or generate a replacement key',
    },
  })

  await userEvent.click(screen.getByRole('button', { name: 'Copy' }))
  expect(
    await screen.findByRole('button', { name: 'Generate new key' })
  ).toBeInTheDocument()
  expect(post).toHaveBeenCalledWith('/api/token/7/key')
})

it.each(['Copy', 'Import'])(
  'shows immediate feedback when %s is attempted after the key reveal window expires',
  async (action) => {
    const { post } = await renderKeysPage(1, { key_reveal_policy: 'once' })
    const toastError = vi.spyOn(toast, 'error')
    post.mockResolvedValue({
      data: {
        success: false,
        code: 'TOKEN_KEY_REVEAL_EXPIRED',
        message: 'This API key can no longer be revealed.',
      },
    })

    if (action === 'Import') {
      await userEvent.click(screen.getByRole('button', { name: 'Quick start' }))
      await userEvent.click(screen.getByRole('button', { name: 'CC Switch' }))
    } else await userEvent.click(screen.getByRole('button', { name: action }))

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Unable to retrieve this API key')
    )
  }
)

it('keeps a rotated API key on one horizontally scrollable line', async () => {
  const { post } = await renderKeysPage(1, { key_reveal_policy: 'once' })
  post
    .mockResolvedValueOnce({
      data: {
        success: false,
        code: 'TOKEN_KEY_REVEAL_EXPIRED',
        message: 'This API key can no longer be revealed.',
      },
    })
    .mockResolvedValueOnce({
      data: { success: true, data: { id: 7, key: 'sk-new-key-for-test-only' } },
    })

  await userEvent.click(screen.getByRole('button', { name: 'Copy' }))
  await userEvent.click(
    await screen.findByRole('button', { name: 'Generate new key' })
  )

  const secret = await screen.findByText('sk-new-key-for-test-only')
  expect(secret).toHaveClass('whitespace-nowrap', 'overflow-x-auto')
})

it('reports clipboard failure for a rotated API key', async () => {
  const { post } = await renderKeysPage(1, { key_reveal_policy: 'once' })
  post
    .mockResolvedValueOnce({
      data: {
        success: false,
        code: 'TOKEN_KEY_REVEAL_EXPIRED',
        message: 'This API key can no longer be revealed.',
      },
    })
    .mockResolvedValueOnce({
      data: { success: true, data: { id: 7, key: 'sk-new-key-for-test-only' } },
    })
  const toastError = vi.spyOn(toast, 'error')
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'clipboard'
  )
  const execCommandDescriptor = Object.getOwnPropertyDescriptor(
    document,
    'execCommand'
  )
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
  })
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: vi.fn(() => false),
  })

  try {
    const row = screen.getByRole('row', { name: /production/ })
    await userEvent.click(within(row).getByRole('button', { name: 'Copy' }))
    await userEvent.click(
      await screen.findByRole('button', { name: 'Generate new key' })
    )
    await userEvent.click(
      await screen.findByRole('button', { name: 'Copy new API key' })
    )

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Failed to copy API key')
    )
  } finally {
    if (clipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
    } else {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
    if (execCommandDescriptor) {
      Object.defineProperty(document, 'execCommand', execCommandDescriptor)
    } else {
      Reflect.deleteProperty(document, 'execCommand')
    }
  }
})

it('opens an AstrLink link with fetched group models for an unlimited key', async () => {
  const user = userEvent.setup()
  const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
  const { post } = await renderKeysPage(
    1,
    {
      name: '测试gpt',
      group: 'gpt-ultrafast',
      model_limits_enabled: false,
      model_limits: '',
    },
    [],
    {
      system_name: 'New API',
      server_address: 'https://relay.example.com/',
    }
  )
  const getSpy = vi.mocked(api.get)
  const previousImpl = getSpy.getMockImplementation()
  getSpy.mockImplementation(async (url, config) => {
    if (url === '/api/user/models') {
      return {
        data: { success: true, data: ['gpt-5.4', 'gpt-5.4-mini'] },
      }
    }
    return previousImpl
      ? previousImpl(url, config)
      : { data: { success: true, data: {} } }
  })

  try {
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(post).not.toHaveBeenCalled()
    await user.click(screen.getByRole('menuitem', { name: 'AstrLink' }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/token/7/key'))
    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1))
    expect(getSpy).toHaveBeenCalledWith('/api/user/models', {
      params: { group: 'gpt-ultrafast' },
    })

    const [openedUrl, target, features] = openSpy.mock.calls[0]
    expect(target).toBe('_blank')
    expect(features).toBe('noopener')
    expect(String(openedUrl)).toMatch(/^astrlink:\/\/v1\/providers\/import\?/)
    const params = new URLSearchParams(
      String(openedUrl).slice('astrlink://v1/providers/import?'.length)
    )
    expect(params.get('kind')).toBe('newapi')
    expect(params.get('name')).toBe('New API - 测试gpt')
    expect(params.get('base_url')).toBe('https://relay.example.com')
    expect(params.get('api_key')).toBe('sk-fake-key-for-test-only')
    expect(params.get('models')).toBe('gpt-5.4,gpt-5.4-mini')
  } finally {
    openSpy.mockRestore()
  }
})

it('uses explicit model limits for AstrLink without fetching user models', async () => {
  const user = userEvent.setup()
  const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
  const { post } = await renderKeysPage(
    1,
    {
      name: '限定模型',
      group: 'default',
      model_limits_enabled: true,
      model_limits: 'gpt-5.4,claude-sonnet-4-6',
    },
    [],
    {
      system_name: 'New API',
      server_address: 'https://relay.example.com/',
    }
  )
  const getSpy = vi.mocked(api.get)
  getSpy.mockClear()

  try {
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    await user.click(screen.getByRole('menuitem', { name: 'AstrLink' }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/token/7/key'))
    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1))
    expect(getSpy).not.toHaveBeenCalledWith(
      '/api/user/models',
      expect.anything()
    )
    expect(getSpy).not.toHaveBeenCalledWith('/api/user/models')

    const params = new URLSearchParams(
      String(openSpy.mock.calls[0][0]).slice(
        'astrlink://v1/providers/import?'.length
      )
    )
    expect(params.get('models')).toBe('gpt-5.4,claude-sonnet-4-6')
  } finally {
    openSpy.mockRestore()
  }
})

it('merges models across custom auto_groups and still opens AstrLink if model lookup fails', async () => {
  const user = userEvent.setup()
  const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
  await renderKeysPage(
    1,
    {
      name: '自动分组',
      group: 'auto',
      auto_groups: ['vip', 'default'],
      model_limits_enabled: false,
    },
    [],
    {
      server_address: 'https://relay.example.com',
    }
  )
  const getSpy = vi.mocked(api.get)
  const previousImpl = getSpy.getMockImplementation()
  getSpy.mockImplementation(async (url, config) => {
    if (url === '/api/user/models') {
      const group = (config as { params?: { group?: string } } | undefined)
        ?.params?.group
      if (group === 'vip') {
        return { data: { success: true, data: ['claude-opus-4-6', 'gpt-5.4'] } }
      }
      if (group === 'default') {
        return { data: { success: true, data: ['gpt-5.4', 'deepseek-chat'] } }
      }
    }
    return previousImpl
      ? previousImpl(url, config)
      : { data: { success: true, data: {} } }
  })

  try {
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    await user.click(screen.getByRole('menuitem', { name: 'AstrLink' }))

    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1))
    const params = new URLSearchParams(
      String(openSpy.mock.calls[0][0]).slice(
        'astrlink://v1/providers/import?'.length
      )
    )
    expect(params.get('models')).toBe('claude-opus-4-6,gpt-5.4,deepseek-chat')

    // Degrade cleanly if model lookup rejects on a later click.
    openSpy.mockClear()
    getSpy.mockImplementation(async (url, config) => {
      if (url === '/api/user/models') {
        throw new Error('network error')
      }
      return previousImpl
        ? previousImpl(url, config)
        : { data: { success: true, data: {} } }
    })
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    await user.click(screen.getByRole('menuitem', { name: 'AstrLink' }))
    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1))
    const degradedParams = new URLSearchParams(
      String(openSpy.mock.calls[0][0]).slice(
        'astrlink://v1/providers/import?'.length
      )
    )
    expect(degradedParams.has('models')).toBe(false)
  } finally {
    openSpy.mockRestore()
  }
})

it('does not open AstrLink when resolving the API key fails', async () => {
  const user = userEvent.setup()
  const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
  const { post } = await renderKeysPage()
  post.mockResolvedValue({
    data: { success: false, message: 'Verification required' },
  })

  try {
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    await user.click(screen.getByRole('menuitem', { name: 'AstrLink' }))

    await screen.findByText('Verification required')
    expect(openSpy).not.toHaveBeenCalled()
  } finally {
    openSpy.mockRestore()
  }
})

it('keeps full mobile information without group or quota section headings', async () => {
  const matchMedia = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query.includes('max-width'),
  }))
  i18n.addResourceBundle('zh', 'translation', zh.translation)
  await i18n.changeLanguage('zh')
  try {
    await renderKeysPage()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: zh.translation['Quick start'] })
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: zh.translation.Copy })
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: zh.translation.Edit })
    ).toBeVisible()
    expect(screen.queryByText('额度 ($)')).not.toBeInTheDocument()
    expect(screen.getByText('($)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /剩余 80;/ })).toBeInTheDocument()
    expect(screen.getByText('80')).toBeInTheDocument()
    expect(screen.getByText('120')).toBeInTheDocument()
    expect(screen.getByText(zh.translation['Created'])).toBeInTheDocument()
    expect(screen.getByText(zh.translation['Last Used'])).toBeInTheDocument()
    expect(screen.getByText(zh.translation['Expires'])).toBeInTheDocument()
    expect(
      screen.queryByText(zh.translation['Group'], { exact: true })
    ).not.toBeInTheDocument()
    expect(
      screen.getByText('default', { selector: 'span' })
    ).toBeInTheDocument()
    expect(await screen.findByText(`1x ${zh.translation.Ratio}`)).toBeVisible()
    expect(screen.getByText(zh.translation['Models'])).toBeInTheDocument()
    expect(
      screen.getByText(zh.translation['IP Restriction'])
    ).toBeInTheDocument()
  } finally {
    await i18n.changeLanguage('en')
  }
})

it('keeps mobile quota readable and opens complete model and IP restrictions by tapping', async () => {
  const matchMedia = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query.includes('max-width'),
  }))
  await renderKeysPage(1, {
    name: 'production-with-a-long-key-name',
    used_quota: 2245080000,
    unlimited_quota: true,
    model_limits_enabled: true,
    model_limits: 'model-alpha,model-beta-with-a-long-name',
    allow_ips: '192.0.2.1\n2001:db8::1',
  })
  const quota = screen.getByRole('button', {
    name: /Unlimited/,
  })
  expect(quota).toHaveTextContent('Remaining($)Unlimited')
  expect(quota).not.toHaveTextContent('4,490.16')
  expect(quota.parentElement).toHaveClass('w-full')
  expect(quota.parentElement).not.toHaveClass('max-w-45')
  expect(quota.querySelector('[data-slot="api-key-quota-values"]')).toHaveClass(
    'grid-cols-[auto_minmax(0,1fr)]'
  )
  expect(within(quota).getByText('Unlimited')).toHaveClass(
    'text-right',
    'text-sm',
    'font-normal'
  )
  await userEvent.click(screen.getByRole('button', { name: /Models: 2 model/ }))
  let details = await screen.findByRole('dialog')
  expect(within(details).getByText('model-alpha')).toBeVisible()
  expect(within(details).getByText('model-beta-with-a-long-name')).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await userEvent.click(
    screen.getByRole('button', { name: /IP Restriction: 2 IP/ })
  )
  details = await screen.findByRole('dialog')
  expect(within(details).getByText('192.0.2.1')).toBeVisible()
  expect(within(details).getByText('2001:db8::1')).toBeVisible()
})
