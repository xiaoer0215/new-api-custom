import { describe, expect, it } from 'vitest'

import { checkIsActive } from '../url-utils'

describe('sidebar selection', () => {
  it.each([
    ['/console/site_message', '/console/site_message/example123?page=1'],
    ['/ticket', '/ticket/ABC001/'],
    ['/wallet', '/wallet#recharge'],
    ['/keys', '/keys/?page=2#new'],
  ])('keeps %s selected at %s', (url, href) => {
    expect(checkIsActive(href, { title: 'Link', url })).toBe(true)
  })

  it('keeps a collapsed parent selected on an alias or a detail route', () => {
    const group = {
      title: 'Tools',
      items: [
        {
          title: 'Logs',
          url: '/usage-logs/common',
          activeUrls: ['/usage-logs/audit'],
        },
        { title: 'Tickets', url: '/ticket' },
      ],
    }
    expect(checkIsActive('/usage-logs/audit?page=3', group)).toBe(true)
    expect(checkIsActive('/ticket/ABC001?view=thread', group)).toBe(true)
    expect(checkIsActive('/ticketing', group)).toBe(false)
    expect(checkIsActive('/usage-logs/other', group)).toBe(false)
  })

  it('distinguishes similar paths and links with different queries', () => {
    expect(
      checkIsActive('/console/site_message_options', {
        title: 'Inbox',
        url: '/console/site_message',
      })
    ).toBe(false)
    expect(
      checkIsActive('/chat?mode=1', { title: 'Mode 2', url: '/chat?mode=2' })
    ).toBe(false)
  })
})
