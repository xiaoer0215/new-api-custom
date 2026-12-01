import { expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { auditRequest, getAuditEvents } from '../api'

it('encodes audit filters and preserves the module boundary', async () => {
  const request = vi.spyOn(api, 'request').mockResolvedValue({
    data: { success: true, data: { items: [], total: 0 } },
  })
  await getAuditEvents(
    'prompt-audit',
    { model: 'a/b?x=1', group: 'vip&admin' },
    2
  )
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      url: '/api/admin/prompt-audit/events?model=a%2Fb%3Fx%3D1&group=vip%26admin&p=2&page_size=20',
      method: 'get',
    })
  )
})
it('forwards single-use verification for manual unban', async () => {
  const request = vi
    .spyOn(api, 'request')
    .mockResolvedValue({ data: { success: true } })
  await auditRequest(
    'risk-control',
    'users/1/unban',
    'post',
    undefined,
    'one-use-proof'
  )
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      headers: { 'X-Security-Proof': 'one-use-proof' },
      singleUseAuthorization: true,
    })
  )
})
it('keeps filter deletion behind a server-signed preview token', async () => {
  const request = vi.spyOn(api, 'request').mockResolvedValue({
    data: {
      success: true,
      data: { count: 3, token: 'signed-preview', expires_at: 4102444800 },
    },
  })
  await auditRequest('prompt-audit', 'events/preview-delete', 'post', {
    filters: { decision: 'critical' },
  })
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      url: '/api/admin/prompt-audit/events/preview-delete',
      method: 'post',
      data: { filters: { decision: 'critical' } },
    })
  )
  request.mockResolvedValue({ data: { success: true, data: 3 } })
  await auditRequest('prompt-audit', 'events/filter-delete', 'post', {
    token: 'signed-preview',
  })
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      url: '/api/admin/prompt-audit/events/filter-delete',
      method: 'post',
      data: { token: 'signed-preview' },
    })
  )
})
