import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { ThemeProvider } from '@/context/theme-provider'

import { Toaster } from '../sonner'

const pointerCaptureDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'setPointerCapture'
)
beforeEach(() => {
  Object.defineProperty(Element.prototype, 'setPointerCapture', {
    configurable: true,
    value: vi.fn(),
  })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  if (pointerCaptureDescriptor)
    Object.defineProperty(
      Element.prototype,
      'setPointerCapture',
      pointerCaptureDescriptor
    )
  else Reflect.deleteProperty(Element.prototype, 'setPointerCapture')
  localStorage.clear()
})

test('centers expanded neutral notifications and allows dismissing one without hiding another', async () => {
  render(
    <ThemeProvider defaultTheme='light'>
      <Toaster closeButton duration={Infinity} />
    </ThemeProvider>
  )
  act(() => {
    toast.error('Request failed: request-id-123')
    toast.success('Settings saved')
  })
  const errorText = await screen.findByText('Request failed: request-id-123')
  const errorToast = errorText.closest('[data-sonner-toast]')
  expect(document.querySelector('[data-sonner-toaster]')).toHaveAttribute(
    'data-x-position',
    'center'
  )
  expect(document.querySelector('[data-sonner-toaster]')).toHaveAttribute(
    'data-y-position',
    'top'
  )
  expect(errorToast).toHaveAttribute('data-expanded', 'true')
  expect(errorToast).not.toHaveAttribute('data-rich-colors', 'true')
  const close = errorToast?.querySelector('button[aria-label="Close"]')
  expect(close).toBeInTheDocument()
  await userEvent.click(close as HTMLButtonElement)
  await waitFor(() =>
    expect(
      screen.queryByText('Request failed: request-id-123')
    ).not.toBeInTheDocument()
  )
  expect(screen.getByText('Settings saved')).toBeVisible()
})
