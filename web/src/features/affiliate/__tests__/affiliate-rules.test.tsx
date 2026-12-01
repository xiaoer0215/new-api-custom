import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { AffiliateRules } from '../affiliate-rules'

it('explains settlement timing, withdrawal review, and refund commission behavior', () => {
  render(<AffiliateRules first={10} repeat={5} holdDays={7} />)

  expect(
    screen.getByText(
      'Each friend’s first eligible paid recharge earns 10%; subsequent recharges earn 5%.'
    )
  ).toBeVisible()
  expect(
    screen.getByText(
      'New eligible commissions are held for 7 days. Held earnings cannot be withdrawn or transferred. Each record shows its release date.'
    )
  ).toBeVisible()
  expect(
    screen.getByText(
      'Submitting a withdrawal deducts the requested amount from available earnings while it awaits review. Rejected requests return that amount. Approval alone does not mean payment is complete; no fixed review or payment time is guaranteed.'
    )
  ).toBeVisible()
  expect(
    screen.getByText(
      'A withdrawal to balance is credited only when marked Completed. A direct transfer to balance, when enabled, takes effect after a successful transfer and is separate from a withdrawal request.'
    )
  ).toBeVisible()
  expect(
    screen.getByText(
      'A recorded full or partial recharge refund reverses the corresponding commission using the original order and commission rate. Held earnings are reduced first; already released earnings are deducted from available earnings.'
    )
  ).toBeVisible()
  expect(
    screen.getByText(/If available earnings do not cover a reversal/)
  ).toBeVisible()
})

it('uses the configured zero-day hold and preserves existing release dates', () => {
  render(<AffiliateRules holdDays={0} />)
  expect(
    screen.getByText(
      'The current hold period is 0 days. New eligible commissions are available immediately; existing commissions keep their original release dates.'
    )
  ).toBeVisible()
  expect(
    screen.queryByText(/New eligible commissions are held for/)
  ).not.toBeInTheDocument()
})
