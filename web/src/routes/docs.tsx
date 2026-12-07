import { createFileRoute, redirect } from '@tanstack/react-router'

import { lazyFeatureComponent } from '@/lib/lazy-route'

export const Route = createFileRoute('/docs')({
  validateSearch: (
    raw
  ): { page?: string; agent?: string; device?: 'desktop' | 'mobile' } => ({
    page: typeof raw.page === 'string' ? raw.page : undefined,
    agent: typeof raw.agent === 'string' ? raw.agent : undefined,
    device:
      raw.device === 'desktop' || raw.device === 'mobile'
        ? raw.device
        : undefined,
  }),
  beforeLoad: ({ search, location }) => {
    if (!search.page) {
      throw redirect({
        to: '/docs',
        search: { ...search, page: 'quick-start' },
        hash: location.hash,
        replace: true,
      })
    }
  },
  component: lazyFeatureComponent(
    () => import('@/features/docs/documentation'),
    'Documentation'
  ),
})
