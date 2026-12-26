import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ThemeCustomizationProvider } from '@/context/theme-customization-provider'
import { ThemeProvider } from '@/context/theme-provider'
import { THEME_PRESETS } from '@/lib/theme-customization'
import { useAuthStore } from '@/stores/auth-store'

import { ThemeSwitch } from '../theme-switch'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  localStorage.clear()
  useAuthStore.getState().auth.reset('complete')
  document.body.removeAttribute('data-theme-preset')
  document.documentElement.classList.remove('dark', 'light')
})

describe('header theme control', () => {
  it('switches theme with a single click for ordinary users', () => {
    render(
      <ThemeProvider defaultTheme='light'>
        <ThemeCustomizationProvider>
          <ThemeSwitch />
        </ThemeCustomizationProvider>
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(screen.queryByText('Theme Settings')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Color preset' })
    ).not.toBeInTheDocument()
  })
  it('opens administrator layout settings on double click without toggling theme', () => {
    vi.useFakeTimers()
    const open = vi.fn()
    render(
      <ThemeProvider defaultTheme='light'>
        <ThemeSwitch onOpenSettings={open} />
      </ThemeProvider>
    )
    const button = screen.getByRole('button', { name: 'Toggle theme' })
    fireEvent.click(button, { detail: 1 })
    fireEvent.click(button, { detail: 2 })
    fireEvent.doubleClick(button)
    act(() => vi.advanceTimersByTime(400))
    expect(open).toHaveBeenCalledOnce()
    expect(document.documentElement).toHaveClass('light')
  })
  it('allows keyboard activation without waiting for a second click', () => {
    render(
      <ThemeProvider defaultTheme='light'>
        <ThemeSwitch onOpenSettings={vi.fn()} />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }), {
      detail: 0,
    })
    expect(document.documentElement).toHaveClass('dark')
  })
  it('allows administrators to select every preset and hides the picker after logout', async () => {
    useAuthStore.getState().auth.setUser({ id: 1, username: 'admin', role: 10 })
    const user = userEvent.setup()
    render(
      <ThemeProvider defaultTheme='light'>
        <ThemeCustomizationProvider>
          <ThemeSwitch />
        </ThemeCustomizationProvider>
      </ThemeProvider>
    )
    for (const preset of THEME_PRESETS) {
      await user.click(screen.getByRole('button', { name: 'Color preset' }))
      await user.click(
        screen.getByRole('menuitemradio', { name: `preset.${preset.value}` })
      )
      expect(document.body.getAttribute('data-theme-preset')).toBe(
        preset.value === 'default' ? null : preset.value
      )
    }
    act(() => useAuthStore.getState().auth.reset('complete'))
    expect(
      screen.queryByRole('button', { name: 'Color preset' })
    ).not.toBeInTheDocument()
  })
  it('opens theme settings when an administrator selects the custom color preset', async () => {
    useAuthStore.getState().auth.setUser({ id: 1, username: 'admin', role: 10 })
    const openSettings = vi.fn()
    const user = userEvent.setup()
    render(
      <ThemeProvider defaultTheme='light'>
        <ThemeCustomizationProvider>
          <ThemeSwitch onOpenSettings={openSettings} />
        </ThemeCustomizationProvider>
      </ThemeProvider>
    )

    await user.click(screen.getByRole('button', { name: 'Color preset' }))
    await user.click(
      screen.getByRole('menuitemradio', { name: 'preset.custom' })
    )

    expect(document.body).toHaveAttribute('data-theme-preset', 'custom')
    expect(openSettings).toHaveBeenCalledOnce()
  })
  it('hides color presets for signed-in ordinary users', () => {
    useAuthStore.getState().auth.setUser({ id: 2, username: 'member', role: 1 })
    render(
      <ThemeProvider defaultTheme='light'>
        <ThemeCustomizationProvider>
          <ThemeSwitch />
        </ThemeCustomizationProvider>
      </ThemeProvider>
    )
    expect(
      screen.queryByRole('button', { name: 'Color preset' })
    ).not.toBeInTheDocument()
  })
})
