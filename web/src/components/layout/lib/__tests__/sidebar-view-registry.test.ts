import { describe, expect, it } from 'vitest'

import { resolveSidebarView } from '../sidebar-view-registry'

describe('sidebar view registry', () => {
  it('opens the operations workspace on each dedicated operations route', () => {
    for (const pathname of [
      '/admin/ops-center',
      '/admin/upstream-monitor',
      '/admin/cost-margin',
      '/admin/account-ops',
      '/admin/channel-operations',
      '/channels',
      '/console/channel_monitor',
    ]) {
      expect(resolveSidebarView(pathname)?.id).toBe('operations')
    }
  })

  it('keeps unrelated admin routes in the root sidebar', () => {
    expect(resolveSidebarView('/admin/risk-control')?.id).toBe('security-audit')
    expect(resolveSidebarView('/admin/ip-risk')?.id).toBe('security-audit')
    expect(resolveSidebarView('/users')).toBeNull()
  })
})
