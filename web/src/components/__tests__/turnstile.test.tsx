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
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Turnstile } from '../turnstile'

afterEach(() => {
  delete window.turnstile
  document.querySelector('#cf-turnstile')?.remove()
})

describe('Turnstile lifecycle', () => {
  it('renders after an existing loading script finishes, including after the original view unmounts', () => {
    const first = render(<Turnstile siteKey='site' onVerify={vi.fn()} />)
    const script = document.querySelector('#cf-turnstile')
    if (!script) throw new Error('Verification script was not created')
    first.unmount()
    const verify = vi.fn()
    const renderWidget = vi.fn().mockReturnValue('widget')
    window.turnstile = { render: renderWidget, remove: vi.fn() }
    // Emulate the API becoming available only when the existing script loads.
    delete window.turnstile
    render(<Turnstile siteKey='site' onVerify={verify} />)
    window.turnstile = { render: renderWidget, remove: vi.fn() }
    fireEvent.load(script)
    expect(renderWidget).toHaveBeenCalledTimes(1)
    const options = renderWidget.mock.calls[0]?.[1] as Record<
      string,
      (token?: string) => void
    >
    act(() => options.callback?.('token'))
    expect(verify).toHaveBeenLastCalledWith('token')
    act(() => options['expired-callback']?.())
    expect(verify).toHaveBeenLastCalledWith('')
  })

  it('shows a loading error and retries with a fresh script', async () => {
    const user = userEvent.setup()
    const verify = vi.fn()
    render(<Turnstile siteKey='site' onVerify={verify} />)
    const script = document.querySelector('#cf-turnstile')
    if (!script) throw new Error('Verification script was not created')
    fireEvent.error(script)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Human verification failed to load.'
    )
    expect(verify).toHaveBeenLastCalledWith('')
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(document.querySelector('#cf-turnstile')).not.toBe(script)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('removes the widget on unmount and ignores its late callback', () => {
    const renderWidget = vi.fn().mockReturnValue('widget')
    const remove = vi.fn()
    const verify = vi.fn()
    window.turnstile = { render: renderWidget, remove }
    const view = render(<Turnstile siteKey='site' onVerify={verify} />)
    const options = renderWidget.mock.calls[0]?.[1] as Record<
      string,
      (token: string) => void
    >
    view.unmount()
    expect(remove).toHaveBeenCalledWith('widget')
    act(() => options.callback?.('late-token'))
    expect(verify).not.toHaveBeenCalled()
  })
})
