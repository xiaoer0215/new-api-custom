import { expect, it } from 'vitest'

import { MEMBER_UPGRADE_PAGE_CLASS } from '../layout'

it('uses a centered desktop maximum while keeping the page fluid on mobile', () => {
  expect(MEMBER_UPGRADE_PAGE_CLASS.split(' ')).toEqual([
    'mx-auto',
    'w-full',
    'min-w-0',
    'max-w-[1200px]',
  ])
})
