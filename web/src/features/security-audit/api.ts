import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { AuditConfig, AuditEvent, AuditModule, AuditNode } from './types'

export async function auditRequest<T>(
  module: AuditModule,
  path: string,
  method: 'get' | 'put' | 'post' | 'delete' = 'get',
  data?: unknown,
  proofToken?: string
): Promise<T> {
  const response = await api.request({
    url: `/api/admin/${module}/${path}`,
    method,
    data,
    ...(proofToken
      ? {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        }
      : {}),
  })
  requireServerSuccess(response.data)
  return response.data.data as T
}
export const getAuditConfig = (module: AuditModule) =>
  auditRequest<AuditConfig>(module, 'config')
export const saveAuditConfig = (module: AuditModule, config: AuditConfig) =>
  auditRequest<AuditConfig>(module, 'config', 'put', config)
export const probeAuditNode = (
  module: AuditModule,
  endpoint: AuditNode,
  engine: string
) =>
  auditRequest<{ decision: string; latency_ms: number }>(
    module,
    'endpoints/probe',
    'post',
    { endpoint, engine }
  )
export const getAuditEvents = (
  module: AuditModule,
  filters: Record<string, string>,
  page: number,
  pageSize = 20
) => {
  const params = new URLSearchParams({
    ...filters,
    p: String(page),
    page_size: String(pageSize),
  })
  return auditRequest<{ items: AuditEvent[]; total: number }>(
    module,
    `events?${params.toString()}`
  )
}
