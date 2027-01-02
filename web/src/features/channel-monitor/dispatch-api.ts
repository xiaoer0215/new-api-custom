import { z } from 'zod'

import { api } from '@/lib/api'

import type { ApiResponse, ChannelMonitorSettings } from './types'

export function validFlowSettings(value: ChannelMonitorSettings) {
  return [
    [value.main_flow_healthy_share, 85],
    [value.main_flow_degraded_share, 100],
    [value.main_flow_critical_share, 1],
  ].every(
    ([share, max]) => Number.isInteger(share) && share >= 0 && share <= max
  )
}

const boundedInt = (max: number, min = 0) => z.number().int().min(min).max(max)
const limits = z.object({
  concurrency: boundedInt(1_000_000),
  rpm: boundedInt(100_000_000),
  tpm: boundedInt(2_000_000_000),
})
export const channelLimitSchema = limits.extend({
  pool: z.string(),
  auto_pool: z.boolean().default(false),
  max_rate: z.number().min(0).max(1_000_000),
  price_basis: z.enum(['sale', 'margin']).optional(),
  min_margin: z.number().min(0).max(100).optional(),
  price_block: z.boolean(),
  auto_resume: z.boolean(),
})
const groupStrategy = z.enum(['cost', 'stability', 'value'])
const groupTuning = z.object({
  latency_multiple: z.number().min(1).max(100),
  min_success: z.number().min(0).max(100),
  price_tolerance: z.number().min(0).max(100),
  weights: z
    .object({
      success: boundedInt(100),
      quality: boundedInt(100).optional().default(0),
      capacity: boundedInt(100),
      first_byte: boundedInt(100),
      throughput: boundedInt(100),
      completion: boundedInt(100),
      cache: boundedInt(100),
      queue: boundedInt(100),
      cost: boundedInt(100),
      balance: boundedInt(100),
    })
    .refine((w) => Object.values(w).reduce((a, b) => a + b, 0) === 100),
})
export type DispatchGroupTuning = z.infer<typeof groupTuning>

export const policySchema = z
  .object({
    enabled: z.boolean(),
    priority_enabled: z.boolean(),
    capacity_enabled: z.boolean(),
    load_enabled: z.boolean(),
    sticky_key_enabled: z.boolean(),
    pool_enabled: z.boolean(),
    auto_pool_enabled: z.boolean().default(true),
    queue_enabled: z.boolean(),
    recovery_enabled: z.boolean(),
    price_enabled: z.boolean(),
    rejections_enabled: z.boolean(),
    trace_enabled: z.boolean(),
    queue_size: boundedInt(1000),
    wait_ms: boundedInt(30000),
    recovery_success: boundedInt(1000, 1),
    cooldown_seconds: boundedInt(86400, 1),
    overflow_percent: boundedInt(100, 1),
    groups: z.array(z.string()),
    group_strategies: z.record(z.string(), groupStrategy).default({}),
    group_tuning: z.record(z.string(), groupTuning).optional(),
    channels: z.record(z.string(), channelLimitSchema),
    pools: z.record(
      z.string(),
      limits.extend({ shared_wallet: z.boolean().optional() })
    ),
    auto_pools: z.record(z.string(), z.boolean()).default({}),
  })
  .refine((p) =>
    Object.values(p.channels).every(
      (c) => !c.pool || Object.hasOwn(p.pools, c.pool)
    )
  )
export type DispatchPolicy = z.infer<typeof policySchema>
export type Limit = z.infer<typeof limits>
export type ChannelLimit = z.infer<typeof channelLimitSchema>

export function sameChannelLimit(a?: ChannelLimit, b?: ChannelLimit) {
  if (!a || !b) return a === b
  return (Object.keys({ ...a, ...b }) as (keyof ChannelLimit)[]).every(
    (key) => a[key] === b[key]
  )
}
export type DispatchChannel = {
  id: number
  name: string
  group: string
  status?: number
  priority?: number
  upstream_ratio?: number
  pricing_model?: string
  traffic_blocked?: boolean
  block_reason?: string
}
export type DispatchSettings = {
  policy: DispatchPolicy
  channels: DispatchChannel[]
  groups: string[]
}

