import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import { useStatus } from '@/hooks/use-status'

import { TopNoticeAnnouncementController } from '../top-notice-announcement-controller'

vi.mock('@tanstack/react-router', () => ({
  useRouterState: (options: { select: (state: unknown) => unknown }) =>
    options.select({ location: { pathname: '/affiliate' } }),
}))

vi.mock('@/hooks/use-status', () => ({
  useStatus: vi.fn(),
}))

test('shows a configured active top notice on the affiliate route', async () => {
  vi.mocked(useStatus).mockReturnValue({
    status: {
      top_notice_enabled: true,
      top_notice_items: [
        {
          id: 77,
          content: 'Affiliate campaign is live.',
          contentEn: 'Affiliate campaign is live.',
          contentZh: '推广活动已上线。',
          startAt: '2026-11-17T00:00:00Z',
          routes: ['/affiliate'],
        },
      ],
    },
    loading: false,
    isPlaceholderData: false,
    error: null,
  } as ReturnType<typeof useStatus>)

  render(<TopNoticeAnnouncementController />)

  expect(await screen.findByText('Affiliate campaign is live.')).toBeVisible()
})
