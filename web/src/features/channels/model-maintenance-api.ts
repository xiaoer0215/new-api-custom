import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { ChannelModelIssue } from './api'

export type ModelChannelChange = {
  channel_id: number
  name: string
  type: number
  status: number
  groups: string[]
  before_count: number
  after_count: number
  added: string[]
  removed: string[]
  clear_test_model: boolean
  mapping_adds: Record<string, string>
  routing_added: number
}
export type ModelRouteImpact = {
  model: string
  group: string
  before: number
  after: number
}
export type ModelOfflinePreview = {
  revision: string
  models: string[]
  changes: ModelChannelChange[]
  routes: ModelRouteImpact[]
  retained_aliases: {
    channel_id: number
    channel_name: string
    alias: string
    target: string
  }[]
  invalid_mapping_channels: number[]
  enabled_channels: number
  disabled_channels: number
  empty_channels: number
  cleared_test_models: number
  stale_routing_rows: number
}
export type ModelBatchRequest = {
  mode: 'add' | 'move'
  models: string[]
  source_channel_ids: number[]
  target_channel_ids: number[]
  target_groups?: Record<number, string[]>
  release_blocks: boolean
  allow_route_loss?: boolean
  revision?: string
}
export type ModelBatchPreview = {
  revision: string
  mode: string
  models: string[]
  source_channel_ids: number[]
  target_channel_ids: number[]
  target_groups?: Record<number, string[]>
  release_blocks: boolean
  changes: ModelChannelChange[]
  routes: ModelRouteImpact[]
  conflicts: { channel_id: number; model: string; kind: string }[]
  blocked_models: string[]
  added_entries: number
  removed_entries: number
  routing_added: number
}
export type ModelQueueItem = ChannelModelIssue & {
  id: string
  severity: 'high' | 'warning'
  review: {
    id: string
    status: 'pending' | 'ignored'
    note: string
    actor_id: number
    updated_at: number
  }
}
export type ModelQueue = {
  items: ModelQueueItem[]
  pending: number
  ignored: number
  checked_at: number
}
const config = {
  skipBusinessError: true,
  skipErrorHandler: true,
  disableDuplicate: true,
}

export async function previewModelOffline(
  models: string[]
): Promise<ModelOfflinePreview> {
  const response = await api.post(
    '/api/channel/models/offline/preview',
    { models },
    config
  )
  return requireServerSuccess(response.data).data
}
export async function previewModelBatch(
  request: ModelBatchRequest
): Promise<ModelBatchPreview> {
  const response = await api.post(
    '/api/channel/models/batch/preview',
    request,
    config
  )
  return requireServerSuccess(response.data).data
}
export async function applyModelBatch(
  request: ModelBatchRequest
): Promise<ModelBatchPreview> {
  const response = await api.post(
    '/api/channel/models/batch/apply',
    request,
    config
  )
  return requireServerSuccess(response.data).data
}
export async function getModelIssueQueue(): Promise<ModelQueue> {
  const response = await api.get('/api/channel/models/queue', config)
  return requireServerSuccess(response.data).data
}
export async function reviewModelIssues(request: {
  ids: string[]
  status: 'pending' | 'ignored'
  note: string
}): Promise<{ count: number }> {
  const response = await api.post(
    '/api/channel/models/queue/review',
    request,
    config
  )
  return requireServerSuccess(response.data).data
}
