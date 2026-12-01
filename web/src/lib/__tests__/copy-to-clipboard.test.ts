import { afterEach, expect, it, vi } from 'vitest'

import { copyToClipboard } from '../copy-to-clipboard'

const originalExecCommand = Object.getOwnPropertyDescriptor(
  document,
  'execCommand'
)

afterEach(() => {
  vi.restoreAllMocks()
  if (originalExecCommand) {
    Object.defineProperty(document, 'execCommand', originalExecCommand)
  } else {
    Reflect.deleteProperty(document, 'execCommand')
  }
  document.body.replaceChildren()
})

it('keeps the clipboard fallback inside the active dialog', async () => {
  const dialog = document.createElement('div')
  dialog.dataset.slot = 'dialog-content'
  document.body.append(dialog)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
  })
  const fallbackCopy = vi.fn(() => {
    expect(dialog.querySelector('textarea')?.value).toBe('api-key')
    return true
  })
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: fallbackCopy,
  })

  await expect(copyToClipboard('api-key')).resolves.toBe(true)

  expect(fallbackCopy).toHaveBeenCalledWith('copy')
  expect(dialog.querySelector('textarea')).toBeNull()
})
