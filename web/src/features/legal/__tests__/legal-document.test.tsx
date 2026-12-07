import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'

import { LegalDocument } from '../legal-document'

const availability = vi.hoisted(() => ({
  user_agreement_enabled: true,
  privacy_policy_enabled: true,
  topup_refund_policy_enabled: false,
}))
vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: availability }),
}))

vi.mock('@/components/layout/components/public-layout', () => ({
  PublicLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

it.each([
  ['## Privacy choices', true],
  ['<section><h2>Privacy choices</h2></section>', true],
  ['', false],
  ['https://example.org/privacy', false],
] as const)(
  'keeps both document links available for content %s',
  async (content, hasOutline) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LegalDocument
          title='Privacy Policy'
          queryKey='privacy-policy'
          emptyMessage='Empty'
          fetchDocument={async () => ({
            success: true,
            data: content,
            message: '',
          })}
        />
      </QueryClientProvider>
    )
    const nav = await screen.findByRole('navigation', { name: 'Legal' })
    expect(
      within(nav).queryByRole('link', { name: 'Top-up and Refund Policy' })
    ).toBeNull()
    expect(
      within(nav).getByRole('link', { name: 'User Agreement' })
    ).toHaveAttribute('href', '/user-agreement')
    expect(
      within(nav).getByRole('link', { name: 'Privacy Policy' })
    ).toHaveAttribute('aria-current', 'page')
    if (hasOutline) {
      expect(
        await screen.findByRole('link', { name: 'Privacy choices' })
      ).toHaveAttribute('href', '#section-1')
    } else {
      await screen.findByText(content ? 'View document' : 'Empty')
      expect(screen.queryByRole('navigation', { name: 'Index' })).toBeNull()
    }
  }
)

it('removes the sidebar when all three policies are unconfigured', async () => {
  availability.user_agreement_enabled = false
  availability.privacy_policy_enabled = false
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LegalDocument
          title='Privacy Policy'
          queryKey='privacy-policy'
          emptyMessage='Empty'
          fetchDocument={async () => ({ success: true, data: '' })}
        />
      </QueryClientProvider>
    )
    await screen.findByText('Empty')
    expect(screen.queryByRole('navigation', { name: 'Legal' })).toBeNull()
  } finally {
    availability.user_agreement_enabled = true
    availability.privacy_policy_enabled = true
  }
})
