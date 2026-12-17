import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import { PlaygroundMessageAvatar } from '../playground-message-avatar'

it('keeps the sender identifiable while the account image is unavailable', () => {
  render(<PlaygroundMessageAvatar role='user' username='Lin' />)
  expect(
    within(screen.getByRole('img', { name: 'Lin' })).getByText('L')
  ).toBeVisible()
})

it('shows the model recorded with the reply and ignores it for system messages', () => {
  const view = render(
    <PlaygroundMessageAvatar role='assistant' model='claude-opus-5-5' />
  )
  expect(screen.getByRole('img', { name: 'claude-opus-5-5' })).toBeVisible()
  view.rerender(
    <PlaygroundMessageAvatar role='system' model='claude-opus-5-5' />
  )
  expect(screen.getByRole('img', { name: 'System' })).toBeVisible()
})

it('distinguishes model replies from system messages without profile images', () => {
  const view = render(<PlaygroundMessageAvatar role='assistant' />)
  expect(screen.getByRole('img', { name: 'Model' })).toBeVisible()
  view.rerender(<PlaygroundMessageAvatar role='system' />)
  expect(screen.getByRole('img', { name: 'System' })).toBeVisible()
})
