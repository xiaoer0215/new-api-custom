import { describe, expect, it } from 'vitest'

import type { NavGroup } from '../../types'
import { arrangeSidebarItems } from '../sidebar-sections'

describe('sidebar workspace arrangement', () => {
  it('keeps channel operations in the admin console links', () => {
    const sections = arrangeSidebarItems([
      {
        id: 'admin',
        title: 'Admin',
        items: [
          {
            title: 'Channel operations',
            url: '/admin/channel-operations',
            requiredRole: 10,
          },
        ],
      },
    ])

    expect(sections.admin.map((item) => item.url)).toEqual([
      '/admin/channel-operations',
    ])
  })

  it('pins dashboards, nests creation and service tools, and moves admin routes to their own entry', () => {
    const groups: NavGroup[] = [
      {
        id: 'chat',
        title: 'Chat',
        items: [
          { title: 'Draw', url: '/drawing' },
          { title: 'Chat', type: 'chat-presets' },
          { title: 'Playground', url: '/playground' },
        ],
      },
      {
        id: 'general',
        title: 'General',
        items: [
          { title: 'Keys', url: '/keys' },
          { title: 'Dashboard', url: '/dashboard/models' },
          { title: 'Overview', url: '/dashboard/overview' },
          { title: 'Tickets', url: '/ticket', badge: '3' },
          { title: 'Group quality', url: '/group-quality' },
          {
            title: 'Tasks',
            url: '/usage-logs/task',
            activeUrls: ['/usage-logs/drawing'],
          },
          { title: 'Status', url: '/status-board', external: true },
        ],
      },
      {
        id: 'personal',
        title: 'Personal',
        items: [{ title: 'Wallet', url: '/wallet' }],
      },
      {
        id: 'admin',
        title: 'Admin',
        items: [{ title: 'Users', url: '/users', requiredRole: 10 }],
      },
    ]
    const sections = arrangeSidebarItems(groups)
    expect(sections.overview.map((item) => item.url)).toEqual([
      '/dashboard/overview',
      '/dashboard/models',
    ])
    expect(sections.build.map((item) => item.url ?? item.type)).toEqual([
      '/playground',
      'chat-presets',
      '/drawing',
      '/keys',
    ])
    expect(sections.monitor.map((item) => item.url)).toEqual([
      '/status-board',
      '/group-quality',
      '/usage-logs/task',
      '/ticket',
    ])
    expect(sections.monitor[0].external).toBe(true)
    expect(sections.monitor[2].activeUrls).toEqual(['/usage-logs/drawing'])
    expect(sections.monitor[3].badge).toBe('3')
    expect(sections.admin).toEqual(groups[3].items)
    expect(groups[1].items[0].title).toBe('Keys')
  })

  it('does not reintroduce hidden routes or admin links and retains custom permitted entries', () => {
    const result = arrangeSidebarItems([
      {
        id: 'general',
        title: 'General',
        items: [{ title: 'Custom', url: '/custom-service' }],
      },
    ])
    expect(result.overview).toEqual([])
    expect(result.build).toEqual([])
    expect(result.account).toEqual([])
    expect(result.admin).toEqual([])
    expect(result.monitor).toEqual([
      { title: 'Custom', url: '/custom-service' },
    ])
  })
})
