import { render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, expect, it, vi } from 'vitest'

import { GeneralError } from '../general-error'

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { go: vi.fn() } }),
}))

const i18n = createInstance()

beforeEach(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
  })
})

it('does not display the external issue-report button', () => {
  render(
    <I18nextProvider i18n={i18n}>
      <GeneralError />
    </I18nextProvider>
  )

  expect(screen.queryByRole('button', { name: 'Report an issue' })).toBeNull()
})

it.each([
  "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
  "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.",
  'The child can not be found in the parent.',
  'The node to be removed is not a child of this node.',
])(
  'retries a lost DOM child once without reloading the page (%s)',
  (message) => {
    const reset = vi.fn()
    const renderError = () => (
      <I18nextProvider i18n={i18n}>
        <GeneralError
          error={new DOMException(message, 'NotFoundError')}
          reset={reset}
        />
      </I18nextProvider>
    )
    const first = render(renderError())
    expect(reset).toHaveBeenCalledTimes(1)
    first.unmount()
    render(renderError())
    expect(reset).toHaveBeenCalledTimes(1)
  }
)

it.each([
  new DOMException('The object was not found', 'NotFoundError'),
  new Error("Failed to execute 'removeChild' on 'Node'"),
  new DOMException('insertBefore', 'HierarchyRequestError'),
])('keeps the error page for unrelated failures (%s)', (error) => {
  const reset = vi.fn()
  render(
    <I18nextProvider i18n={i18n}>
      <GeneralError error={error} reset={reset} />
    </I18nextProvider>
  )
  expect(reset).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Go Back' })).toBeVisible()
})
