export type AuditModule = 'risk-control' | 'prompt-audit'
export interface AuditNode {
  id: string
  name: string
  base_url: string
  model: string
  token?: string
  has_token: boolean
  token_status: string
  clear_token?: boolean
  enabled: boolean
  timeout_ms: number
  input_limit: number
  proxy: string
}
export interface AuditConfig {
  enabled: boolean
  mode: string
  engine: string
  blocking_latest_turn_only: boolean
  store_pass_events: boolean
  all_groups: boolean
  groups: string[]
  allow_user_ids: number[]
  model_filter: string
  models: string[]
  model_groups: string[]
  violation_extra_amount: number
  worker_count: number
  queue_capacity: number
  retry_count: number
  sample_rate: number
  hit_retention_days: number
  pass_retention_days: number
  scanners: string[]
  thresholds: Record<string, number>
  blocked_keywords: string[]
  keyword_blocking_mode: string
  pre_hash_check_enabled: boolean
  block_status: number
  block_message: string
  auto_ban_enabled: boolean
  ban_threshold: number
  violation_window_hours: number
  email_on_hit: boolean
  email_admin_on_hit: boolean
  cyber_policy_exclude_from_ban_count: boolean
  endpoints: AuditNode[]
  config_version: number
}
export interface AuditEvent {
  id: number
  request_id: string
  user_id: number
  username: string
  api_key_id: number
  api_key_name: string
  group: string
  endpoint: string
  model: string
  mode: string
  decision: string
  risk_level: string
  action: string
  prompt_hash: string
  prompt_full?: string
  preview: string
  result: string
  error_code: string
  node_id: string
  config_version: number
  latency_ms: number
  violation_count: number
  auto_banned: boolean
  email_sent: boolean
  created_at: number
}
export const PROMPT_SCANNERS = [
  'violent',
  'non_violent_illegal_acts',
  'sexual_content_or_sexual_acts',
  'pii',
  'suicide_and_self_harm',
  'unethical_acts',
  'politically_sensitive_topics',
  'copyright_violation',
  'jailbreak',
] as const
export const SCANNER_LABELS: Record<string, string> = {
  violent: 'Violence',
  non_violent_illegal_acts: 'Nonviolent illegal acts',
  sexual_content_or_sexual_acts: 'Sexual content',
  pii: 'Personal information',
  suicide_and_self_harm: 'Suicide and self harm',
  unethical_acts: 'Unethical acts',
  politically_sensitive_topics: 'Politically sensitive topics',
  copyright_violation: 'Copyright violation',
  jailbreak: 'Prompt injection and jailbreak',
}
export const MODERATION_CATEGORIES = [
  'harassment',
  'harassment/threatening',
  'hate',
  'hate/threatening',
  'illicit',
  'illicit/violent',
  'self-harm',
  'self-harm/intent',
  'self-harm/instructions',
  'sexual',
  'sexual/minors',
  'violence',
  'violence/graphic',
] as const
export const CATEGORY_LABELS: Record<string, string> = {
  harassment: 'Harassment',
  'harassment/threatening': 'Threatening harassment',
  hate: 'Hate speech',
  'hate/threatening': 'Threatening hate speech',
  illicit: 'Illegal activities',
  'illicit/violent': 'Violent illegal activities',
  'self-harm': 'Self harm',
  'self-harm/intent': 'Self harm intent',
  'self-harm/instructions': 'Self harm instructions',
  sexual: 'Sexual content',
  'sexual/minors': 'Sexual content involving minors',
  violence: 'Violence',
  'violence/graphic': 'Graphic violence',
}
export const MODE_LABELS: Record<string, string> = {
  off: 'Disabled',
  observe: 'Observe only',
  pre_block: 'Block before forwarding',
  async_audit: 'Asynchronous audit',
  blocking: 'Blocking audit',
  all: 'All models',
  include: 'Selected models only',
  exclude: 'Exclude selected models',
  keyword_only: 'Keywords only',
  keyword_and_api: 'Keywords and audit API',
  api_only: 'Audit API only',
  pass: 'Passed',
  flag: 'Flagged',
  critical: 'Blocked',
  error: 'Audit failed',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  unknown: 'Unknown',
  configured: 'API key configured',
  missing: 'No API key',
  invalid: 'API key unavailable',
}
