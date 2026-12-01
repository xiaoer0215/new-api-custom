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
import { act, render, screen, waitFor } from '@testing-library/react'
import i18next from 'i18next'
import { useTranslation } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useInterfaceLanguage } from '@/hooks/use-interface-language'
import { selectLanguagePreference } from '@/i18n/preference'

const state = vi.hoisted(() => ({
  href: '/pricing',
  status: { force_language_enabled: true, forced_language: 'en' },
  history: { push: vi.fn(), replace: vi.fn(), location: { state: {} } },
}))
const router = {
  history: state.history,
  get latestLocation() {
    return { publicHref: state.href }
  },
}
vi.mock('@tanstack/react-router', () => ({
  useRouterState: () => state.href,
  useRouter: () => router,
}))
vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: state.status }),
}))
function Probe() {
  useInterfaceLanguage()
  const { i18n } = useTranslation()
  return <div data-testid='language'>{i18n.language}</div>
}
beforeEach(async () => {
  localStorage.clear()
  state.href = '/pricing'
  state.status = { force_language_enabled: true, forced_language: 'en' }
  state.history.push.mockReset()
  state.history.replace.mockReset()
  await i18next.changeLanguage('en')
})
describe('language URL priority', () => {
  it('honors an explicit URL over account/browser preferences without overwriting them', async () => {
    localStorage.setItem('i18nextLng', 'zhCN')
    state.href = '/ru/wallet#subscription'
    render(<Probe />)
    await waitFor(() =>
      expect(screen.getByTestId('language')).toHaveTextContent('ru')
    )
    expect(localStorage.getItem('i18nextLng')).toBe('zhCN')
    expect(state.history.replace).toHaveBeenCalledWith(
      '/ru/wallet#subscription',
      { interfaceLanguage: 'ru' }
    )
  })
  it('restores a saved choice at an unprefixed entry and preserves the selected tab', () => {
    localStorage.setItem('i18nextLng', 'zhCN')
    state.href = '/wallet?source=payment#billing'
    render(<Probe />)
    expect(state.history.replace).toHaveBeenCalledWith(
      '/zh/wallet?source=payment#billing',
      { interfaceLanguage: 'zhCN' }
    )
  })
  it('uses the configured default for a new visitor instead of browser detection', async () => {
    state.status.forced_language = 'ja'
    render(<Probe />)
    await waitFor(() => expect(document.documentElement.lang).toBe('ja'))
    expect(state.history.replace).toHaveBeenCalledWith('/pricing', {
      interfaceLanguage: 'ja',
    })
    expect(localStorage.getItem('i18nextLng')).toBeNull()
  })
  it('changes the URL on explicit selection and removes the prefix for the default language', () => {
    state.href = '/ru/wallet#subscription'
    render(<Probe />)
    act(() => selectLanguagePreference('zhCN'))
    expect(state.history.push).toHaveBeenCalledWith('/zh/wallet#subscription', {
      interfaceLanguage: 'zhCN',
    })
    act(() => selectLanguagePreference('en'))
    expect(state.history.push).toHaveBeenLastCalledWith(
      '/wallet#subscription',
      { interfaceLanguage: 'en' }
    )
  })
  it('updates the displayed language for browser history without changing saved preference', async () => {
    localStorage.setItem('i18nextLng', 'en')
    state.href = '/ru/pricing'
    const page = render(<Probe />)
    await waitFor(() => expect(document.documentElement.lang).toBe('ru'))
    state.href = '/zh/pricing'
    page.rerender(<Probe />)
    await waitFor(() => expect(document.documentElement.lang).toBe('zh-CN'))
    expect(localStorage.getItem('i18nextLng')).toBe('en')
  })
})
