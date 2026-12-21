export interface ApiResponse<T = unknown> {
  success: boolean
  message?: string
  data?: T
}

export interface BucketStat {
  index: number
  total_count?: number
  success_rate: number
  status: string
}

export interface ChannelMonitorSummary {
  channel_count: number
  enabled_count: number
  success_count: number
  error_count: number
  total_count: number
  success_rate: number
  failed_channel_count: number
  slow_channel_count: number
  today_count: number
  today_quota: number
  slow_threshold_seconds: number
  failure_threshold: number
  window: string
  updated_at: number
}

export interface ChannelMonitorChannelStats {
  channel_id: number
  channel_name: string
  channel_type: number
  channel_status: number
  base_url: string
  group: string
  models: string
  tag: string
  success_count: number
  error_count: number
  total_count: number
  success_rate: number
  avg_use_time: number
  today_count: number
  today_quota: number
  used_quota: number
  response_time: number
  test_time: number
  last_seen_at: number
  last_request_at?: number
  last_error_at: number
  last_error: string
  status: string
  failed_model_count: number
  error_models: string[]
  recent_success_count: number
  recent_error_count: number
  recent_total_count: number
  recent_success_rate: number
  trend: BucketStat[]
  config_priority: number
  effective_priority: number
  priority_penalty: number
  price_priority_boost: number
  pricing_model: string
  cost_mode: string
  upstream_cost_source: string
  model_ratio: number
  group_ratio: number
  effective_cost: number
  main_flow: boolean
  flow_role: string
  dispatch_mode: string
  dispatch_mode_label: string
  /** Models currently blocked by the upstream error circuit. */
  paused_models?: string[]
  traffic_share: number
  dispatch_reason: string
  dispatch_score: number
  dispatch_block_rule: string
  dispatch_block_code: number
  dispatch_block_keywords: string[]
  dispatch_success_rate: number
  dispatch_avg_use_time_ms: number
  recovery_success_count: number
  recovery_error_count: number
  recovery_total_count: number
  recovery_success_rate: number
  recovery_avg_use_time_ms: number
  manual_fuse_until: number
  manual_fused: boolean
  health_state: string
  consecutive_failures: number
  consecutive_empty_responses: number
  consecutive_successes: number
  last_success_at: number
  health_score?: number
  penalty?: number
}

export interface ChannelMonitorGroupChannel {
  channel_id: number
  channel_name: string
  channel_status: number
  status: string
  success_rate: number
  total_count: number
  error_count: number
  effective_priority: number
}

export interface ChannelMonitorGroupStats {
  group: string
  group_ratio: number
  channel_count: number
  enabled_count: number
  green_count: number
  orange_count: number
  red_count: number
  success_count: number
  error_count: number
  total_count: number
  success_rate: number
  failed_model_count: number
  avg_use_time: number
  channels: ChannelMonitorGroupChannel[]
}

export interface ChannelMonitorFailedModel {
  channel_id: number
  channel_name: string
  channel_type: number
  channel_status: number
  base_url: string
  model_name: string
  ability_enabled: boolean
  success_count: number
  error_count: number
  total_count: number
  success_rate: number
  avg_use_time: number
  last_error_at: number
  last_error: string
  status: string
}

export interface ChannelMonitorFailedChannel {
  channel_id: number
  channel_name: string
  channel_type: number
  channel_status: number
  base_url: string
  success_count: number
  error_count: number
  total_count: number
  success_rate: number
  avg_use_time: number
  failed_model_count: number
  error_models: string[]
  last_error_at: number
  last_error: string
  status: string
  dispatch_mode?: string
}

export interface ChannelDynamicPriorityStat extends ChannelMonitorChannelStats {
  failure_rate: number
  failure_stats_matured: boolean
  immediate_failure: boolean
}

export interface ChannelMonitorErrorReasonStat {
  reason: string
  count: number
  channel_id: number
  channel_name: string
  model_name: string
  last_at: number
  sample: string
}

export interface ChannelMonitorStatus {
  summary: ChannelMonitorSummary
  channels: ChannelMonitorChannelStats[]
  groups: ChannelMonitorGroupStats[]
  failed_channels: ChannelMonitorFailedChannel[]
  failed_models: ChannelMonitorFailedModel[]
  dynamic_priority: ChannelDynamicPriorityStat[]
  error_reasons: ChannelMonitorErrorReasonStat[]
  window: string
  updated_at: number
}

export interface UpstreamErrorMatchRule {
  id: string
  name: string
  enabled: boolean
  status_codes: number[]
  keywords: string[]
  return_status: number
  return_message: string
  disable_channel: boolean
}

export interface ChannelMonitorSettings {
  priority_strategy: string
  dynamic_priority_enabled: boolean
  dynamic_priority_window_minutes: number
  dynamic_priority_reset_at: number
  dynamic_priority_channel_reset_at: Record<string, number>
  dynamic_priority_failure_threshold: number
  dynamic_priority_max_penalty: number
  dynamic_priority_min_samples: number
  dynamic_priority_min_errors: number
  price_priority_enabled: boolean
  price_priority_max_boost: number
  slow_threshold_seconds: number
  failure_threshold: number
  high_balance_usd: number
  main_flow_enabled: boolean
  main_flow_channel_ids: number[]
  secondary_flow_channel_ids: number[]
  main_flow_healthy_share: number
  main_flow_degraded_share: number
  main_flow_critical_share: number
  main_flow_success_threshold: number
  main_flow_critical_threshold: number
  main_flow_slow_response_ms: number
  main_flow_slow_level1_ms: number
  main_flow_slow_level2_ms: number
  main_flow_slow_level3_ms: number
  main_flow_slow_level4_ms: number
  main_flow_slow_block_ms: number
  balance_insufficient_block_enabled: boolean
  balance_insufficient_keywords: string[]
  balance_403_failure_threshold: number
  balance_403_failure_window_seconds: number
  balance_403_fast_probe_limit: number
  rate_limit_429_temporary_block_enabled: boolean
  upstream_error_match_rules: UpstreamErrorMatchRule[]
  latency_exempt_models: string[]
  manual_fuse_channel_until: Record<string, number>
}

export interface UserMonitorUser {
  id: number
  username: string
  display_name: string
  email: string
  group: string
  quota: number
  used_quota: number
  status: number
  last_consume_at: number
}

export interface UserMonitorSummary {
  total_quota: number
  high_balance_count: number
  inactive_15_count: number
  inactive_30_count: number
  user_count: number
  high_balance_quota: number
}

export interface UserMonitorStatus {
  summary: UserMonitorSummary
  all_users: UserMonitorUser[]
  high_balance: UserMonitorUser[]
  inactive_15_days: UserMonitorUser[]
  inactive_30_days: UserMonitorUser[]
  updated_at: number
}
