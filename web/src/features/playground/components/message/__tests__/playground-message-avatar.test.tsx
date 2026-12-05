import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import { PlaygroundMessageAvatar } from '../playground-message-avatar'

it('keeps the sender identifiable while the account image is unavailable', () => {
  render(<PlaygroundMessageAvatar role='user' username='Lin' />)
  expect(
    within(screen.getByRole('img', { name: 'Lin' })).getByText('L')
  ).toBeVisible()
})

it('distinguishes model replies from system messages without profile images', () => {
  const view = render(<PlaygroundMessageAvatar role='assistant' />)
  expect(screen.getByRole('img', { name: 'Model' })).toBeVisible()
  view.rerender(<PlaygroundMessageAvatar role='system' />)
  expect(screen.getByRole('img', { name: 'System' })).toBeVisible()
})
