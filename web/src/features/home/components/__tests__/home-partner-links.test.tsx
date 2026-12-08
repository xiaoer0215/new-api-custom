import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { HomePartnerLinks } from '../home-partner-links'

it('exposes one readable link for duplicate image badges and removes it when the configuration changes', () => {
  const href = 'https://lmspeed.net/provider/yusr-ai'
  const badge = `<a href="${href}"><img alt=""></a>`
  const page = render(<HomePartnerLinks content={badge + badge} />)
  const link = screen.getByRole('link', { name: 'LMSpeed' })
  expect(link).toHaveAttribute('href', href)
  expect(link).toBeVisible()
  page.rerender(
    <HomePartnerLinks content='<a href="https://lmspeed.net.example.org">Other</a>' />
  )
  expect(screen.queryByRole('link')).toBeNull()
})
