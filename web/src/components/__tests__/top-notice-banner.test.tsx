import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TopNoticeBanner } from '@/components/top-notice-banner'

vi.mock('@tanstack/react-router', () => ({
  useRouterState: () => '/keys',
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'zh-CN' },
    t: (key: string) => key,
  }),
}))

vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({
    status: {
      top_notice_enabled: true,
      top_notice_items: [
        {
          id: 1,
          content: '第一条公告',
          startAt: '2020-01-01T00:00:00Z',
          routes: ['/keys'],
        },
        {
          id: 2,
          content: '第二条公告',
          startAt: '2020-01-01T00:00:00Z',
          routes: ['/keys'],
        },
      ],
    },
  }),
}))

describe('TopNoticeBanner responsive rotation', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('keeps a continuous mobile sequence while rotating one desktop item', () => {
    const { container } = render(<TopNoticeBanner />)

    expect(screen.getAllByText('第一条公告')).toHaveLength(3)
    expect(screen.getAllByText('第二条公告')).toHaveLength(2)
    expect(container.textContent?.match(/·/g)).toHaveLength(4)

    act(() => vi.advanceTimersByTime(5000))

    expect(screen.getAllByText('第一条公告')).toHaveLength(2)
    expect(screen.getAllByText('第二条公告')).toHaveLength(3)
  })
})
