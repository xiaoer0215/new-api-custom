import { fireEvent, render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PricingSketchFooter } from '../pricing-sketch-footer'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    hash,
    className,
  }: {
    children: React.ReactNode
    to: string
    hash?: string
    className?: string
  }) => (
    <a href={`${to}${hash ?? ''}`} className={className}>
      {children}
    </a>
  ),
}))

vi.mock('@/hooks/use-status', () => ({ useStatus: () => ({ status: {} }) }))
vi.mock('@/hooks/use-system-config', () => ({
  useSystemConfig: () => ({ logo: '/logo.png', hasCustomLogo: false }),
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

describe('PricingSketchFooter billing guide', () => {
  it('starts with all answers closed and allows only one answer at a time', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <PricingSketchFooter activity={[]} />
      </I18nextProvider>
    )

    const pricingQuestion = screen.getByRole('button', {
      name: /How are model prices calculated\?/,
    })
    const cacheQuestion = screen.getByRole('button', {
      name: /How are cache read and cache write billed\?/,
    })

    expect(pricingQuestion).toHaveAttribute('aria-expanded', 'false')
    expect(cacheQuestion).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(pricingQuestion)
    expect(pricingQuestion).toHaveAttribute('aria-expanded', 'true')
    expect(cacheQuestion).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(cacheQuestion)
    expect(pricingQuestion).toHaveAttribute('aria-expanded', 'false')
    expect(cacheQuestion).toHaveAttribute('aria-expanded', 'true')
  })
})
