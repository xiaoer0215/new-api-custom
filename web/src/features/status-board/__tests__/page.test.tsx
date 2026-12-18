import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, expect, it, vi } from 'vitest'

import { ThemeProvider } from '@/context/theme-provider'
import en from '@/i18n/locales/en.json'
import zh from '@/i18n/locales/zh.json'
import { api } from '@/lib/api'

import { StatusBoardPage } from '..'

const routing = vi.hoisted(() => ({ path: '/status-board', navigate: vi.fn() }))
vi.mock('@tanstack/react-router', () => ({
  useLocation: () => routing.path,
  useNavigate: () => routing.navigate,
}))
vi.mock('@/hooks/use-status', () => ({ useStatus: () => ({ status: {} }) }))
vi.mock('@/hooks/use-system-config', () => ({
  useSystemConfig: () => ({ systemName: 'New API', logo: '/logo.png' }),
}))
vi.mock('@/components/layout/components/public-header', () => ({
  PublicHeader: () => <header aria-label='Site navigation' />,
}))
vi.mock(
  '@/features/dashboard/components/overview/latest-announcement-dialog',
  () => ({ LatestAnnouncementDialog: () => null })
)
const i18n = createInstance()

it('does not turn a no-request unknown group into an incident or invent an error reason', async () => {
  routing.path = '/status-board/history'
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data:
      url === '/api/status-board/status'
        ? {
            ...payload,
            data: [
              {
                ...alpha,
                status: 'unknown',
                total_count: 0,
                success_count: 0,
                error_count: 0,
                success_rate: 100,
                avg_use_time: 0,
                buckets: [
                  {
                    status: 'green',
                    total_count: 0,
                    success_count: 0,
                    error_count: 0,
                    success_rate: 100,
                  },
                ],
              },
            ],
          }
        : {},
  }))
  renderBoard()
  await waitFor(() =>
    expect(screen.queryByText('Checking system status')).not.toBeInTheDocument()
  )
  expect(screen.getByText('No active incidents')).toBeVisible()
  expect(document.querySelector('.incident-card')).toBeNull()
  expect(
    screen.queryByText('Response quality was below the configured threshold.')
  ).toBeNull()
})
it('keeps real degraded and outage incidents with only error details supplied by the server', async () => {
  routing.path = '/status-board/history'
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data:
      url === '/api/status-board/status'
        ? {
            ...payload,
            data: [
              beta,
              {
                ...alpha,
                status: 'red',
                error_message: 'Upstream request timed out',
                success_rate: 0,
              },
            ],
          }
        : {},
  }))
  renderBoard()
  await screen.findByText('Upstream request timed out')
  expect(document.querySelectorAll('.incident-card')).toHaveLength(2)
  expect(document.querySelectorAll('.incident-reason')).toHaveLength(1)
  expect(
    screen.queryByText('Response quality was below the configured threshold.')
  ).toBeNull()
})

