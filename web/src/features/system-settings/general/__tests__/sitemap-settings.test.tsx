import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { SystemInfoSection } from '../system-info-section'

const { save } = vi.hoisted(() => ({
  save: vi.fn().mockResolvedValue({ success: true }),
}))

vi.mock('../../hooks/use-update-option', () => ({
  useUpdateOption: () => ({ mutateAsync: save, isPending: false }),
}))
vi.mock('../../components/form-navigation-guard', () => ({
  FormNavigationGuard: () => null,
}))

afterEach(() => {
  save.mockClear()
})

describe('sitemap settings', () => {
  it('shows the reserved URL while disabled and persists the enabled option', async () => {
    function Fixture() {
      const [actionsContainer, setActionsContainer] =
        useState<HTMLDivElement | null>(null)
      return (
        <>
          <div ref={setActionsContainer} />
          <SettingsPageProvider actionsContainer={actionsContainer}>
            <SystemInfoSection
              defaultValues={{
                SystemName: 'New API',
                SystemSubtitle: '',
                SystemDescription: '',
                SeoKeywords: '',
                SeoDescription: '',
                SitemapEnabled: false,
                ServerAddress: 'https://site.example',
                TaskPublicAddress: '',
                Logo: '',
                LogoDark: '',
                Favicon: '',
                Footer: '',
                About: '',
                HomePageContent: '',
                general_setting: { docs_link: '' },
                legal: {
                  user_agreement: '',
                  privacy_policy: '',
                  topup_refund_policy: '',
                },
              }}
            />
          </SettingsPageProvider>
        </>
      )
    }

    render(<Fixture />)
    expect(
      screen.getByRole('link', { name: 'https://site.example/sitemap.xml' })
    ).toHaveAttribute('href', 'https://site.example/sitemap.xml')
    expect(screen.getByText('Disabled')).toBeVisible()

    await userEvent.click(
      screen.getByRole('switch', { name: 'Enable sitemap' })
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        key: 'SitemapEnabled',
        value: 'true',
      })
    )
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'https://site.example/sitemap.xml' })
      ).toHaveAttribute('href', 'https://site.example/sitemap.xml')
    )
    expect(
      screen.getByRole('switch', { name: 'Enable sitemap' })
    ).toHaveAttribute('aria-checked', 'true')
  })
})