export type DispatchStatus = {
  capacity: Record<
    string,
    {
      state_available: boolean
      in_flight: number
      waiting: number
      rpm: number
      tpm: number
      effective_concurrency: number
      cooldown_until: number
      pool_in_flight: number
      pool_rpm: number
      pool_tpm: number
    }
  >
  rejections: { reason: string; count: number; last_at: number }[]
  traces: {
    at: number
    request_id: string
    node_name?: string
    group: string
    model: string
    channel_id: number
    reason: string
    action: string
    stage?: string
    http_status?: number
    queue_ms?: number
    key_slot?: number
    priority?: number
    score?: number
    weight?: number
    success_ratio?: number
    latency_ms?: number
    upstream_ratio?: number
    quality_score?: number
    pressure?: number
    completion_ratio?: number
    cache_hit_ratio?: number
    cache_hit?: boolean
    unit_cost?: number
    balance?: number
    waiting?: number
    quota?: number
    live_only?: boolean
    truncated?: boolean
  }[]
  rates: {
    channel_id: number
    rate: number | null
    threshold: number
    basis?: 'sale' | 'margin'
    calls?: number
    margin?: number
    blocked: boolean
    at: number
    alert: boolean
    status: string
  }[]
}
const endpoint = '/api/channel_monitor/dispatch'

export async function readPoolSummary(name: string) {
  const { data } = await api.get<
    ApiResponse<{
      calls: number
      tokens: number
      known_calls: number
      cost: number
      truncated: boolean
      shared_wallet: boolean
      balance: number | null
      unit: string
      members: {
        id: number
        name: string
        calls: number
        tokens: number
        amount: number | null
        unit: string
        status: string
        read_at: number
      }[]
    }>
  >(`${endpoint}/pool`, { params: { name } })
  if (!data.success || !data.data || !Array.isArray(data.data.members)) {
    throw new Error(data.message)
  }
  return data.data
}
export async function readDispatchSettings() {
  // Older gateways include administrative groups in dispatch settings.
  // Use the same authoritative selector as the stability dashboard.
  const [{ data }, { data: selectable }] = await Promise.all([
    api.get<ApiResponse<DispatchSettings>>(`${endpoint}/settings`),
    api.get<ApiResponse<string[]>>('/api/group/selectable'),
  ])
  const parsedPolicy = data.data
    ? policySchema.safeParse(data.data.policy)
    : null
  if (!data.success || !data.data || !parsedPolicy?.success) {
    throw new Error(data.message)
  }
  const names = z.array(z.string().trim().min(1)).safeParse(selectable.data)
  if (!selectable.success || !names.success) throw new Error(selectable.message)
  const { data: settings } = data
  return {
    ...settings,
    policy: parsedPolicy.data,
    groups: [...new Set(names.data)].sort((a, b) => a.localeCompare(b)),
    channels: settings.channels ?? [],
  }
}

export async function saveDispatchSettings(policy: DispatchPolicy) {
  const { data } = await api.put<ApiResponse<unknown>>(
    `${endpoint}/settings`,
    policy
  )
  if (!data.success) throw new Error(data.message)
}

export async function readDispatchStatus(requestId: string) {
  const { data } = await api.get<ApiResponse<DispatchStatus>>(
    `${endpoint}/status`,
    { params: requestId ? { request_id: requestId } : undefined }
  )
  if (!data.success || !data.data) throw new Error(data.message)
  return data.data
}

export async function readDispatchHistory(
  requestId: string,
  filter: {
    group?: string
    days?: number
    action?: 'reject'
    reason?: string
  } = {}
) {
  const params = {
    ...(requestId && { request_id: requestId }),
    ...(filter.group && { group: filter.group }),
    ...(filter.action && { action: filter.action }),
    ...(filter.days && { days: filter.days }),
    ...(filter.reason && { reason: filter.reason }),
  }
  const { data } = await api.get<
    ApiResponse<
      Pick<DispatchStatus, 'rejections' | 'traces'> & {
        trend?: { at: number; count: number }[]
      }
    >
  >(`${endpoint}/history`, {
    params: Object.keys(params).length ? params : undefined,
  })
  if (!data.success || !data.data) throw new Error(data.message)
  return data.data
}