const alpha = {
  group: 'group-a',
  group_ratio: 0.18,
  status: 'green',
  total_count: 10,
  success_count: 10,
  success_rate: 100,
  avg_use_time: 0.326,
  buckets: [
    {
      status: 'green',
      total_count: 10,
      success_count: 10,
      avg_use_time: 0.326,
    },
  ],
}
const beta = {
  group: 'group-b',
  group_ratio: 0.2,
  status: 'orange',
  total_count: 10,
  success_count: 8,
  error_count: 2,
  success_rate: 80,
  avg_use_time: 0.862,
  buckets: [
    {
      status: 'orange',
      total_count: 10,
      success_count: 8,
      error_count: 2,
      avg_use_time: 0.862,
    },
  ],
}
const payload = {
  success: true,
  data: [alpha, beta],
  themes: [
    { categoryName: 'Custom menu', groups: ['group-b', 'group-a'] },
    { categoryName: 'Second menu', groups: ['group-a', 'missing-group'] },
  ],
  group_display_names: {
    'group-a': { en: 'Alpha group' },
    'group-b': { en: 'Beta group' },
  },
}
function renderBoard() {
  return render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider>
        <StatusBoardPage />
      </ThemeProvider>
    </I18nextProvider>
  )
}
beforeEach(async () => {
  routing.path = '/status-board'
  localStorage.clear()
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: false,
    nsSeparator: false,
    resources: { en, zh },
    interpolation: { escapeValue: false },
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: url === '/api/status-board/status' ? payload : {},
  }))
})
it('shows the site logo and title together in the home link on both status views', async () => {
  for (const path of ['/status-board', '/status-board/history']) {
    routing.path = path
    const view = renderBoard()
    const brand = await screen.findByRole('link', { name: 'New API Status' })
    expect(brand).toHaveAttribute('href', '/')
    expect(brand).toHaveTextContent('New API Status')
    expect(within(brand).getByAltText('')).toHaveAttribute('src', '/logo.png')
    view.unmount()
  }
})
it('uses the system theme instead of the legacy status preference and persists its toggle globally', async () => {
  localStorage.setItem('newapi:theme:v1:mode', 'dark')
  localStorage.setItem('status-board-theme', 'light')
  renderBoard()
  const toggle = await screen.findByRole('button', { name: 'Use light theme' })
  expect(document.querySelector('.status-board-shell')).toHaveAttribute(
    'data-theme',
    'dark'
  )
  expect(screen.queryByRole('banner', { name: 'Site navigation' })).toBeNull()
  fireEvent.click(toggle)
  expect(document.querySelector('.status-board-shell')).toHaveAttribute(
    'data-theme',
    'light'
  )
  expect(localStorage.getItem('newapi:theme:v1:mode')).toBe('light')
})
it('renders configured menu titles and linked groups in order without category filters', async () => {
  renderBoard()
  await screen.findByRole('heading', { name: 'Custom menu' })
  const blocks = document.querySelectorAll('.theme-block')
  expect(
    within(blocks[0] as HTMLElement)
      .getAllByRole('heading', { level: 3 })
      .map((el) => el.textContent)
  ).toEqual(['Beta group', 'Alpha group'])
  expect(
    within(blocks[1] as HTMLElement)
      .getAllByRole('heading', { level: 3 })
      .map((el) => el.textContent)
  ).toEqual(['Alpha group', 'missing-group'])
  expect(
    screen.getByRole('link', { name: 'Service overview' })
  ).toHaveAttribute('aria-current', 'page')
  expect(document.querySelector('[data-filter]')).toBeNull()
  expect(screen.queryByRole('searchbox')).toBeNull()
})
it('shows measured latency but omits the placeholder when no latency has been measured', async () => {
  renderBoard()
  await screen.findByRole('heading', { name: 'Custom menu' })
  expect(screen.getAllByTitle('Average latency')[0]).toHaveTextContent('862ms')
  const missing = screen
    .getByRole('heading', { name: 'missing-group' })
    .closest('.group-row')
  expect(missing?.querySelector('.group-chart-heading > span')).toBeNull()
})
it('does not reload on a short focus change and catches up once after three minutes hidden', async () => {
  renderBoard()
  await screen.findByRole('heading', { name: 'Custom menu' })
  vi.mocked(api.get).mockClear()

  window.dispatchEvent(new Event('focus'))
  const visibility = vi.spyOn(document, 'hidden', 'get')
  const now = vi.spyOn(Date, 'now')
  try {
    visibility.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    expect(api.get).not.toHaveBeenCalled()
    visibility.mockReturnValue(true)
    now.mockReturnValue(Date.now() + 180_001)
    fireEvent(document, new Event('visibilitychange'))
    expect(api.get).not.toHaveBeenCalled()
    visibility.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1))
    expect(api.get).toHaveBeenCalledWith(
      '/api/status-board/status',
      expect.any(Object)
    )
  } finally {
    now.mockRestore()
    visibility.mockRestore()
  }
})
it('filters service health with deduplicated counts while preserving full linked-group details', async () => {
  renderBoard()
  await screen.findByRole('heading', { name: 'Custom menu' })
  const all = screen.getByRole('button', { name: /All services/ })
  expect(all).toHaveTextContent('All services 3')
  expect(all).toHaveAttribute('aria-pressed', 'true')
  const attention = screen.getByRole('button', { name: /Needs attention/ })
  expect(attention).toHaveTextContent('Needs attention 1')
  fireEvent.click(attention)
  expect(screen.getByRole('heading', { name: 'Beta group' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Alpha group' })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Second menu' })).toBeNull()
  fireEvent.click(
    screen.getByRole('button', { name: 'Custom menu · Linked groups' })
  )
  expect(within(screen.getByRole('dialog')).getByText('group-a')).toBeVisible()
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' })
  )
  const unknown = screen.getByRole('button', { name: /No data/ })
  expect(unknown).toHaveTextContent('No data 1')
  fireEvent.click(unknown)
  expect(screen.getByRole('heading', { name: 'missing-group' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Beta group' })).toBeNull()
  fireEvent.click(all)
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(4)
})
it('offers a reset when a health filter has no matching services', async () => {
  vi.mocked(api.get).mockResolvedValue({
    data: {
      ...payload,
      data: [alpha],
      themes: [{ categoryName: 'Healthy menu', groups: ['group-a'] }],
    },
  })
  renderBoard()
  fireEvent.click(
    await screen.findByRole('button', { name: /Needs attention/ })
  )
  const empty = screen.getByRole('status')
  expect(empty).toHaveTextContent('No matching results')
  fireEvent.click(within(empty).getByRole('button', { name: 'All services' }))
  expect(screen.getByRole('heading', { name: 'Alpha group' })).toBeVisible()
})
it('returns directly to today from several days ago and restores the selected time window', async () => {
  renderBoard()
  await screen.findByRole('heading', { name: 'Custom menu' })
  fireEvent.change(screen.getByRole('combobox', { name: 'Time range' }), {
    target: { value: '12h' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  vi.mocked(api.get).mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'Today' }))
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Time range' })).toHaveValue(
      '12h'
    )
  )
  expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
  expect(api.get).toHaveBeenCalledWith(
    '/api/status-board/status',
    expect.objectContaining({
      params: { window: '12h' },
    })
  )
})
it('requests the selected window and historical date without changing configured groups', async () => {
  renderBoard()
  await screen.findByRole('heading', { name: 'Custom menu' })
  fireEvent.change(screen.getByRole('combobox', { name: 'Time range' }), {
    target: { value: '3h' },
  })
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith(
      '/api/status-board/status',
      expect.objectContaining({ params: { window: '3h' } })
    )
  )
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const key = [
    yesterday.getFullYear(),
    String(yesterday.getMonth() + 1).padStart(2, '0'),
    String(yesterday.getDate()).padStart(2, '0'),
  ].join('-')
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith(
      '/api/status-board/status',
      expect.objectContaining({ params: { window: '24h', date: key } })
    )
  )
  expect(screen.queryByRole('combobox', { name: 'Time range' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Next day' }))
  await waitFor(() =>
    expect(screen.getByRole('combobox', { name: 'Time range' })).toHaveValue(
      '3h'
    )
  )
  expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled()
})
it('opens actual linked-group details and provides keyboard navigation between bars', async () => {
  renderBoard()
  await screen.findByRole('heading', { name: 'Custom menu' })
  fireEvent.click(
    screen.getByRole('button', { name: 'Custom menu · Linked groups' })
  )
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('group-b')).toBeVisible()
  expect(within(dialog).getByText('group-a')).toBeVisible()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  const bars = document.querySelectorAll('.group-row .history-bar')
  ;(bars[59] as HTMLElement).focus()
  fireEvent.keyDown(bars[59], { key: 'ArrowLeft' })
  expect(bars[58]).toHaveFocus()
  fireEvent.keyDown(bars[58], { key: 'Escape' })
  expect(screen.queryByRole('tooltip')).toBeNull()
})
it('keeps empty and failed API responses visible instead of displaying sample successes', async () => {
  vi.mocked(api.get).mockResolvedValue({
    data: { success: true, data: [], themes: [] },
  })
  const view = renderBoard()
  await screen.findAllByText('No monitoring data yet')
  expect(document.querySelector('.theme-block')).toBeNull()
  view.unmount()
  vi.mocked(api.get).mockRejectedValue(new Error('Gateway unavailable'))
  renderBoard()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Gateway unavailable'
  )
})
it('keeps event navigation and translated labels connected to the existing history route', async () => {
  routing.path = '/status-board/history'
  await i18n.changeLanguage('zh')
  renderBoard()
  await screen.findByRole('heading', { name: /Beta group/ })
  expect(
    screen.getByRole('link', { name: /事件记录/, current: 'page' })
  ).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('link', { name: /服务概览/ })).toHaveAttribute(
    'href',
    '/status-board'
  )
  expect(
    screen.getByRole('button', { name: zh.translation['Next day'] })
  ).toBeDisabled()
})
