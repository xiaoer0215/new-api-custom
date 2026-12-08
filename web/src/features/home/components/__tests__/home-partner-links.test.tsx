import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { HomePartnerLinks } from '../home-partner-links'

it('places one readable link beside the brand for duplicate image badges', () => {
  const href = 'https://lmspeed.net/provider/yusr-ai'
  const badge = `<a href="${href}"><img alt=""></a>`
  const page = render(<HomePartnerLinks content={badge + badge} />)
  const link = screen.getByRole('link', { name: 'LMSpeed' })
  expect(link).toHaveAttribute('href', href)
  expect(link).toHaveAttribute('target', '_blank')
  expect(link.parentElement).toHaveClass('home-partner-links-brand')
  expect(link).toBeVisible()
  page.rerender(
    <HomePartnerLinks content='<a href="https://lmspeed.net.example.org">Other</a>' />
  )
  expect(screen.queryByRole('link')).toBeNull()
})
