import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { ChannelGroups } from '../channel-groups'

it('lays out each complete group as a separate item that can wrap within the cell', () => {
  render(<ChannelGroups group='default, GTP Codex 全家桶,, default' />)
  expect(screen.getByRole('list')).toHaveClass('flex-wrap')
  const items = screen.getAllByRole('listitem')
  expect(items.map((item) => item.textContent)).toEqual([
    'default',
    'GTP Codex 全家桶',
  ])
  expect(items[1]).toHaveClass('max-w-full', 'whitespace-normal')
})
