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
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthArtworkSection } from '../auth-artwork-section'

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
  cleanup()
  save.mockClear()
  vi.restoreAllMocks()
})

describe('artwork editor', () => {
  it('copies the complete design brief without changing or saving the SVG draft', async () => {
    const user = userEvent.setup()
    render(<AuthArtworkSection defaultValue='' />)
    const draft = screen.getByLabelText('Shared SVG source')
    fireEvent.change(draft, { target: { value: '<svg/>' } })
    const brief = screen.getByLabelText(
      'Complete design brief (Chinese)'
    ) as HTMLTextAreaElement
    await user.click(screen.getByRole('button', { name: 'Copy design brief' }))
    expect(await navigator.clipboard.readText()).toBe(brief.value)
    expect(brief.value).toContain('svgImageSource(')
    expect(brief.value).toContain('y=0..144')
    expect(brief.value).toContain('systemLanguage="vi"')
    expect(draft).toHaveValue('<svg/>')
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Copied' })).toBeVisible()
  })
  it('keeps the brief selectable and reports a clipboard failure without claiming success', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
      new Error('Clipboard denied')
    )
    const error = vi.spyOn(toast, 'error')
    render(<AuthArtworkSection defaultValue='' />)
    await user.click(screen.getByRole('button', { name: 'Copy design brief' }))
    await waitFor(() =>
      expect(error).toHaveBeenCalledWith('Failed to copy to clipboard')
    )
    expect(
      screen.queryByRole('button', { name: 'Copied' })
    ).not.toBeInTheDocument()
    const brief = screen.getByLabelText(
      'Complete design brief (Chinese)'
    ) as HTMLTextAreaElement
    await user.click(brief)
    expect(brief.readOnly).toBe(true)
    expect(brief.selectionStart).toBe(0)
    expect(brief.selectionEnd).toBe(brief.value.length)
    expect(save).not.toHaveBeenCalled()
  })
  it('retains the draft after a rejected save and allows retrying', async () => {
    save.mockRejectedValueOnce(new Error('Network unavailable'))
    render(<AuthArtworkSection defaultValue='' />)
    await userEvent.click(screen.getByLabelText('Enable custom artwork'))
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    expect(await screen.findByText('Failed to update setting')).toBeVisible()
    expect(screen.getByLabelText('Enable custom artwork')).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(save.mock.calls[0][0]).toEqual(save.mock.calls[1][0])
  })
  it('keeps one SVG source across preview languages and saves its translations together', async () => {
    render(<AuthArtworkSection defaultValue='' />)
    const user = userEvent.setup()
    await user.click(screen.getByLabelText('Enable custom artwork'))
    const example = screen.getByLabelText(
      'Copyable multilingual SVG example'
    ) as HTMLTextAreaElement
    const source = example.value
    fireEvent.change(screen.getByLabelText('Shared SVG source'), {
      target: { value: source },
    })
    await user.selectOptions(screen.getByLabelText('Preview language'), 'ru')
    await waitFor(() =>
      expect(
        decodeURIComponent(document.querySelector('img')?.src || '')
      ).toContain('Пространство')
    )
    expect(screen.getByLabelText('Shared SVG source')).toHaveValue(source)
    expect(
      screen.queryByLabelText('Artwork title', { exact: true })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText('Overlay text on artwork')
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(JSON.parse(save.mock.calls[0][0].value)).toMatchObject({
      enabled: true,
      svg: source,
    })
  })
  it('blocks invalid SVG and displays maintenance instructions', async () => {
    render(<AuthArtworkSection defaultValue='' />)
    await userEvent.type(
      screen.getByLabelText('Shared SVG source'),
      '<svg onload="x()"/>'
    )
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled()
    expect(screen.getByText('Invalid artwork SVG')).toBeVisible()
    expect(
      screen.getByText(/Stored in the database as AuthArtworkConfig/)
    ).toBeVisible()
    expect(save).not.toHaveBeenCalled()
  })
})
