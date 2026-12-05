import { api } from '@/lib/api'

import type {
  ApiResponse,
  ChannelMonitorSettings,
  ChannelMonitorStatus,
  UserMonitorStatus,
} from './types'

export type ChannelMonitorParams = {
  window?: string
  keyword?: string
  group?: string
  model?: string
  only_abnormal?: boolean
  slow_threshold?: number
  failure_threshold?: number
}

export async function qualityData<T>(url: string): Promise<T> {
  const { data } = await api.get(`/api/channel/quality/${url}`)
  if (!data.success) throw new Error(data.message)
  return data.data
}

export type ChannelTestResult = {
  model?: string
  test_model_switched?: boolean
  time?: number
  error_code?: string
}

export type ChannelTestTask = {
  task_id: string
  status: 'pending' | 'running' | 'succeeded' | 'failed'
  state?: {
    total?: number
    processed?: number
    progress?: number
  }
  result?: {
    tested?: number
    succeeded?: number
    failed?: number
    disabled?: number
    enabled?: number
  }
  error?: string
}

export type RecoverBlockedChannelsResult = {
  tested: number
  recovered: number
  failed: number
  skipped: number
  items?: Array<{
    channel_id: number
    channel_name: string
    dispatch_mode: string
    recovered: boolean
    error?: string
  }>
}

export async function getChannelMonitorStatus(
  params: ChannelMonitorParams
): Promise<ApiResponse<ChannelMonitorStatus>> {
  const res = await api.get('/api/channel_monitor/status', { params })
  return res.data
}

export async function getChannelMonitorSettings(): Promise<
  ApiResponse<ChannelMonitorSettings>
> {
  const res = await api.get('/api/channel_monitor/settings')
  return res.data
}

export async function saveChannelMonitorSettings(
  payload: ChannelMonitorSettings
): Promise<ApiResponse<ChannelMonitorSettings>> {
  const res = await api.put('/api/channel_monitor/settings', payload)
  return res.data
}

export async function resetChannelMonitorSettings(): Promise<
  ApiResponse<ChannelMonitorSettings>
> {
  const res = await api.post('/api/channel_monitor/settings/reset')
  return res.data
}

export async function getChannelMonitorUsers(params: {
  limit?: number
  high_balance_usd?: number
}): Promise<ApiResponse<UserMonitorStatus>> {
  const res = await api.get('/api/channel_monitor/users', { params })
  return res.data
}

export async function testAllChannelMonitorChannels(): Promise<
  ApiResponse<ChannelTestTask>
> {
  const res = await api.post('/api/channel_monitor/test_all')
  return res.data
}

export async function recoverBlockedChannelMonitorChannels(payload: {
  window: string
  slow_threshold?: number
  failure_threshold?: number
  channel_ids?: number[]
}): Promise<ApiResponse<RecoverBlockedChannelsResult>> {
  const res = await api.post('/api/channel_monitor/recover_blocked', payload)
  return res.data
}

export async function getChannelTestTask(
  taskId: string
): Promise<ApiResponse<ChannelTestTask>> {
  const res = await api.get(`/api/system-task/${taskId}`)
  return res.data
}

export async function testChannelMonitorChannel(
  channelId: number
): Promise<ApiResponse<ChannelTestResult>> {
  const res = await api.get(`/api/channel/test/${channelId}`, {
    params: { stream: true },
  })
  return res.data
}

export async function disableFailedChannelModels(payload: {
  window: string
  slow_threshold?: number
  failure_threshold?: number
  channel_ids?: number[]
  dry_run?: boolean
}): Promise<ApiResponse> {
  const res = await api.post(
    '/api/channel_monitor/disable_failed_models',
    payload
  )
  return res.data
}

export async function setChannelModelStatus(payload: {
  channel_id: number
  model_name: string
  enabled: boolean
}): Promise<ApiResponse> {
  const res = await api.post('/api/channel_monitor/model_status', payload)
  return res.data
}

export async function updateChannelPriority(payload: {
  channel_id: number
  priority: number
}): Promise<ApiResponse> {
  const res = await api.post('/api/channel_monitor/priority', payload)
  return res.data
}

export async function updateChannelName(payload: {
  channel_id: number
  name: string
}): Promise<ApiResponse> {
  const res = await api.post('/api/channel_monitor/channel_name', payload)
  return res.data
}

export async function resetChannelPriorityCache(payload: {
  channel_id: number
  restore_auto_blocked?: boolean
}): Promise<ApiResponse> {
  const res = await api.post(
    '/api/channel_monitor/priority/cache/reset',
    payload
  )
  return res.data
}

export async function fuseChannel(payload: {
  channel_id: number
  minutes: number
}): Promise<ApiResponse> {
  const res = await api.post('/api/channel_monitor/fuse', payload)
  return res.data
}

export async function updateUpstreamRatio(payload: {
  channel_id: number
  model_name?: string
  ratio: number
}): Promise<ApiResponse> {
  const res = await api.post('/api/channel_monitor/upstream_ratio', payload)
  return res.data
}

export async function updateUpstreamRatios(payload: {
  channel_id: number
  ratios: Record<string, number>
}): Promise<ApiResponse> {
  const res = await api.post('/api/channel_monitor/upstream_ratios', payload)
  return res.data
}

export async function fetchUpstreamRatios(): Promise<ApiResponse> {
  const res = await api.post('/api/channel_monitor/ratio_sync/fetch')
  return res.data
}
