import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  TestTube2,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromQuota } from '@/lib/currency'
import { ROLE } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { AdminCache, RetryTrace } from './admin-insights'
import {
  disableFailedChannelModels,
  fetchUpstreamRatios,
  fuseChannel,
  getChannelTestTask,
  getChannelMonitorSettings,
  getChannelMonitorStatus,
  getChannelMonitorUsers,
  recoverBlockedChannelMonitorChannels,
  resetChannelMonitorSettings,
  resetChannelPriorityCache,
  saveChannelMonitorSettings,
  setChannelModelStatus,
  testAllChannelMonitorChannels,
  testChannelMonitorChannel,
  updateChannelPriority,
  updateChannelName,
} from './api'
import { ChannelGroups } from './channel-groups'
import {
  EditableChannelName,
  RenameChannelDialog,
} from './editable-channel-name'
import { useMonitorBalances } from './monitor-balance'
import {
  ChannelBalance,
  MonitorOverview,
  MonitorTrace,
} from './monitor-overview'
import { MonitorTabs } from './monitor-tabs'
import { QualityResult, useQualityResults } from './quality-result'
import type { ChannelMonitorTabKey } from './section-registry'
import type {
  ChannelMonitorChannelStats,
  ChannelMonitorSettings,
  ChannelMonitorStatus,
  UpstreamErrorMatchRule,
  UserMonitorStatus,
} from './types'
import { useChannelCache } from './use-channel-cache'

const WINDOWS = ['1h', '6h', '12h', '24h', '7d']
const MONITOR_PAGE_SIZE = 10
const pinnedActionsClass = 'bg-card sticky right-0 z-10 text-center border-l'
const STABILITY_COLUMNS = [
  { label: 'Channel name', width: 274, mobile: true },
  { label: 'ID', width: 64, mobile: true },
  { label: 'Group', width: 112, mobile: true },
  { label: 'Balance', width: 122, mobile: true },
  { label: 'Health', width: 154, mobile: true },
  { label: 'Dispatch status', width: 116, mobile: true },
  { label: '5-minute success rate', width: 152, mobile: true },
  { label: 'Window success rate', width: 152, mobile: false },
  { label: 'Average response', width: 98, mobile: false },
  { label: 'Cache hit rate', width: 96, mobile: true },
  { label: 'Quality tests', width: 210, mobile: true },
  { label: 'Stability priority', width: 128, mobile: true },
  { label: 'Flow role', width: 112, mobile: true },
  { label: 'Channel sync', width: 112, mobile: false },
  { label: 'Final priority', width: 112, mobile: true },
  { label: '5-minute requests', width: 96, mobile: true },
  { label: '5-minute failures', width: 96, mobile: true },
  { label: 'Window requests', width: 96, mobile: false },
  { label: 'Trend', width: 112, mobile: false },
  { label: 'Actions', width: 74, mobile: true },
] as const
type StabilityColumn = (typeof STABILITY_COLUMNS)[number]['label']
const HIDDEN_COLUMNS_KEY = 'channel-monitor.stability.compact-columns-v1'
const defaultHidden: StabilityColumn[] = [
  'Flow role',
  'Channel sync',
  'Final priority',
  '5-minute requests',
  '5-minute failures',
  'Window requests',
]

function loadHiddenColumns(): StabilityColumn[] {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(HIDDEN_COLUMNS_KEY) || 'null'
    )
    if (Array.isArray(saved)) {
      return STABILITY_COLUMNS.filter(
        ({ label }) => label !== 'Channel name' && saved.includes(label)
      ).map(({ label }) => label)
    }
  } catch {
    // Browser storage may be unavailable.
  }
  return defaultHidden
}
const ZH: Record<string, string> = {
  Normal: '正常',
  'No data': '无数据',
  Excellent: '优秀',
  Warning: '警告',
  'Balance insufficient throttled': '余额不足禁流',
  Abnormal: '异常',
  All: '全部',
  Passed: '已通过',
  Degraded: '已降智',
  'Cannot determine': '无法判定',
  Running: '运行中',
  'Not tested': '未测试',
  Unconfigured: '未配置',
  'Main flow': '主力流',
  'Secondary flow': '副力流',
  'Relay flow': '接力流',
  'Manual fuse': '手动熔断',
  'Auto downgrading': '自动降权',
  Recovered: '已恢复',
  'Failure rate': '失败率',
  'Current window success rate has recovered': '当前窗口成功率已恢复',
  'Operation failed': '操作失败',
  'Failed to save settings': '保存设置失败',
  'Settings saved': '设置已保存',
  'Reset monitor settings to defaults?': '确认重置监控设置为默认值？',
  'Settings reset': '设置已重置',
  'Channel Monitor': '渠道监控',
  'Stable channel board, user monitoring, failed model handling, dynamic priority and dispatch optimization.':
    '稳定性渠道看板、用户监控、失败模型处理、动态优先级和调度优化。',
  'Refresh Data': '刷新数据',
  'Test All Channels': '测试所有渠道',
  'Batch Disable Failed Models': '批量下架失败模型',
  'Disable selected': '下架已选',
  'Selected failed models': '已选失败模型',
  'Channel test started': '渠道测试已启动',
  Completed: '已完成',
  'Running channels': '运行中渠道',
  '5-minute success rate': '5分钟成功率',
  'Failed models': '失败模型',
  'Failed channels': '失败渠道',
  'Channel monitor overview': '渠道监控总览',
  Search: '搜索',
  'Channel name, ID, or model': '渠道名称、ID 或模型',
  Group: '分组',
  'All groups': '全部分组',
  Model: '模型',
  'Model name': '模型名称',
  Window: '窗口',
  'Only abnormal': '仅异常',
  Yes: '是',
  No: '否',
  'Updated at': '更新时间',
  'Total channels': '渠道总数',
  'Stability channel board': '稳定性渠道看板',
  'Group status': '分组状态',
  'User monitor board': '用户监控面板',
  'Channel dynamic priority optimization': '渠道动态优先级优化',
  'Diagnostic center': '诊断中心',
  'Dispatch control': '调度控制',
  'History trend': '历史趋势',
  'Monitor settings': '监控设置',
  'Code configuration': '代码配置',
  Health: '健康',
  'Channel name': '渠道名称',
  'Flow role': '流量角色',
  'Dispatch status': '调度状态',
  'Stability priority': '稳定性优先级',
  'Channel sync': '渠道同步',
  'Final priority': '最终优先级',
  'Window success rate': '窗口成功率',
  '5-minute requests': '5分钟请求',
  '5-minute failures': '5分钟失败',
  'Window requests': '窗口请求',
  'Average response': '平均响应',
  Trend: '趋势',
  Actions: '操作',
  Synced: '已同步',
  Syncing: '同步中',
  Test: '测试',
  Reset: '重置',
  Unfuse: '解除熔断',
  'Fuse 30m': '熔断30分钟',
  'Fuse 5m': '熔断5分钟',
  'Fuse 1h': '熔断1小时',
  'Permanent block': '永久禁流',
  'Enable dynamic priority': '启用动态优先级调整',
  'Priority min samples': '优先级最小样本数',
  'Priority min errors': '优先级错误触发次数',
  'Main flow enabled': '启用主力流',
  'Main flow healthy share': '主力流健康占比',
  'Main flow degraded share': '主力流降级占比',
  'Main flow critical share': '主力流严重异常占比',
  'Main flow success threshold': '主力流恢复成功率',
  'Main flow relay threshold': '主力流降为接力阈值',
  'Slow response level 1': '慢响应降权阈值 20 秒',
  'Slow response level 2': '慢响应降权阈值 40 秒',
  'Slow response level 3': '慢响应降权阈值 60 秒',
  'Slow response level 4': '慢响应降权阈值 70 秒',
  'Slow response block': '100 秒不分配流量',
  'Select primary channels': '选择主力流渠道',
  'Select secondary channels': '选择副力流渠道',
  'This view reads system group ratios and aggregates channel status under each group. Click View channels to sync the stability board filter.':
    '这里直接读取系统分组倍率，并汇总每个分组下的渠道状态。点击“查看渠道”会同步筛选稳定性看板。',
  'Group status overview': '分组状态总览',
  'Group ratio': '分组倍率',
  'Enabled / total': '启用/总数',
  'Success Rate': '成功率',
  'Abnormal / warning / normal': '异常/警告/正常',
  'Requests / failures': '请求/失败',
  'View channels': '查看渠道',
  'Total quota': '所有用户剩余额度',
  'High balance accounts': '高余额账户',
  '15 days inactive': '15天无消耗账户',
  '30 days inactive': '30天无消耗账户',
  'All users': '所有用户',
  'High balance': '高余额',
  'Inactive 15d': '15天无消耗',
  'Inactive 30d': '30天无消耗',
  Username: '用户名',
  Name: '名称',
  Quota: '额度',
  Used: '已用',
  'Last consume': '最后消费',
  Status: '状态',
  'Last error': '最后错误',
  Disable: '禁用',
  Enable: '启用',
  Saved: '已保存',
  Channel: '渠道',
  'Failed requests': '失败请求',
  'Configured priority': '配置优先级',
  'Dispatch mode': '调度模式',
  Recovery: '恢复',
  Event: '事件',
  'Original priority': '原优先级',
  'Current priority': '当前优先级',
  Reason: '原因',
  'Auto downgrade / recovery records': '自动降权/恢复记录',
  'Error reason aggregation': '错误原因聚合',
  Count: '次数',
  'Last at': '最后时间',
  Sample: '样本',
  'Model stability': '模型稳定性',
  'Channel health score': '渠道健康评分',
  'Health score': '健康评分',
  'Flow role dispatch': '流量角色调度',
  Enabled: '已启用',
  Disabled: '未启用',
  Diverting: '分流中',
  'Traffic share': '流量占比',
  'Dispatch score': '调度分',
  'Auto test task': '自动测试任务',
  'Page auto test': '页面自动测试',
  'Test interval': '测试间隔',
  Minutes: '分钟',
  'Last triggered': '最后触发',
  'Not triggered yet': '尚未触发',
  'Select channel': '选择渠道',
  Refresh: '刷新',
  'Last hour 5-minute trend': '最近1小时5分钟趋势',
  'Priority strategy': '优先级策略',
  'Window minutes': '窗口分钟数',
  'Slow threshold seconds': '慢渠道阈值秒数',
  'Failure threshold': '失败模型阈值',
  'High balance USD': '高余额阈值 USD',
  'Balance insufficient block': '余额不足禁流',
  'Main flow channel IDs': '主力流渠道 ID',
  'Secondary flow channel IDs': '副力流渠道 ID',
  'Latency exempt models': '延迟豁免模型',
  'Save settings': '保存设置',
  'Reset to defaults': '重置默认',
  'Fetch upstream ratios': '拉取上游倍率',
  'Upstream ratios fetched': '上游倍率已拉取',
  'Configure upstream error matching rules. When status code and keywords match, the response returned to downstream clients can be replaced, and the channel can optionally be throttled.':
    '配置上游错误匹配规则。当状态码和关键词命中时，可以替换返回给下游客户端的响应，并可选择对渠道禁流。',
  'Add rule': '添加规则',
  'Save code configuration': '保存代码配置',
  Reload: '重新加载',
  'Rule name': '规则名称',
  'Status codes': '状态码',
  'Return status': '返回状态码',
  Keywords: '关键词',
  'Return message': '返回消息',
  'Disable channel when matched': '命中后禁用渠道',
  Delete: '删除',
  'Normal dispatch': '正常调度',
  'Matched block': '命中禁流',
  'Slow divert': '慢速分流',
  'Slow divert I': '慢速降权一',
  'Slow divert II': '慢速降权二',
  'Slow divert III': '慢速降权三',
  'Slow divert IV': '慢速降权四',
  'Slow block': '慢速阻断',
  'Relay downgrade': '接力降级',
  'Heavy divert': '重度分流',
  'Secondary takeover': '副力接管',
  'Relay takeover': '接力兜底',
  'Disaster co-flow': '灾备共流',
  'Disaster probe': '灾备探测',
  'Main flow probe': '主力探测',
  'Secondary flow probe': '副力探测',
  'Relay flow probe': '接力探测',
  'Primary waiting': '主力等待',
  'Secondary waiting': '副力等待',
  'Relay waiting': '接力等待',
  Standby: '待命',
  'Standby blocked': '待命阻断',
  'No healthy standby': '无健康备用渠道',
  Excluded: '已排除',
  Dispatching: '调度中',
  'Custom upstream error': '自定义上游错误',
  'The service is temporarily unavailable. Please try again later.':
    '当前服务暂时不可用，请稍后重试',
  'Test and recover blocked': '\u6d4b\u8bd5\u6062\u590d\u7981\u6d41',
  'Blocked channel recovery completed':
    '\u7981\u6d41\u6062\u590d\u6d4b\u8bd5\u5b8c\u6210',
}
function paginateRows<T>(rows: T[], page: number): T[] {
  const safePage = Math.max(
    1,
    Math.min(page, Math.ceil(rows.length / MONITOR_PAGE_SIZE) || 1)
  )
  const start = (safePage - 1) * MONITOR_PAGE_SIZE
  return rows.slice(start, start + MONITOR_PAGE_SIZE)
}

function MonitorPagination({
  page,
  total,
  onPageChange,
}: {
  page: number
  total: number
  onPageChange: (page: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / MONITOR_PAGE_SIZE))
  if (totalPages <= 1) return null
  const safePage = Math.max(1, Math.min(page, totalPages))

  return (
    <div className='flex items-center justify-end gap-2 border-t px-4 py-3'>
      <span className='text-muted-foreground mr-1 text-sm'>
        {safePage}/{totalPages} · {total}
      </span>
      <Button
        type='button'
        size='icon-sm'
        variant='outline'
        disabled={safePage <= 1}
        onClick={() => onPageChange(safePage - 1)}
        aria-label='Previous page'
      >
        <ChevronLeft className='size-4' />
      </Button>
      <Button
        type='button'
        size='icon-sm'
        variant='outline'
        disabled={safePage >= totalPages}
        onClick={() => onPageChange(safePage + 1)}
        aria-label='Next page'
      >
        <ChevronRight className='size-4' />
      </Button>
    </div>
  )
}
const EMPTY_SETTINGS: ChannelMonitorSettings = {
  priority_strategy: 'stability',
  dynamic_priority_enabled: true,
  dynamic_priority_window_minutes: 5,
  dynamic_priority_reset_at: 0,
  dynamic_priority_channel_reset_at: {},
  dynamic_priority_failure_threshold: 0.5,
  dynamic_priority_max_penalty: 100,
  dynamic_priority_min_samples: 50,
  dynamic_priority_min_errors: 8,
  price_priority_enabled: false,
  price_priority_max_boost: 0,
  slow_threshold_seconds: 20,
  failure_threshold: 3,
  high_balance_usd: 55,
  main_flow_enabled: false,
  main_flow_channel_ids: [],
  secondary_flow_channel_ids: [],
  main_flow_healthy_share: 85,
  main_flow_degraded_share: 50,
  main_flow_critical_share: 1,
  main_flow_success_threshold: 90,
  main_flow_critical_threshold: 40,
  main_flow_slow_response_ms: 60000,
  main_flow_slow_level1_ms: 20000,
  main_flow_slow_level2_ms: 40000,
  main_flow_slow_level3_ms: 60000,
  main_flow_slow_level4_ms: 70000,
  main_flow_slow_block_ms: 100000,
  balance_insufficient_block_enabled: false,
  balance_insufficient_keywords: [],
  balance_403_failure_threshold: 3,
  balance_403_failure_window_seconds: 60,
  balance_403_fast_probe_limit: 15,
  rate_limit_429_temporary_block_enabled: false,
  upstream_error_match_rules: [],
  latency_exempt_models: [],
  manual_fuse_channel_until: {},
}

const percent = (value?: number) =>
  Math.max(0, Math.min(100, Number(value || 0)))
const isAutoDispatchBlocked = (item: ChannelMonitorChannelStats) =>
  item.dispatch_mode === 'matched_block' ||
  item.dispatch_mode === 'balance_insufficient'
const isDispatchExcluded = (item: ChannelMonitorChannelStats) =>
  item.dispatch_mode === 'excluded' ||
  isAutoDispatchBlocked(item) ||
  Number(item.config_priority ?? 0) < 0 ||
  Number(item.effective_priority ?? 0) < 0
const canPermanentlyBlock = (item: ChannelMonitorChannelStats) =>
  Number(item.config_priority ?? 0) >= 0 ||
  isAutoDispatchBlocked(item) ||
  item.dispatch_mode === 'rate_limit_429'
const channelDispatchOrder = (item: ChannelMonitorChannelStats) => {
  if (item.dispatch_mode === 'balance_insufficient') return 1
  if (
    item.dispatch_mode === 'matched_block' ||
    item.dispatch_mode === 'excluded' ||
    Number(item.config_priority ?? 0) < 0 ||
    Number(item.effective_priority ?? 0) < 0
  ) {
    return 2
  }
  if (item.channel_status !== 1) return 3
  return 0
}
const fmtTime = (value?: number) => {
  if (!value) return '-'
  const d = new Date(value * 1000)
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString()
}
const fmtMs = (item: ChannelMonitorChannelStats) => {
  const ms =
    Number(item.dispatch_avg_use_time_ms || 0) ||
    Math.round(Number(item.avg_use_time || 0) * 1000) ||
    Number(item.response_time || 0)
  return ms > 0 ? `${ms}ms` : '-'
}
const listText = (value?: string[] | number[]) =>
  Array.isArray(value) ? value.join('\n') : ''
const secondsFromMs = (value: number | undefined, fallback: number) =>
  Math.round(Number(value || fallback * 1000) / 1000)
const msFromSeconds = (value: string, fallback: number) =>
  Math.max(1, Number(value || fallback)) * 1000
const parseEditableLines = (value: string) =>
  String(value || '')
    .replaceAll('\r', '')
    .split('\n')
const parseStatusCodeList = (value: string) => [
  ...new Set(
    String(value || '')
      .split(/[,\n;\s]+/)
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 100 && n <= 599)
  ),
]
const sanitizeStatusCodeInput = (value: string) =>
  value.replaceAll(/[^\d,;\s]/g, '')

function normalizeSettings(
  value?: Partial<ChannelMonitorSettings> | null
): ChannelMonitorSettings {
  return {
    ...EMPTY_SETTINGS,
    ...value,
    main_flow_channel_ids: value?.main_flow_channel_ids || [],
    secondary_flow_channel_ids: value?.secondary_flow_channel_ids || [],
    balance_insufficient_keywords:
      value?.balance_insufficient_keywords ||
      value?.upstream_error_match_rules?.find(
        (rule) => rule.id === 'upstream-precharge-insufficient'
      )?.keywords ||
      [],
    latency_exempt_models: value?.latency_exempt_models || [],
    upstream_error_match_rules: value?.upstream_error_match_rules || [],
    manual_fuse_channel_until: value?.manual_fuse_channel_until || {},
    dynamic_priority_channel_reset_at:
      value?.dynamic_priority_channel_reset_at || {},
  }
}
function percentColor(value: number, danger?: boolean) {
  if (danger) return '#dc2626'
  if (value < 60) return '#dc2626'
  if (value < 90) return '#d97706'
  return '#16a34a'
}

function scoreColor(value: number) {
  if (value < 0) return '#334155'
  if (value < 40) return '#4f46e5'
  if (value < 70) return '#dc2626'
  if (value < 90) return '#d97706'
  return '#16a34a'
}

function RateCell({
  rate,
  total,
  errors,
}: {
  rate: number
  total: number
  errors: number
}) {
  const { t, i18n } = useTranslation()
  const value = percent(rate)
  return (
    <TableCell className='text-left'>
      <div className='flex items-center gap-2 font-medium'>
        <span
          className={cn(
            'min-w-12',
            total > 0 && value < 90 && 'text-destructive'
          )}
        >
          {total > 0 ? `${value.toFixed(1)}%` : '—'}
        </span>
        <div className='bg-muted h-1 w-12 overflow-hidden rounded-sm'>
          <div
            className={cn(
              'h-full',
              value < 90 ? 'bg-destructive' : 'bg-emerald-500'
            )}
            style={{ width: total > 0 ? `${value}%` : 0 }}
          />
        </div>
      </div>
      <div className='text-muted-foreground mt-1 text-xs'>
        {t('Requests')}{' '}
        {(total || 0).toLocaleString(toIntlLocale(i18n.language))} ·{' '}
        <span className={errors ? 'text-destructive' : ''}>
          {t('Failed')} {errors || 0}
        </span>
      </div>
    </TableCell>
  )
}
function PercentBar({
  value,
  total,
  danger,
}: {
  value?: number
  total?: number
  danger?: boolean
}) {
  if (total !== undefined && Number(total) <= 0) {
    return (
      <span className='text-muted-foreground inline-flex w-28 justify-center'>
        -
      </span>
    )
  }
  const v = percent(value)
  const color = percentColor(v, danger)
  return (
    <div
      className='relative h-4 w-28 overflow-hidden rounded-[4px] border'
      style={{ background: `${color}18`, borderColor: `${color}66` }}
    >
      <div
        className='absolute inset-y-0 left-0 rounded-[4px]'
        style={{ width: `${v}%`, background: color }}
      />
      <span
        className='relative z-10 flex h-full items-center justify-center text-[11px] font-bold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.55)]'
        style={{ color: '#fff' }}
      >
        {v.toFixed(1)}%
      </span>
    </div>
  )
}

function ScorePill({ value }: { value?: number }) {
  const n = Number(value ?? 0)
  const color = scoreColor(n)
  return (
    <Badge
      variant='outline'
      className='min-w-12 justify-center rounded-md font-extrabold'
      style={{
        color,
        background: `${color}1f`,
        borderColor: `${color}4d`,
      }}
    >
      {Number.isFinite(n) ? Math.round(n) : '-'}
    </Badge>
  )
}

function TrendBars({ item }: { item: ChannelMonitorChannelStats }) {
  const source = Array.isArray(item.trend) ? item.trend.slice(-12) : []
  const bucketByIndex = new Map(
    source.map((bar, index) => [Number(bar.index ?? index), bar])
  )
  const bars = [...Array(12).keys()].map(
    (index) =>
      bucketByIndex.get(index) || {
        index,
        total_count: 0,
        success_rate: 100,
        status: 'green',
      }
  )
  return (
    <div
      className='flex w-[108px] justify-center gap-[3px]'
      title='Last hour 5-minute trend'
    >
      {bars.map((bar, idx) => {
        const rawBar = bar as {
          total_count?: number
          success_count?: number
          error_count?: number
        }
        const fallbackTotal =
          (rawBar.success_count || 0) + (rawBar.error_count || 0)
        const total = Number(rawBar.total_count ?? fallbackTotal)
        const rate = Number(bar.success_rate ?? 100)
        let color = total === 0 ? '#e5e7eb' : '#52c41a'
        if (total > 0 && rate < 60) color = '#ff4d4f'
        else if (total > 0 && rate < 80) color = '#faad14'
        return (
          <span
            key={`${(bar as { index?: number }).index ?? idx}`}
            title={`${rate.toFixed(1)}% / ${total}`}
            className='rounded-[3px]'
            style={{ width: 6, height: 22, background: color }}
          />
        )
      })}
    </div>
  )
}

function HealthBadge({
  item,
  t,
}: {
  item: ChannelMonitorChannelStats
  t: (key: string) => string
}) {
  const total = Number(item.recent_total_count ?? item.total_count ?? 0)
  const rate =
    total > 0
      ? Number(item.recent_success_rate ?? item.success_rate ?? 0)
      : Number(item.success_rate ?? 100)
  const slowDispatch = [
    'heavy_divert',
    'relay_downgrade',
    'slow_divert',
    'slow_divert_l1',
    'slow_divert_l2',
    'slow_divert_l3',
    'slow_divert_l4',
    'slow_block',
  ].includes(item.dispatch_mode)
  const backendWarning = item.status === 'orange' && slowDispatch
  const backendFailure = item.status === 'red' && item.channel_status === 1
  let text = t('Normal')
  let className =
    'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
  if (item.dispatch_mode === 'rate_limit_429') {
    text = t('429 temporary')
    className =
      'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
  } else if (total <= 0 && !backendFailure) {
    text = t('No data')
    className =
      'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
  } else if (
    rate < 60 ||
    backendFailure ||
    item.dispatch_mode === 'manual_fuse' ||
    item.dispatch_mode === 'matched_block' ||
    item.dispatch_mode === 'balance_insufficient' ||
    item.dispatch_mode === 'slow_block'
  ) {
    text = t('Abnormal')
    className =
      'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
  } else if (rate >= 99 && !backendWarning) text = t('Excellent')
  else if (rate < 90 || backendWarning || item.status === 'orange') {
    text = t('Warning')
    className =
      'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
  }
  return (
    <Badge variant='outline' className={className}>
      {text}
    </Badge>
  )
}

function FlowRole({
  item,
  t,
}: {
  item: ChannelMonitorChannelStats
  t: (key: string) => string
}) {
  if (item.dispatch_mode === 'rate_limit_429') {
    return (
      <Badge
        variant='outline'
        className='border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
      >
        {item.dispatch_mode_label || t('429 temporary')}
      </Badge>
    )
  }
  if (item.dispatch_mode === 'matched_block') {
    return (
      <Badge
        variant='outline'
        className='border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
      >
        {item.dispatch_mode_label || t('Matched block')}
      </Badge>
    )
  }
  if (item.dispatch_mode === 'balance_insufficient') {
    return (
      <Badge
        variant='outline'
        className='border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
      >
        {item.dispatch_mode_label || t('Balance insufficient throttled')}
      </Badge>
    )
  }
  if (
    item.dispatch_mode === 'excluded' ||
    Number(item.config_priority) < 0 ||
    Number(item.effective_priority) < 0
  ) {
    return (
      <Badge
        variant='outline'
        className='border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
      >
        {item.dispatch_mode_label || t('Manual fuse')}
      </Badge>
    )
  }
  if (item.channel_status !== 1) {
    return (
      <Badge
        variant='outline'
        className='border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
      >
        {item.dispatch_mode_label || t('Manual fuse')}
      </Badge>
    )
  }
  const total = Number(item.total_count || 0)
  const score = Number(item.dispatch_score ?? item.effective_priority ?? 0)
  const coldStart = total <= 0
  const text = coldStart ? t('Cold start') : t('Health dispatch')
  let className =
    'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
  if (coldStart) {
    className =
      'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
  } else if (score >= 90) {
    className =
      'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
  }
  return (
    <Badge variant='outline' className={className}>
      {text} {coldStart ? '' : `${score.toFixed(1)}%`}
    </Badge>
  )
}

function DispatchBadge({
  item,
  t,
}: {
  item: ChannelMonitorChannelStats
  t: (key: string) => string
}) {
  const mode = item.dispatch_mode || 'normal'
  const labelMap: Record<string, string> = {
    normal: 'Normal dispatch',
    rate_limit_429: '429 temporary',
    primary: 'Main flow',
    secondary: 'Secondary flow',
    relay: 'Relay flow',
    matched_block: 'Matched block',
    balance_insufficient: 'Balance insufficient throttled',
    manual_fuse: 'Manual fuse',
    slow_divert: 'Slow divert',
    slow_divert_l1: 'Slow divert I',
    slow_divert_l2: 'Slow divert II',
    slow_divert_l3: 'Slow divert III',
    slow_divert_l4: 'Slow divert IV',
    slow_block: 'Slow block',
    diverting: 'Diverting',
    relay_downgrade: 'Relay downgrade',
    heavy_divert: 'Heavy divert',
    secondary_takeover: 'Secondary takeover',
    relay_takeover: 'Relay takeover',
    disaster_coflow: 'Disaster co-flow',
    all_recover: 'Recovery',
    all_probe: 'Disaster probe',
    primary_probe: 'Main flow probe',
    secondary_probe: 'Secondary flow probe',
    relay_probe: 'Relay flow probe',
    primary_waiting: 'Primary waiting',
    secondary_waiting: 'Secondary waiting',
    relay_waiting: 'Relay waiting',
    standby: 'Standby',
    standby_blocked: 'Standby blocked',
    no_healthy_standby: 'No healthy standby',
    excluded: 'Excluded',
  }
  const colorMap: Record<string, string> = {
    primary:
      'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    secondary:
      'border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300',
    secondary_takeover:
      'border-purple-300 bg-purple-50 text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300',
    relay:
      'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
    relay_takeover:
      'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
    standby:
      'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
  }
  const redModes = [
    'matched_block',
    'balance_insufficient',
    'manual_fuse',
    'slow_divert_l3',
    'slow_divert_l4',
    'slow_block',
    'relay_downgrade',
    'heavy_divert',
    'automatic_block',
    'manual_block',
    'empty_circuit',
  ]
  const orangeModes = [
    'disaster_coflow',
    'all_recover',
    'all_probe',
    'diverting',
    'slow_divert',
    'slow_divert_l1',
    'slow_divert_l2',
    'no_healthy_standby',
    'rate_limit_429',
    'empty_penalty',
    'empty_degraded',
    'half_open',
    'recovering',
  ]
  let className =
    colorMap[mode] ||
    'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
  if (redModes.includes(mode)) {
    className =
      'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
  } else if (orangeModes.includes(mode)) {
    className =
      'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
  }
  return (
    <Badge variant='outline' className={className}>
      {[
        'automatic_block',
        'manual_block',
        'matched_block',
        'balance_insufficient',
        'rate_limit_429',
        'empty_circuit',
        'empty_penalty',
        'empty_degraded',
        'half_open',
        'recovering',
      ].includes(mode) && item.dispatch_mode_label
        ? item.dispatch_mode_label
        : t(labelMap[mode] || 'Dispatching')}
    </Badge>
  )
}

async function ensureSuccess<T>(
  promise: Promise<{ success: boolean; message?: string; data?: T }>,
  fallback: string
) {
  const res = await promise
  if (!res.success) throw new Error(res.message || fallback)
  return res.data
}
type ChannelMonitorPageProps = {
  initialTab?: ChannelMonitorTabKey
}

export function ChannelMonitorPage({
  initialTab = 'stability',
}: ChannelMonitorPageProps = {}) {
  const { t: translate } = useTranslation()
  const t = useCallback(
    (key: string, options?: Record<string, unknown>) =>
      translate(key, { ...options, defaultValue: ZH[key] || key }),
    [translate]
  )
  const navigate = useNavigate()
  const [keyword, setKeyword] = useState('')
  const [group, setGroup] = useState('')
  const [model, setModel] = useState('')
  const [window, setWindow] = useState('24h')
  const [onlyAbnormal, setOnlyAbnormal] = useState(false)
  const [tab, setTab] = useState<ChannelMonitorTabKey>(initialTab)
  const [hiddenColumns, setHiddenColumns] = useState(loadHiddenColumns)
  const balances = useMonitorBalances()
  const admin = useAuthStore(
    (s) => (s.auth.user?.role ?? ROLE.GUEST) >= ROLE.ADMIN
  )
  const cache = useChannelCache(admin && tab === 'stability')
  const canShowColumn = (label: StabilityColumn) =>
    (label !== 'Balance' || balances.allowed) &&
    (label !== 'Cache hit rate' || admin)
  const isVisible = (label: StabilityColumn) =>
    canShowColumn(label) && !hiddenColumns.includes(label)
  const [statusFilter, setStatusFilter] = useState('All')
  const visibleColumns = STABILITY_COLUMNS.filter(
    ({ label }) =>
      isVisible(label) &&
      label !== 'ID' &&
      label !== 'Group' &&
      label !== 'Balance' &&
      (label !== 'Trend' || !isVisible('Average response')) &&
      (label !== 'Dispatch status' || !isVisible('Health'))
  )
  useEffect(() => {
    try {
      localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify(hiddenColumns))
    } catch {
      // Keep the current selection in memory when storage is unavailable.
    }
  }, [hiddenColumns])
  const quality = useQualityResults(tab === 'stability')
  const [userTab, setUserTab] = useState('all')
  const [settings, setSettings] =
    useState<ChannelMonitorSettings>(EMPTY_SETTINGS)
  const [statusCodeInputs, setStatusCodeInputs] = useState<
    Record<string, string>
  >({})
  const [settingsReady, setSettingsReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [renameTarget, editChannelName] =
    useState<ChannelMonitorChannelStats | null>(null)
  const [testingAll, setTestingAll] = useState(false)
  const [rowTesting, setRowTesting] = useState<Record<number, boolean>>({})
  const [testAllProgress, setTestAllProgress] = useState({
    processed: 0,
    total: 0,
    progress: 0,
  })
  const [autoTestEnabled, setAutoTestEnabled] = useState(false)
  const [autoTestInterval, setAutoTestInterval] = useState(10)
  const [autoTestLastRun, setAutoTestLastRun] = useState(0)
  const [historyChannelId, setHistoryChannelId] = useState(0)
  const [selectedFailedModels, setSelectedFailedModels] = useState<string[]>([])
  const [tablePages, setTablePages] = useState<Record<string, number>>({})

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  const selectMonitorTab = useCallback(
    (nextTab: ChannelMonitorTabKey) => {
      setTab(nextTab)
      const href =
        nextTab === 'stability'
          ? '/console/channel_monitor'
          : `/console/channel_monitor/${nextTab}`
      void navigate({ to: href as never })
    },
    [navigate]
  )

  const monitorQuery = useQuery({
    queryKey: [
      'channel-monitor',
      keyword,
      group,
      model,
      window,
      onlyAbnormal,
      settings.slow_threshold_seconds,
      settings.failure_threshold,
    ],
    queryFn: () =>
      getChannelMonitorStatus({
        window,
        keyword,
        group,
        model,
        only_abnormal: onlyAbnormal,
        slow_threshold: settings.slow_threshold_seconds,
        failure_threshold: settings.failure_threshold,
      }),
    refetchInterval: 30_000,
  })
  const refetchMonitor = monitorQuery.refetch
  const settingsQuery = useQuery({
    queryKey: ['channel-monitor-settings'],
    queryFn: getChannelMonitorSettings,
  })
  const usersQuery = useQuery({
    queryKey: ['channel-monitor-users', settings.high_balance_usd],
    queryFn: () =>
      getChannelMonitorUsers({
        limit: 300,
        high_balance_usd: settings.high_balance_usd,
      }),
  })

  const data = monitorQuery.data?.data as ChannelMonitorStatus | undefined
  const users = usersQuery.data?.data as UserMonitorStatus | undefined
  const channels = data?.channels || []
  const groups = data?.groups || []
  const selectedGroupChannelIds = group
    ? new Set(
        groups
          .filter((item) => item.group === group)
          .flatMap((item) => item.channels.map((channel) => channel.channel_id))
      )
    : null
  const visibleChannels = group
    ? channels.filter(
        (item) =>
          selectedGroupChannelIds?.has(item.channel_id) ||
          item.group
            .split(',')
            .map((value) => value.trim())
            .includes(group)
      )
    : channels
  const orderedChannels = [...visibleChannels].sort((a, b) => {
    const requests = Number(b.total_count || 0) - Number(a.total_count || 0)
    if (requests !== 0) return requests
    const order = channelDispatchOrder(a) - channelDispatchOrder(b)
    if (order !== 0) return order
    const traffic = Number(b.traffic_share || 0) - Number(a.traffic_share || 0)
    if (traffic !== 0) return traffic
    const priority =
      Number(b.effective_priority || 0) - Number(a.effective_priority || 0)
    if (priority !== 0) return priority
    return a.channel_id - b.channel_id
  })
  // The group selector filters channel rows, not the group overview. Keep
  // every configured, selectable group visible so selecting one group does
  // not make the remaining groups disappear from the monitor.
  const visibleGroups = groups
  const failedModels = data?.failed_models || []
  const failedChannels = data?.failed_channels || []
  const dynamicPriority = data?.dynamic_priority || []
  const errorReasons = data?.error_reasons || []
  const groupOptions = useMemo(
    () => [
      ...new Set(
        (data?.groups || []).map((item) => item.group).filter(Boolean)
      ),
    ],
    [data?.groups]
  )
  const qualityStatus = (item: ChannelMonitorChannelStats) => {
    const result = quality.data?.get(item.channel_id)
    if (!result) return quality.data ? 'Unconfigured' : 'Not tested'
    if (result.tasks.some((task) => task.lease > Date.now() / 1000)) {
      return 'Running'
    }
    if (result.tasks.some((task) => task.blocked || task.awaiting_recovery)) {
      return 'Degraded'
    }
    const latest = [...result.counts].sort((a, b) => b.latest - a.latest)[0]
    if (latest?.status === 'degraded') return 'Degraded'
    if (latest?.status === 'pass') return 'Passed'
    if (latest) return 'Cannot determine'
    return 'Not tested'
  }
  const statusFilters = [
    { label: 'All', matches: (_item: ChannelMonitorChannelStats) => true },
    ...(
      [
        'Passed',
        'Degraded',
        'Cannot determine',
        'Running',
        'Not tested',
        'Unconfigured',
      ] as const
    ).map((label) => ({
      label,
      matches: (item: ChannelMonitorChannelStats) =>
        qualityStatus(item) === label,
    })),
  ]
  const statusFilteredChannels = orderedChannels.filter(
    statusFilters.find((item) => item.label === statusFilter)?.matches ??
      statusFilters[0].matches
  )
  const historyChannel =
    visibleChannels.find((item) => item.channel_id === historyChannelId) ||
    visibleChannels[0]
  const dispatchingCount = visibleChannels.filter((item) =>
    [
      'diverting',
      'heavy_divert',
      'slow_divert',
      'slow_divert_l1',
      'slow_divert_l2',
      'slow_divert_l3',
      'slow_divert_l4',
      'relay_downgrade',
    ].includes(item.dispatch_mode || '')
  ).length
  const fusedCount = visibleChannels.filter(
    (item) => item.manual_fused || item.dispatch_mode === 'manual_fuse'
  ).length
  const autoPriorityEvents = dynamicPriority.flatMap((item) => {
    if (item.manual_fused) {
      return [
        {
          ...item,
          event_type: t('Manual fuse'),
          before: item.config_priority ?? 100,
          after: 0,
          reason: item.dispatch_reason || t('Manual fuse'),
        },
      ]
    }
    if ((item.total_count || 0) <= 0) {
      return []
    }
    if ((item.penalty || 0) > 0 || (item.effective_priority ?? 100) < 100) {
      return [
        {
          ...item,
          event_type: t('Auto downgrading'),
          before: 100,
          after: item.effective_priority ?? 0,
          reason: `${t('Failure rate')} ${(Number(item.failure_rate || 0) * 100).toFixed(1)}%`,
        },
      ]
    }
    return [
      {
        ...item,
        event_type: t('Recovered'),
        before: item.config_priority ?? 100,
        after: item.effective_priority ?? 100,
        reason: t('Current window success rate has recovered'),
      },
    ]
  })
  const healthScores = visibleChannels
    .map((item) => {
      const success = Number(item.success_rate ?? 100)
      const recent = Number(item.recent_success_rate ?? success)
      const latencyMs = Number(
        item.response_time || (item.avg_use_time ? item.avg_use_time * 1000 : 0)
      )
      const latencyPenalty = latencyMs <= 0 ? 0 : Math.min(25, latencyMs / 2000)
      const errorPenalty = Math.min(25, Number(item.error_count || 0) * 2)
      const fusePenalty = item.manual_fused ? 100 : 0
      const healthScore = Math.max(
        0,
        Math.min(
          100,
          Math.round(
            success * 0.45 +
              recent * 0.35 +
              Number(item.effective_priority || 0) * 0.2 -
              latencyPenalty -
              errorPenalty -
              fusePenalty
          )
        )
      )
      return { ...item, health_score: healthScore }
    })
    .sort((a, b) => Number(a.health_score || 0) - Number(b.health_score || 0))
  const modelStabilityRows = failedModels.map((item) => ({
    ...item,
    failure_rate: item.total_count
      ? (Number(item.error_count || 0) / Number(item.total_count || 1)) * 100
      : 0,
  }))

  const tablePage = (key: string) => tablePages[key] || 1
  const setTablePage = (key: string, page: number) => {
    setTablePages((current) => ({ ...current, [key]: page }))
  }
  const stabilityRows = paginateRows(
    statusFilteredChannels,
    tablePage('stability')
  )
  const groupRows = paginateRows(visibleGroups, tablePage('groups'))
  const failedModelRows = paginateRows(failedModels, tablePage('failed-models'))
  const failedChannelRows = paginateRows(
    failedChannels,
    tablePage('failed-channels')
  )
  const priorityRows = paginateRows(dynamicPriority, tablePage('priority'))
  const autoPriorityRows = paginateRows(
    autoPriorityEvents,
    tablePage('auto-priority')
  )
  const errorReasonRows = paginateRows(errorReasons, tablePage('error-reasons'))
  const modelStabilityPageRows = paginateRows(
    modelStabilityRows,
    tablePage('model-stability')
  )
  const healthScoreRows = paginateRows(healthScores, tablePage('health-scores'))
  const dispatchRows = paginateRows(orderedChannels, tablePage('dispatch'))

  useEffect(() => {
    setTablePages({})
  }, [keyword, group, model, window, onlyAbnormal])

  const selectedFailedModelIds = failedModels
    .filter((item) =>
      selectedFailedModels.includes(`${item.channel_id}:${item.model_name}`)
    )
    .map((item) => item.channel_id)
    .filter((id, index, values) => values.indexOf(id) === index)

  useEffect(() => {
    if (settingsReady || !settingsQuery.data?.data) return
    setSettings(normalizeSettings(settingsQuery.data.data))
    setSettingsReady(true)
  }, [settingsReady, settingsQuery.data])

  const refreshAll = async () => {
    await Promise.all([
      monitorQuery.refetch(),
      balances.refresh?.(),
      settingsQuery.refetch(),
      usersQuery.refetch(),
    ])
  }
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Operation failed'))
    } finally {
      setBusy(false)
    }
  }
  const testAllChannels = useCallback(async () => {
    if (testingAll) return
    setTestingAll(true)
    setTestAllProgress({ processed: 0, total: 0, progress: 0 })
    try {
      const started = await ensureSuccess(
        testAllChannelMonitorChannels(),
        t('Operation failed')
      )
      if (!started?.task_id) {
        throw new Error(t('The batch test task did not return a task ID'))
      }
      toast.success(t('Channel test started'))
      for (;;) {
        const task = await ensureSuccess(
          getChannelTestTask(started.task_id),
          t('Operation failed')
        )
        const state = task?.state || {}
        setTestAllProgress({
          processed: Number(state.processed || 0),
          total: Number(state.total || 0),
          progress: Number(state.progress || 0),
        })
        if (task?.status === 'succeeded') {
          const result = task.result || {}
          toast.success(
            t(
              'Channel test completed: {{succeeded}} succeeded, {{failed}} failed',
              {
                succeeded: Number(result.succeeded || 0),
                failed: Number(result.failed || 0),
              }
            )
          )
          break
        }
        if (task?.status === 'failed') {
          throw new Error(task.error || t('Test all channels failed'))
        }
        await new Promise<void>((resolve) => {
          globalThis.setTimeout(resolve, 1000)
        })
      }
      setAutoTestLastRun(Math.floor(Date.now() / 1000))
      await refetchMonitor()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Operation failed'))
    } finally {
      setTestingAll(false)
    }
  }, [refetchMonitor, t, testingAll])

  useEffect(() => {
    if (!autoTestEnabled) return
    const timer = globalThis.setInterval(
      () => {
        void testAllChannels()
      },
      Math.max(1, autoTestInterval) * 60_000
    )
    return () => globalThis.clearInterval(timer)
  }, [autoTestEnabled, autoTestInterval, testAllChannels])

  const testOneChannel = async (item: ChannelMonitorChannelStats) => {
    if (rowTesting[item.channel_id]) return
    setRowTesting((current) => ({
      ...current,
      [item.channel_id]: true,
    }))
    try {
      const result = await ensureSuccess(
        testChannelMonitorChannel(item.channel_id),
        t('Operation failed')
      )
      if (result?.test_model_switched && result.model) {
        toast.success(
          t('Channel test succeeded; test model switched to {{model}}', {
            model: result.model,
          })
        )
      } else {
        toast.success(t('Channel test succeeded'))
      }
      await monitorQuery.refetch()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Channel test failed'))
      await monitorQuery.refetch()
    } finally {
      setRowTesting((current) => ({
        ...current,
        [item.channel_id]: false,
      }))
    }
  }
  const saveSettings = () =>
    run(async () => {
      const saved = await ensureSuccess(
        saveChannelMonitorSettings(settings),
        t('Failed to save settings')
      )
      setSettings(normalizeSettings(saved || settings))
      toast.success(t('Settings saved'))
      await refreshAll()
    })
  const saveChannelName = async (channelId: number, name: string) => {
    await ensureSuccess(
      updateChannelName({ channel_id: channelId, name }),
      t('Operation failed')
    )
    toast.success(t('Channel name saved'))
    await refreshAll()
  }
  const resetChannel = (item: ChannelMonitorChannelStats) =>
    run(async () => {
      await ensureSuccess(
        resetChannelPriorityCache({
          channel_id: item.channel_id,
          restore_auto_blocked: true,
        }),
        t('Operation failed')
      )
      toast.success(t('Channel reset and dispatch restored'))
      await refreshAll()
    })
  const setPermanentBlock = (item: ChannelMonitorChannelStats) =>
    run(async () => {
      await ensureSuccess(
        updateChannelPriority({ channel_id: item.channel_id, priority: -1 }),
        t('Operation failed')
      )
      const next = {
        ...settings,
        main_flow_channel_ids: (settings.main_flow_channel_ids || [])
          .map(Number)
          .filter((id) => id !== item.channel_id),
        secondary_flow_channel_ids: (settings.secondary_flow_channel_ids || [])
          .map(Number)
          .filter((id) => id !== item.channel_id),
      }
      setSettings(next)
      await ensureSuccess(
        saveChannelMonitorSettings(next),
        t('Operation failed')
      )
      toast.success(t('Channel permanently blocked'))
      await refreshAll()
    })
  const restoreChannel = (item: ChannelMonitorChannelStats) =>
    run(async () => {
      await ensureSuccess(
        updateChannelPriority({ channel_id: item.channel_id, priority: 100 }),
        t('Operation failed')
      )
      toast.success(t('Dispatch restored'))
      await refreshAll()
    })
  const disableSelectedFailedModels = () =>
    run(async () => {
      if (selectedFailedModelIds.length === 0) return
      await ensureSuccess(
        disableFailedChannelModels({
          window,
          slow_threshold: settings.slow_threshold_seconds,
          failure_threshold: settings.failure_threshold,
          channel_ids: selectedFailedModelIds,
          dry_run: false,
        }),
        t('Operation failed')
      )
      setSelectedFailedModels([])
      toast.success(t('Completed'))
      await refreshAll()
    })
  const handleChannelAction = (
    item: ChannelMonitorChannelStats,
    action: string
  ) => {
    if (!action) return
    if (action === 'rename') editChannelName(item)
    else if (action === 'test') void testOneChannel(item)
    else if (action === 'reset') resetChannel(item)
    else if (action === 'fuse') {
      run(async () => {
        await ensureSuccess(
          fuseChannel({
            channel_id: item.channel_id,
            minutes: item.manual_fused ? 0 : 30,
          }),
          t('Operation failed')
        )
        toast.success(
          item.manual_fused
            ? t('Temporary fuse removed')
            : t('Temporarily fused for 30 minutes')
        )
        await refreshAll()
      })
    } else if (
      action === 'fuse_5m' ||
      action === 'fuse_30m' ||
      action === 'fuse_1h' ||
      action === 'unfuse'
    ) {
      let minutes = 30
      if (action === 'fuse_5m') minutes = 5
      else if (action === 'fuse_1h') minutes = 60
      else if (action === 'unfuse') minutes = 0
      run(async () => {
        await ensureSuccess(
          fuseChannel({ channel_id: item.channel_id, minutes }),
          t('Operation failed')
        )
        toast.success(
          minutes === 0
            ? t('Temporary fuse removed')
            : t('Temporarily fused for {{duration}}', {
                duration:
                  minutes === 60
                    ? t('1 hour')
                    : t('{{minutes}} minutes', { minutes }),
              })
        )
        await refreshAll()
      })
    } else if (action === 'block') setPermanentBlock(item)
    else if (action === 'restore') restoreChannel(item)
    else if (action === 'reset_priority') {
      run(async () => {
        await ensureSuccess(
          updateChannelPriority({
            channel_id: item.channel_id,
            priority: Number(item.config_priority || 0),
          }),
          t('Operation failed')
        )
        toast.success(t('Priority reset'))
        await refreshAll()
      })
    }
  }
  const resetSettings = () =>
    run(async () => {
      if (!confirm(t('Reset monitor settings to defaults?'))) return
      const next = await ensureSuccess(
        resetChannelMonitorSettings(),
        t('Operation failed')
      )
      setSettings(normalizeSettings(next))
      toast.success(t('Settings reset'))
      await refreshAll()
    })
  const updateUpstreamRule = (index: number, patch: Record<string, unknown>) =>
    setSettings((s) => {
      const rules = (s.upstream_error_match_rules || []).map((rule, i) =>
        i === index ? { ...rule, ...patch } : rule
      )
      const currentRule = s.upstream_error_match_rules?.[index]
      const next: ChannelMonitorSettings = {
        ...s,
        upstream_error_match_rules: rules,
      }
      if (
        currentRule?.id === 'upstream-precharge-insufficient' &&
        Array.isArray(patch.keywords)
      ) {
        next.balance_insufficient_keywords = patch.keywords as string[]
      }
      return next
    })
  const updateBalanceInsufficientKeywords = (keywords: string[]) =>
    setSettings((s) => ({
      ...s,
      balance_insufficient_keywords: keywords,
      upstream_error_match_rules: (s.upstream_error_match_rules || []).map(
        (rule) =>
          rule.id === 'upstream-precharge-insufficient'
            ? { ...rule, keywords }
            : rule
      ),
    }))
  const updateStatusCodeInput = (
    index: number,
    rule: UpstreamErrorMatchRule,
    value: string
  ) => {
    const key = rule.id || String(index)
    const sanitized = sanitizeStatusCodeInput(value)
    setStatusCodeInputs((current) => ({ ...current, [key]: sanitized }))
    updateUpstreamRule(index, {
      status_codes: parseStatusCodeList(sanitized),
    })
  }
  const finishStatusCodeInput = (
    index: number,
    rule: UpstreamErrorMatchRule
  ) => {
    const key = rule.id || String(index)
    setStatusCodeInputs((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }
  const addUpstreamRule = () =>
    setSettings((s) => ({
      ...s,
      upstream_error_match_rules: [
        ...(s.upstream_error_match_rules || []),
        {
          id: `upstream-rule-${Date.now()}`,
          name: t('Custom upstream error'),
          enabled: true,
          status_codes: [502],
          keywords: [],
          return_status: 502,
          return_message: t(
            'The service is temporarily unavailable. Please try again later.'
          ),
          disable_channel: false,
        },
      ],
    }))
  const deleteUpstreamRule = (index: number) =>
    setSettings((s) => ({
      ...s,
      upstream_error_match_rules: (s.upstream_error_match_rules || []).filter(
        (_, i) => i !== index
      ),
    }))

  let testAllButtonLabel = t('Test All Channels')
  if (testingAll) {
    testAllButtonLabel = t('Test task starting')
    if (testAllProgress.total > 0) {
      testAllButtonLabel = t('Testing {{processed}}/{{total}}', {
        processed: testAllProgress.processed,
        total: testAllProgress.total,
      })
    }
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Channel Monitor')}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'Stable channel board, user monitoring, failed model handling, dynamic priority and dispatch optimization.'
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>
        <Button onClick={refreshAll} disabled={monitorQuery.isFetching || busy}>
          <RefreshCw className='size-4' />
          {t('Refresh Data')}
        </Button>
        <Button
          variant='outline'
          disabled={busy || testingAll}
          onClick={() => void testAllChannels()}
        >
          {testingAll ? (
            <RefreshCw className='size-4 animate-spin' />
          ) : (
            <TestTube2 className='size-4' />
          )}
          {testAllButtonLabel}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant='outline'
                size='icon'
                aria-label={t('More actions')}
              />
            }
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end'>
            <DropdownMenuItem
              disabled={busy || testingAll}
              onClick={() =>
                void run(async () => {
                  const result = await ensureSuccess(
                    recoverBlockedChannelMonitorChannels({
                      window,
                      slow_threshold: settings.slow_threshold_seconds,
                      failure_threshold: settings.failure_threshold,
                    }),
                    t('Operation failed')
                  )
                  toast.success(
                    t(
                      'Blocked channel recovery summary: {{tested}} tested, {{recovered}} recovered, {{failed}} failed',
                      {
                        tested: result?.tested || 0,
                        recovered: result?.recovered || 0,
                        failed: result?.failed || 0,
                      }
                    )
                  )
                  await refreshAll()
                })
              }
            >
              <RotateCcw className='size-4' />
              {t('Test and recover blocked')}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant='destructive'
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await ensureSuccess(
                    disableFailedChannelModels({
                      window,
                      slow_threshold: settings.slow_threshold_seconds,
                      failure_threshold: settings.failure_threshold,
                      dry_run: false,
                    }),
                    t('Operation failed')
                  )
                  toast.success(t('Completed'))
                  await refreshAll()
                })
              }
            >
              <Ban className='size-4' />
              {t('Batch Disable Failed Models')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='@container w-full min-w-0 space-y-3 pb-8'>
          <MonitorOverview
            rows={visibleChannels}
            balances={balances}
            period={window}
            failed={failedModels.length}
            abnormal={failedChannels.length}
            stamp={fmtTime(data?.updated_at)}
            jump={selectMonitorTab}
            filter={() => {
              selectMonitorTab('stability')
              setStatusFilter('All')
              setOnlyAbnormal(true)
              setTablePage('stability', 1)
            }}
          />

          {admin && tab === 'stability' && (
            <AdminCache channels={channels} cache={cache} />
          )}
          <Card className='min-w-0 gap-0 rounded-[.3rem] py-0 shadow-none'>
            <CardContent className='min-w-0 p-0'>
              <Tabs
                className='min-w-0 gap-0'
                value={tab}
                onValueChange={(value) =>
                  selectMonitorTab(
                    String(value || 'stability') as ChannelMonitorTabKey
                  )
                }
              >
                <div className='flex items-center gap-2 border-b px-2 @lg:px-3'>
                  <MonitorTabs
                    tab={tab}
                    select={selectMonitorTab}
                    groups={visibleGroups.length}
                    failed={failedModels.length}
                    diagnostics={errorReasons.length}
                  />
                  {tab === 'stability' && (
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            size='sm'
                            variant='outline'
                            className='shrink-0 rounded-[.3rem]'
                            aria-label={t('Toggle columns')}
                          />
                        }
                      >
                        <Settings2 aria-hidden='true' />
                        <span className='hidden @lg:inline'>
                          {t('Toggle columns')}
                        </span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align='end'
                        className='max-h-[min(70dvh,28rem)] min-w-48 overflow-y-auto'
                      >
                        {STABILITY_COLUMNS.filter(
                          ({ label }) =>
                            label !== 'Channel name' && canShowColumn(label)
                        ).map(({ label, mobile }) => (
                          <DropdownMenuCheckboxItem
                            key={label}
                            className={mobile ? undefined : 'hidden md:flex'}
                            closeOnClick={false}
                            checked={isVisible(label)}
                            onCheckedChange={(checked) =>
                              setHiddenColumns((current) =>
                                checked
                                  ? current.filter((column) => column !== label)
                                  : [...current, label]
                              )
                            }
                          >
                            {t(label)}
                          </DropdownMenuCheckboxItem>
                        ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          disabled={!hiddenColumns.length}
                          onClick={() => setHiddenColumns(defaultHidden)}
                        >
                          {t('Reset')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
                <div
                  className={cn(
                    'grid grid-cols-2 items-center gap-2 border-b p-3 [&>div>*]:mb-0',
                    tab === 'stability'
                      ? '@4xl:grid-cols-[1.5fr_1fr_1fr_6rem_auto_auto]'
                      : '@4xl:grid-cols-[1.5fr_1fr_1fr_6rem_auto]'
                  )}
                >
                  <div className='col-span-2 min-w-0 space-y-1.5 @4xl:col-span-1'>
                    <Label className='sr-only' htmlFor='monitor-keyword'>
                      {t('Search')}
                    </Label>
                    <div className='relative'>
                      <Search
                        aria-hidden='true'
                        className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2'
                      />
                      <Input
                        id='monitor-keyword'
                        className='bg-background h-8 pl-8'
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                        placeholder={t('Channel name, ID, or model')}
                      />
                    </div>
                  </div>
                  <div className='min-w-0 space-y-1.5'>
                    <Label className='sr-only' htmlFor='monitor-group'>
                      {t('Group')}
                    </Label>
                    <NativeSelect
                      id='monitor-group'
                      className='bg-background w-full rounded-[.3rem]'
                      value={group || '__all__'}
                      onChange={(event) => {
                        const value = event.target.value
                        setGroup(value === '__all__' ? '' : value)
                      }}
                    >
                      <NativeSelectOption value='__all__'>
                        {t('All groups')}
                      </NativeSelectOption>
                      {groupOptions.map((item) => (
                        <NativeSelectOption key={item} value={item}>
                          {item}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </div>
                  <div className='min-w-0 space-y-1.5'>
                    <Label className='sr-only' htmlFor='monitor-model'>
                      {t('Model')}
                    </Label>
                    <Input
                      id='monitor-model'
                      className='bg-background h-8'
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder={t('Model name')}
                    />
                  </div>
                  <div className='min-w-0 space-y-1.5'>
                    <Label className='sr-only' htmlFor='monitor-window'>
                      {t('Window')}
                    </Label>
                    <Select
                      value={window}
                      onValueChange={(v) => setWindow(String(v || '24h'))}
                    >
                      <SelectTrigger
                        id='monitor-window'
                        className='bg-background w-full'
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {WINDOWS.map((item) => (
                            <SelectItem key={item} value={item}>
                              {item}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className='flex min-h-8 items-center gap-2 @4xl:border-l @4xl:pl-3'>
                    <Switch
                      id='monitor-abnormal'
                      checked={onlyAbnormal}
                      onCheckedChange={(v) => setOnlyAbnormal(Boolean(v))}
                    />
                    <Label htmlFor='monitor-abnormal'>
                      {t('Only abnormal')}
                    </Label>
                  </div>
                  {tab === 'stability' && (
                    <Select
                      value={statusFilter}
                      onValueChange={(v) => {
                        setStatusFilter(v || 'All')
                        setTablePage('stability', 1)
                      }}
                    >
                      <SelectTrigger
                        className='h-7 w-auto rounded-[.3rem] text-xs'
                        aria-label={t('Quality tests')}
                      >
                        <SelectValue>
                          {t('Quality tests')} ·{' '}
                          {t(
                            statusFilter === 'Degraded'
                              ? 'Quality degraded'
                              : statusFilter
                          )}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {statusFilters.map((filter) => (
                            <SelectItem key={filter.label} value={filter.label}>
                              {t(
                                filter.label === 'Degraded'
                                  ? 'Quality degraded'
                                  : filter.label
                              )}{' '}
                              ({orderedChannels.filter(filter.matches).length})
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <TabsContent value='stability' className='min-w-0'>
                  {!stabilityRows.length && (
                    <div className='text-muted-foreground border-t p-8 text-center text-sm'>
                      {t('No data')}
                    </div>
                  )}
                  <div className='space-y-3 md:hidden'>
                    {stabilityRows.map((item) => {
                      const finalPriority = Number(item.effective_priority || 0)
                      const recentRate = item.recent_success_rate
                      const excluded = isDispatchExcluded(item)
                      const autoBlocked = isAutoDispatchBlocked(item)
                      return (
                        <Card key={item.channel_id} className='overflow-hidden'>
                          <CardContent className='space-y-3 p-3'>
                            <div className='flex items-start justify-between gap-2'>
                              <div className='min-w-0'>
                                <div className='flex items-center gap-2'>
                                  {isVisible('ID') && (
                                    <span className='text-muted-foreground text-xs'>
                                      #{item.channel_id}
                                    </span>
                                  )}
                                  <span
                                    title={item.channel_name}
                                    className='max-w-48 min-w-0 truncate font-semibold'
                                  >
                                    {item.channel_name || '-'}
                                  </span>
                                  {item.base_url ? (
                                    <button
                                      type='button'
                                      title={t('Open channel URL')}
                                      className='text-muted-foreground hover:text-primary shrink-0'
                                      onClick={() =>
                                        globalThis.open(
                                          item.base_url,
                                          '_blank',
                                          'noopener,noreferrer'
                                        )
                                      }
                                    >
                                      <ExternalLink className='size-3.5' />
                                    </button>
                                  ) : null}
                                </div>
                                <div className='mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
                                  {isVisible('Group') && (
                                    <ChannelGroups group={item.group} />
                                  )}
                                  {isVisible('Balance') && balances.allowed && (
                                    <ChannelBalance
                                      account={balances.accounts.get(
                                        item.channel_id
                                      )}
                                    />
                                  )}
                                  {isVisible('Cache hit rate') && (
                                    <span className='tabular-nums'>
                                      {t('Cache hit rate')} ·{' '}
                                      {cache.period === 'today'
                                        ? t('Today')
                                        : cache.period}{' '}
                                      {cache.rate(cache.usage[item.channel_id])}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {isVisible('Actions') && (
                                <DropdownMenu>
                                  <DropdownMenuTrigger
                                    render={
                                      <Button
                                        size='icon-sm'
                                        variant='outline'
                                        disabled={
                                          busy ||
                                          Boolean(rowTesting[item.channel_id])
                                        }
                                      />
                                    }
                                  >
                                    <Settings2 className='size-3.5' />
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent
                                    align='end'
                                    className='w-40'
                                  >
                                    <DropdownMenuItem
                                      onClick={() => editChannelName(item)}
                                    >
                                      {t('Edit channel name')}
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      disabled={Boolean(
                                        rowTesting[item.channel_id]
                                      )}
                                      onClick={() =>
                                        handleChannelAction(item, 'test')
                                      }
                                    >
                                      {t('Test')}
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    {!excluded && !item.manual_fused ? (
                                      <>
                                        <DropdownMenuItem
                                          onClick={() =>
                                            handleChannelAction(item, 'fuse_5m')
                                          }
                                        >
                                          {t('Fuse 5m')}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                          onClick={() =>
                                            handleChannelAction(
                                              item,
                                              'fuse_30m'
                                            )
                                          }
                                        >
                                          {t('Fuse 30m')}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                          onClick={() =>
                                            handleChannelAction(item, 'fuse_1h')
                                          }
                                        >
                                          {t('Fuse 1h')}
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                    {item.manual_fused ? (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleChannelAction(item, 'unfuse')
                                        }
                                      >
                                        {t('Unfuse')}
                                      </DropdownMenuItem>
                                    ) : null}
                                    {excluded ? (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleChannelAction(
                                            item,
                                            autoBlocked ? 'reset' : 'restore'
                                          )
                                        }
                                      >
                                        {autoBlocked
                                          ? t('Reset and restore dispatch')
                                          : t('Dispatch restored')}
                                      </DropdownMenuItem>
                                    ) : null}
                                    {canPermanentlyBlock(item) && (
                                      <DropdownMenuItem
                                        variant='destructive'
                                        onClick={() =>
                                          handleChannelAction(item, 'block')
                                        }
                                      >
                                        {t('Permanent block')}
                                      </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleChannelAction(item, 'reset')
                                      }
                                    >
                                      {t('Reset')}
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              )}
                            </div>
                            {isVisible('Quality tests') && (
                              <QualityResult
                                compact
                                id={item.channel_id}
                                row={quality.data?.get(item.channel_id)}
                              />
                            )}
                            <div className='flex flex-wrap items-center gap-2'>
                              {isVisible('Health') && (
                                <HealthBadge item={item} t={t} />
                              )}
                              {isVisible('Flow role') && (
                                <FlowRole item={item} t={t} />
                              )}
                              {isVisible('Dispatch status') && (
                                <DispatchBadge item={item} t={t} />
                              )}
                            </div>
                            <div className='grid grid-cols-2 gap-2 text-xs'>
                              {isVisible('Final priority') && (
                                <div className='bg-muted/50 rounded-md p-2'>
                                  <div className='text-muted-foreground'>
                                    {t('Final priority')}
                                  </div>
                                  <div className='mt-1'>
                                    <ScorePill value={finalPriority} />
                                  </div>
                                </div>
                              )}
                              {isVisible('Stability priority') && (
                                <div className='bg-muted/50 rounded-md p-2'>
                                  <div className='text-muted-foreground'>
                                    {t('Stability priority')}
                                  </div>
                                  <div className='mt-1'>
                                    <FlowRole item={item} t={t} />
                                  </div>
                                </div>
                              )}
                              {isVisible('5-minute success rate') && (
                                <div className='bg-muted/50 rounded-md p-2'>
                                  <div className='text-muted-foreground'>
                                    {t('5-minute success rate')}
                                  </div>
                                  <div className='mt-1'>
                                    <PercentBar
                                      value={recentRate}
                                      total={item.recent_total_count}
                                      danger={
                                        Number(item.recent_error_count || 0) >
                                          0 && recentRate < 90
                                      }
                                    />
                                  </div>
                                </div>
                              )}
                              {isVisible('5-minute requests') && (
                                <div className='bg-muted/50 rounded-md p-2'>
                                  <div className='text-muted-foreground'>
                                    {t('5-minute requests')}
                                  </div>
                                  <div className='mt-1 font-semibold'>
                                    {item.recent_total_count || 0}
                                  </div>
                                </div>
                              )}
                              {isVisible('5-minute failures') && (
                                <div className='bg-muted/50 rounded-md p-2'>
                                  <div className='text-muted-foreground'>
                                    {t('5-minute failures')}
                                  </div>
                                  <div className='mt-1 font-semibold'>
                                    {item.recent_error_count || 0}
                                  </div>
                                </div>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                  <div className='hidden overflow-x-auto border-y md:block'>
                    <Table
                      withContainer={false}
                      className='[&_th]:text-muted-foreground table-fixed tabular-nums [&_[data-slot=badge]]:h-[22px] [&_[data-slot=badge]]:rounded-[.3rem] [&_[data-slot=badge]]:px-1.5 [&_[data-slot=badge]]:text-[11px] [&_tbody_tr]:bg-(--table-row) [&_tbody_tr:hover_td]:bg-(--table-header-hover) [&_td]:px-2 [&_td]:py-2.5 [&_td]:text-[13px] [&_td:first-child]:pl-4 [&_th]:h-9 [&_th]:bg-(--table-header) [&_th]:px-2 [&_th]:text-xs [&_th:first-child]:pl-4'
                      style={{
                        minWidth: visibleColumns.reduce(
                          (sum, column) => sum + column.width,
                          0
                        ),
                      }}
                    >
                      <TableHeader>
                        <TableRow>
                          {visibleColumns.map(({ label, width }) => (
                            <TableHead
                              key={label}
                              scope='col'
                              style={{ width }}
                              className={cn(
                                'text-left',
                                label === 'Stability priority' && 'text-center',
                                label === 'Channel name' &&
                                  'sticky left-0 z-10 bg-(--table-header)!',
                                label === 'Actions' && pinnedActionsClass
                              )}
                            >
                              {label === 'Window success rate'
                                ? `${window} · ${t('Success Rate')}`
                                : t(label)}
                              {label === 'Channel name' &&
                                isVisible('Group') &&
                                ` / ${t('Group')}`}
                              {label === 'Health' &&
                                isVisible('Dispatch status') &&
                                ` / ${t('Dispatch status')}`}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {stabilityRows.map((item) => {
                          const configPriority = Number(
                            item.config_priority || 0
                          )
                          const finalPriority = Number(
                            item.effective_priority || 0
                          )
                          const recentRate = item.recent_success_rate
                          const synced = configPriority === finalPriority
                          const excluded = isDispatchExcluded(item)
                          const autoBlocked = isAutoDispatchBlocked(item)
                          return (
                            <TableRow key={item.channel_id}>
                              <TableCell className='sticky left-0 z-10 bg-(--table-row) text-left'>
                                <div className='flex min-w-0 items-center gap-1'>
                                  <EditableChannelName
                                    name={item.channel_name || ''}
                                    onEdit={() => editChannelName(item)}
                                  />
                                  {isVisible('ID') && (
                                    <span className='text-muted-foreground text-xs'>
                                      #{item.channel_id}
                                    </span>
                                  )}
                                  {item.base_url ? (
                                    <button
                                      type='button'
                                      title={t('Open channel URL')}
                                      className='text-muted-foreground hover:text-primary shrink-0'
                                      onClick={() =>
                                        globalThis.open(
                                          item.base_url,
                                          '_blank',
                                          'noopener,noreferrer'
                                        )
                                      }
                                    >
                                      <ExternalLink className='size-3' />
                                    </button>
                                  ) : null}
                                </div>
                                <div className='mt-1 flex flex-wrap items-center gap-1.5 text-xs [&_li]:rounded-[.3rem] [&_li]:border [&_li]:text-[11px]'>
                                  {isVisible('Group') && (
                                    <ChannelGroups group={item.group} />
                                  )}
                                  {isVisible('Balance') && (
                                    <span className='text-muted-foreground whitespace-nowrap'>
                                      {t('Balance')}{' '}
                                      <ChannelBalance
                                        account={balances.accounts.get(
                                          item.channel_id
                                        )}
                                      />
                                    </span>
                                  )}
                                </div>
                              </TableCell>
                              {(isVisible('Health') ||
                                isVisible('Dispatch status')) && (
                                <TableCell>
                                  <div className='flex flex-wrap items-center gap-1'>
                                    {isVisible('Health') && (
                                      <HealthBadge item={item} t={t} />
                                    )}
                                    {isVisible('Dispatch status') && (
                                      <DispatchBadge item={item} t={t} />
                                    )}
                                  </div>
                                </TableCell>
                              )}
                              {isVisible('5-minute success rate') && (
                                <RateCell
                                  rate={recentRate}
                                  total={item.recent_total_count}
                                  errors={item.recent_error_count}
                                />
                              )}
                              {isVisible('Window success rate') && (
                                <RateCell
                                  rate={item.success_rate}
                                  total={item.total_count}
                                  errors={item.error_count}
                                />
                              )}
                              {(isVisible('Average response') ||
                                isVisible('Trend')) && (
                                <TableCell>
                                  {isVisible('Average response') && fmtMs(item)}
                                  {isVisible('Trend') && (
                                    <MonitorTrace rows={[item]} compact />
                                  )}
                                </TableCell>
                              )}
                              {isVisible('Cache hit rate') && (
                                <TableCell
                                  className='tabular-nums'
                                  title={`${t('Cache read / input tokens')} · ${cache.tokens(cache.usage[item.channel_id])}`}
                                >
                                  {cache.query.isPending
                                    ? '…'
                                    : cache.rate(cache.usage[item.channel_id])}
                                </TableCell>
                              )}
                              {isVisible('Quality tests') && (
                                <TableCell className='text-left [&_[data-table-text]]:text-[11px]'>
                                  <QualityResult
                                    compact
                                    id={item.channel_id}
                                    row={quality.data?.get(item.channel_id)}
                                  />
                                </TableCell>
                              )}
                              {isVisible('Stability priority') && (
                                <TableCell className='text-center'>
                                  <FlowRole item={item} t={t} />
                                </TableCell>
                              )}
                              {isVisible('Flow role') && (
                                <TableCell>
                                  <FlowRole item={item} t={t} />
                                </TableCell>
                              )}
                              {isVisible('Channel sync') && (
                                <TableCell>
                                  {synced ? (
                                    <Badge
                                      variant='outline'
                                      className='gap-1 text-emerald-600'
                                    >
                                      <CheckCircle2 className='size-3' />
                                      {t('Synced')}
                                    </Badge>
                                  ) : (
                                    <Badge variant='secondary'>
                                      {t('Syncing')}
                                    </Badge>
                                  )}
                                </TableCell>
                              )}
                              {isVisible('Final priority') && (
                                <TableCell>
                                  <ScorePill value={finalPriority} />
                                </TableCell>
                              )}
                              {isVisible('5-minute requests') && (
                                <TableCell>
                                  {item.recent_total_count || 0}
                                </TableCell>
                              )}
                              {isVisible('5-minute failures') && (
                                <TableCell>
                                  {item.recent_error_count || 0}
                                </TableCell>
                              )}
                              {isVisible('Window requests') && (
                                <TableCell>{item.total_count || 0}</TableCell>
                              )}
                              {isVisible('Actions') && (
                                <TableCell className={pinnedActionsClass}>
                                  <DropdownMenu>
                                    <DropdownMenuTrigger
                                      render={
                                        <Button
                                          size='sm'
                                          variant='outline'
                                          disabled={
                                            busy ||
                                            Boolean(rowTesting[item.channel_id])
                                          }
                                        />
                                      }
                                    >
                                      {rowTesting[item.channel_id]
                                        ? t('Testing')
                                        : t('Edit')}
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                      align='end'
                                      className='w-36'
                                    >
                                      <DropdownMenuItem
                                        disabled={Boolean(
                                          rowTesting[item.channel_id]
                                        )}
                                        onClick={() =>
                                          handleChannelAction(item, 'test')
                                        }
                                      >
                                        {t('Test')}
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      {!excluded && !item.manual_fused ? (
                                        <>
                                          <DropdownMenuItem
                                            onClick={() =>
                                              handleChannelAction(
                                                item,
                                                'fuse_5m'
                                              )
                                            }
                                          >
                                            {t('Fuse 5m')}
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            onClick={() =>
                                              handleChannelAction(
                                                item,
                                                'fuse_30m'
                                              )
                                            }
                                          >
                                            {t('Fuse 30m')}
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            onClick={() =>
                                              handleChannelAction(
                                                item,
                                                'fuse_1h'
                                              )
                                            }
                                          >
                                            {t('Fuse 1h')}
                                          </DropdownMenuItem>
                                        </>
                                      ) : null}
                                      {item.manual_fused ? (
                                        <DropdownMenuItem
                                          onClick={() =>
                                            handleChannelAction(item, 'unfuse')
                                          }
                                        >
                                          {t('Unfuse')}
                                        </DropdownMenuItem>
                                      ) : null}
                                      {excluded ? (
                                        <DropdownMenuItem
                                          onClick={() =>
                                            handleChannelAction(
                                              item,
                                              autoBlocked ? 'reset' : 'restore'
                                            )
                                          }
                                        >
                                          {autoBlocked
                                            ? t('Reset and restore dispatch')
                                            : t('Dispatch restored')}
                                        </DropdownMenuItem>
                                      ) : null}
                                      {canPermanentlyBlock(item) && (
                                        <DropdownMenuItem
                                          variant='destructive'
                                          onClick={() =>
                                            handleChannelAction(item, 'block')
                                          }
                                        >
                                          {t('Permanent block')}
                                        </DropdownMenuItem>
                                      )}
                                      {!autoBlocked ? (
                                        <DropdownMenuItem
                                          variant='destructive'
                                          onClick={() =>
                                            handleChannelAction(item, 'reset')
                                          }
                                        >
                                          {t('Reset')}
                                        </DropdownMenuItem>
                                      ) : null}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </TableCell>
                              )}
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                  <MonitorPagination
                    page={tablePage('stability')}
                    total={statusFilteredChannels.length}
                    onPageChange={(page) => setTablePage('stability', page)}
                  />
                </TabsContent>

                <TabsContent value='groups' className='mt-4 space-y-4'>
                  <Card className='border-blue-100 bg-blue-50/70 dark:bg-blue-950/20'>
                    <CardContent className='p-4 text-sm'>
                      {t(
                        'This view reads system group ratios and aggregates channel status under each group. Click View channels to sync the stability board filter.'
                      )}
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>{t('Group status overview')}</CardTitle>
                    </CardHeader>
                    <CardContent className='p-0'>
                      <div className='overflow-x-auto rounded-lg border-0'>
                        <Table className='min-w-[1200px]'>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{t('Group')}</TableHead>
                              <TableHead>{t('Group ratio')}</TableHead>
                              <TableHead>{t('Enabled / total')}</TableHead>
                              <TableHead>{t('Success Rate')}</TableHead>
                              <TableHead>
                                {t('Abnormal / warning / normal')}
                              </TableHead>
                              <TableHead>{t('Requests / failures')}</TableHead>
                              <TableHead>{t('Failed models')}</TableHead>
                              <TableHead>{t('Average response')}</TableHead>
                              <TableHead className='text-right'>
                                {t('Actions')}
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {groupRows.map((item) => (
                              <TableRow key={item.group}>
                                <TableCell className='font-semibold'>
                                  <Badge variant='secondary'>
                                    {item.group}
                                  </Badge>
                                </TableCell>
                                <TableCell>{item.group_ratio}</TableCell>
                                <TableCell>
                                  {item.enabled_count || 0}/
                                  {item.channel_count || 0}
                                </TableCell>
                                <TableCell>
                                  <PercentBar
                                    value={item.success_rate}
                                    total={item.total_count}
                                  />
                                </TableCell>
                                <TableCell>
                                  <div className='flex gap-1'>
                                    <Badge variant='destructive'>
                                      {item.red_count || 0}
                                    </Badge>
                                    <Badge variant='secondary'>
                                      {item.orange_count || 0}
                                    </Badge>
                                    <Badge
                                      variant='outline'
                                      className='text-emerald-600'
                                    >
                                      {item.green_count || 0}
                                    </Badge>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  {item.total_count || 0} /{' '}
                                  <span className='text-red-500'>
                                    {item.error_count || 0}
                                  </span>
                                </TableCell>
                                <TableCell className='text-red-500'>
                                  {item.failed_model_count || 0}
                                </TableCell>
                                <TableCell>
                                  {item.avg_use_time
                                    ? `${Math.round(item.avg_use_time * 1000)}ms`
                                    : '-'}
                                </TableCell>
                                <TableCell className='text-right'>
                                  <Button
                                    size='sm'
                                    variant='outline'
                                    onClick={() => {
                                      setGroup(item.group)
                                      setTab('stability')
                                    }}
                                  >
                                    {t('View channels')}
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                      <MonitorPagination
                        page={tablePage('groups')}
                        total={visibleGroups.length}
                        onPageChange={(page) => setTablePage('groups', page)}
                      />
                    </CardContent>
                  </Card>
                </TabsContent>
                <TabsContent value='users' className='mt-4 space-y-4'>
                  <div className='grid gap-4 md:grid-cols-4'>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('Total quota')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {formatBillingCurrencyFromQuota(
                          users?.summary?.total_quota
                        )}
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('High balance accounts')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {users?.summary?.high_balance_count || 0}
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('15 days inactive')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {users?.summary?.inactive_15_count || 0}
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('30 days inactive')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {users?.summary?.inactive_30_count || 0}
                      </CardContent>
                    </Card>
                  </div>
                  <Tabs
                    value={userTab}
                    onValueChange={(v) => setUserTab(String(v || 'all'))}
                  >
                    <TabsList wrap className='w-full justify-start gap-1'>
                      <TabsTrigger value='all'>{t('All users')}</TabsTrigger>
                      <TabsTrigger value='high'>
                        {t('High balance')}
                      </TabsTrigger>
                      <TabsTrigger value='inactive15'>
                        {t('Inactive 15d')}
                      </TabsTrigger>
                      <TabsTrigger value='inactive30'>
                        {t('Inactive 30d')}
                      </TabsTrigger>
                    </TabsList>
                    {[
                      ['all', users?.all_users],
                      ['high', users?.high_balance],
                      ['inactive15', users?.inactive_15_days],
                      ['inactive30', users?.inactive_30_days],
                    ].map(([key, list]) => (
                      <TabsContent
                        key={String(key)}
                        value={String(key)}
                        className='mt-4'
                      >
                        <div className='overflow-x-auto rounded-lg border'>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>ID</TableHead>
                                <TableHead>{t('Username')}</TableHead>
                                <TableHead>{t('Name')}</TableHead>
                                <TableHead>{t('Group')}</TableHead>
                                <TableHead>{t('Quota')}</TableHead>
                                <TableHead>{t('Used')}</TableHead>
                                <TableHead>{t('Last consume')}</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {paginateRows(
                                Array.isArray(list) ? list : [],
                                tablePage(`users-${String(key)}`)
                              ).map((user) => (
                                <TableRow key={user.id}>
                                  <TableCell>{user.id}</TableCell>
                                  <TableCell>{user.username || '-'}</TableCell>
                                  <TableCell>
                                    {user.display_name || '-'}
                                  </TableCell>
                                  <TableCell>{user.group || '-'}</TableCell>
                                  <TableCell>
                                    {formatBillingCurrencyFromQuota(user.quota)}
                                  </TableCell>
                                  <TableCell>
                                    {formatBillingCurrencyFromQuota(
                                      user.used_quota
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {fmtTime(user.last_consume_at)}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                        <MonitorPagination
                          page={tablePage(`users-${String(key)}`)}
                          total={(Array.isArray(list) ? list : []).length}
                          onPageChange={(page) =>
                            setTablePage(`users-${String(key)}`, page)
                          }
                        />
                      </TabsContent>
                    ))}
                  </Tabs>
                </TabsContent>

                <TabsContent value='failed' className='mt-4 space-y-4'>
                  <div className='flex flex-wrap items-center justify-end gap-2'>
                    <span className='text-muted-foreground text-sm'>
                      {t('Selected failed models')}:{' '}
                      {selectedFailedModels.length}
                    </span>
                    <Button
                      variant='outline'
                      disabled={busy || selectedFailedModels.length === 0}
                      onClick={disableSelectedFailedModels}
                    >
                      <Ban className='size-4' />
                      {t('Disable selected')}
                    </Button>
                    <Button
                      variant='destructive'
                      disabled={busy || failedModels.length === 0}
                      onClick={() =>
                        run(async () => {
                          await ensureSuccess(
                            disableFailedChannelModels({
                              window,
                              slow_threshold: settings.slow_threshold_seconds,
                              failure_threshold: settings.failure_threshold,
                              dry_run: false,
                            }),
                            t('Operation failed')
                          )
                          setSelectedFailedModels([])
                          toast.success(t('Completed'))
                          await refreshAll()
                        })
                      }
                    >
                      <Ban className='size-4' />
                      {t('Batch Disable Failed Models')}
                    </Button>
                  </div>
                  <div className='overflow-x-auto rounded-lg border'>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className='w-12 text-center'>
                            <Checkbox
                              checked={
                                failedModels.length > 0 &&
                                failedModels.every((item) =>
                                  selectedFailedModels.includes(
                                    `${item.channel_id}:${item.model_name}`
                                  )
                                )
                              }
                              onCheckedChange={(checked) =>
                                setSelectedFailedModels(
                                  checked
                                    ? failedModels.map(
                                        (item) =>
                                          `${item.channel_id}:${item.model_name}`
                                      )
                                    : []
                                )
                              }
                              aria-label={t('Selected failed models')}
                            />
                          </TableHead>
                          <TableHead>{t('Channel')}</TableHead>
                          <TableHead>{t('Model')}</TableHead>
                          <TableHead>{t('Status')}</TableHead>
                          <TableHead>{t('Success Rate')}</TableHead>
                          <TableHead>{t('Last error')}</TableHead>
                          <TableHead className='text-right'>
                            {t('Actions')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {failedModelRows.map((item) => (
                          <TableRow
                            key={`${item.channel_id}:${item.model_name}`}
                          >
                            <TableCell className='text-center'>
                              <Checkbox
                                checked={selectedFailedModels.includes(
                                  `${item.channel_id}:${item.model_name}`
                                )}
                                onCheckedChange={(checked) => {
                                  const key = `${item.channel_id}:${item.model_name}`
                                  setSelectedFailedModels((current) =>
                                    checked
                                      ? [...new Set([...current, key])]
                                      : current.filter((value) => value !== key)
                                  )
                                }}
                                aria-label={`${t('Selected failed models')} ${item.model_name}`}
                              />
                            </TableCell>
                            <TableCell>
                              {item.channel_name || item.channel_id}
                            </TableCell>
                            <TableCell>{item.model_name}</TableCell>
                            <TableCell>
                              <HealthBadge
                                item={
                                  item as unknown as ChannelMonitorChannelStats
                                }
                                t={t}
                              />
                            </TableCell>
                            <TableCell>
                              <PercentBar
                                value={item.success_rate}
                                total={item.total_count}
                              />
                            </TableCell>
                            <TableCell className='max-w-xl'>
                              <div className='max-h-24 overflow-auto text-xs break-words whitespace-pre-wrap'>
                                {item.last_error || '-'}
                              </div>
                            </TableCell>
                            <TableCell className='text-right'>
                              <Button
                                size='sm'
                                variant='outline'
                                onClick={() =>
                                  run(async () => {
                                    await ensureSuccess(
                                      setChannelModelStatus({
                                        channel_id: item.channel_id,
                                        model_name: item.model_name,
                                        enabled: !item.ability_enabled,
                                      }),
                                      t('Operation failed')
                                    )
                                    toast.success(t('Saved'))
                                    await refreshAll()
                                  })
                                }
                              >
                                {item.ability_enabled
                                  ? t('Disable')
                                  : t('Enable')}
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <MonitorPagination
                    page={tablePage('failed-models')}
                    total={failedModels.length}
                    onPageChange={(page) => setTablePage('failed-models', page)}
                  />
                  <div className='overflow-x-auto rounded-lg border'>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('Channel')}</TableHead>
                          <TableHead>{t('Status')}</TableHead>
                          <TableHead>{t('Failed requests')}</TableHead>
                          <TableHead>{t('Last error')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {failedChannelRows.map((item) => (
                          <TableRow key={item.channel_id}>
                            <TableCell>
                              {item.channel_name || item.channel_id}
                            </TableCell>
                            <TableCell>
                              <HealthBadge
                                item={
                                  item as unknown as ChannelMonitorChannelStats
                                }
                                t={t}
                              />
                            </TableCell>
                            <TableCell>{item.error_count || 0}</TableCell>
                            <TableCell className='max-w-xl'>
                              <div className='max-h-24 overflow-auto text-xs break-words whitespace-pre-wrap'>
                                {item.last_error || '-'}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <MonitorPagination
                    page={tablePage('failed-channels')}
                    total={failedChannels.length}
                    onPageChange={(page) =>
                      setTablePage('failed-channels', page)
                    }
                  />
                </TabsContent>

                <TabsContent value='priority' className='mt-4'>
                  <div className='overflow-x-auto rounded-lg border'>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('Channel')}</TableHead>
                          <TableHead>{t('Configured priority')}</TableHead>
                          <TableHead>{t('Final priority')}</TableHead>
                          <TableHead>{t('Dispatch mode')}</TableHead>
                          <TableHead>{t('Success Rate')}</TableHead>
                          <TableHead>{t('Recovery')}</TableHead>
                          <TableHead className='text-right'>
                            {t('Actions')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {priorityRows.map((item) => (
                          <TableRow key={item.channel_id}>
                            <TableCell>
                              {item.channel_name || item.channel_id}
                            </TableCell>
                            <TableCell>
                              <ScorePill value={item.config_priority} />
                            </TableCell>
                            <TableCell>
                              <ScorePill value={item.effective_priority} />
                            </TableCell>
                            <TableCell>
                              <DispatchBadge
                                item={
                                  item as unknown as ChannelMonitorChannelStats
                                }
                                t={t}
                              />
                            </TableCell>
                            <TableCell>
                              <PercentBar
                                value={item.success_rate}
                                total={item.total_count}
                              />
                            </TableCell>
                            <TableCell>
                              <PercentBar
                                value={item.recovery_success_rate}
                                total={item.recovery_total_count}
                              />
                            </TableCell>
                            <TableCell className='text-right'>
                              <Button
                                size='sm'
                                variant='outline'
                                onClick={() =>
                                  run(async () => {
                                    await ensureSuccess(
                                      resetChannelPriorityCache({
                                        channel_id: item.channel_id,
                                        restore_auto_blocked: true,
                                      }),
                                      t('Operation failed')
                                    )
                                    toast.success(t('Priority reset'))
                                    await refreshAll()
                                  })
                                }
                              >
                                {t('Reset')}
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <MonitorPagination
                    page={tablePage('priority')}
                    total={dynamicPriority.length}
                    onPageChange={(page) => setTablePage('priority', page)}
                  />
                </TabsContent>
                <TabsContent value='diagnostics' className='mt-4 space-y-4'>
                  {admin && <RetryTrace channels={channels} />}
                  <div className='grid gap-4 md:grid-cols-3'>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('Auto downgrading')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {
                          autoPriorityEvents.filter(
                            (x) => x.event_type === t('Auto downgrading')
                          ).length
                        }
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('Recovered')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {
                          autoPriorityEvents.filter(
                            (x) => x.event_type === t('Recovered')
                          ).length
                        }
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('Manual fuse')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {
                          autoPriorityEvents.filter(
                            (x) => x.event_type === t('Manual fuse')
                          ).length
                        }
                      </CardContent>
                    </Card>
                  </div>
                  <Card>
                    <CardHeader>
                      <CardTitle>
                        {t('Auto downgrade / recovery records')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className='p-0'>
                      <div className='overflow-x-auto rounded-lg border-0'>
                        <Table className='min-w-[1100px]'>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{t('Event')}</TableHead>
                              <TableHead>{t('Channel')}</TableHead>
                              <TableHead>{t('Original priority')}</TableHead>
                              <TableHead>{t('Current priority')}</TableHead>
                              <TableHead>{t('Success Rate')}</TableHead>
                              <TableHead>{t('Reason')}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {autoPriorityRows.map((item) => (
                              <TableRow
                                key={`${item.event_type}:${item.channel_id}`}
                              >
                                <TableCell>
                                  <Badge>{item.event_type}</Badge>
                                </TableCell>
                                <TableCell>
                                  {item.channel_name || item.channel_id}
                                </TableCell>
                                <TableCell>
                                  <ScorePill value={item.before} />
                                </TableCell>
                                <TableCell>
                                  <ScorePill value={item.after} />
                                </TableCell>
                                <TableCell>
                                  <PercentBar
                                    value={item.success_rate}
                                    total={item.total_count}
                                  />
                                </TableCell>
                                <TableCell className='max-w-xl truncate'>
                                  {item.reason || '-'}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                      <MonitorPagination
                        page={tablePage('auto-priority')}
                        total={autoPriorityEvents.length}
                        onPageChange={(page) =>
                          setTablePage('auto-priority', page)
                        }
                      />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>
                        {t('Error reason aggregation')}({errorReasons.length})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className='p-0'>
                      <div className='overflow-x-auto rounded-lg border-0'>
                        <Table className='min-w-[1200px]'>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{t('Reason')}</TableHead>
                              <TableHead>{t('Count')}</TableHead>
                              <TableHead>{t('Channel')}</TableHead>
                              <TableHead>{t('Model')}</TableHead>
                              <TableHead>{t('Last at')}</TableHead>
                              <TableHead>{t('Sample')}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {errorReasonRows.map((item) => (
                              <TableRow
                                key={`${item.reason}:${item.channel_id}:${item.last_at}`}
                              >
                                <TableCell>{item.reason}</TableCell>
                                <TableCell>{item.count}</TableCell>
                                <TableCell>
                                  {item.channel_name || item.channel_id}
                                </TableCell>
                                <TableCell>{item.model_name || '-'}</TableCell>
                                <TableCell>{fmtTime(item.last_at)}</TableCell>
                                <TableCell className='max-w-xl truncate'>
                                  {item.sample || '-'}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                      <MonitorPagination
                        page={tablePage('error-reasons')}
                        total={errorReasons.length}
                        onPageChange={(page) =>
                          setTablePage('error-reasons', page)
                        }
                      />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>
                        {t('Model stability')}({modelStabilityRows.length})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className='p-0'>
                      <div className='overflow-x-auto rounded-lg border-0'>
                        <Table className='min-w-[1100px]'>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{t('Channel')}</TableHead>
                              <TableHead>{t('Model')}</TableHead>
                              <TableHead>{t('Success Rate')}</TableHead>
                              <TableHead>{t('Failure rate')}</TableHead>
                              <TableHead>{t('Last error')}</TableHead>
                              <TableHead className='text-right'>
                                {t('Actions')}
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {modelStabilityPageRows.map((item) => (
                              <TableRow
                                key={`${item.channel_id}:${item.model_name}`}
                              >
                                <TableCell>
                                  {item.channel_name || item.channel_id}
                                </TableCell>
                                <TableCell>{item.model_name}</TableCell>
                                <TableCell>
                                  <PercentBar
                                    value={item.success_rate}
                                    total={item.total_count}
                                  />
                                </TableCell>
                                <TableCell>
                                  {Number(item.failure_rate || 0).toFixed(1)}%
                                </TableCell>
                                <TableCell className='max-w-xl truncate'>
                                  {item.last_error || '-'}
                                </TableCell>
                                <TableCell className='text-right'>
                                  <Button
                                    size='sm'
                                    variant='outline'
                                    onClick={() =>
                                      run(async () => {
                                        await ensureSuccess(
                                          setChannelModelStatus({
                                            channel_id: item.channel_id,
                                            model_name: item.model_name,
                                            enabled: !item.ability_enabled,
                                          }),
                                          t('Operation failed')
                                        )
                                        await refreshAll()
                                      })
                                    }
                                  >
                                    {item.ability_enabled
                                      ? t('Disable')
                                      : t('Enable')}
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                      <MonitorPagination
                        page={tablePage('model-stability')}
                        total={modelStabilityRows.length}
                        onPageChange={(page) =>
                          setTablePage('model-stability', page)
                        }
                      />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>{t('Channel health score')}</CardTitle>
                    </CardHeader>
                    <CardContent className='p-0'>
                      <div className='overflow-x-auto rounded-lg border-0'>
                        <Table className='min-w-[1200px]'>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{t('Channel')}</TableHead>
                              <TableHead>{t('Health score')}</TableHead>
                              <TableHead>{t('Success Rate')}</TableHead>
                              <TableHead>
                                {t('5-minute success rate')}
                              </TableHead>
                              <TableHead>{t('Final priority')}</TableHead>
                              <TableHead>{t('Average response')}</TableHead>
                              <TableHead>{t('Trend')}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {healthScoreRows.map((item) => (
                              <TableRow key={item.channel_id}>
                                <TableCell>
                                  {item.channel_name || item.channel_id}
                                </TableCell>
                                <TableCell>
                                  <ScorePill value={item.health_score} />
                                </TableCell>
                                <TableCell>
                                  <PercentBar
                                    value={item.success_rate}
                                    total={item.total_count}
                                  />
                                </TableCell>
                                <TableCell>
                                  <PercentBar
                                    value={item.recent_success_rate}
                                    total={item.recent_total_count}
                                  />
                                </TableCell>
                                <TableCell>
                                  <ScorePill value={item.effective_priority} />
                                </TableCell>
                                <TableCell>{fmtMs(item)}</TableCell>
                                <TableCell>
                                  <TrendBars item={item} />
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                      <MonitorPagination
                        page={tablePage('health-scores')}
                        total={healthScores.length}
                        onPageChange={(page) =>
                          setTablePage('health-scores', page)
                        }
                      />
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value='dispatch' className='mt-4 space-y-4'>
                  <div className='grid gap-4 md:grid-cols-3'>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('Unified health dispatch')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className='text-2xl font-black'>
                          {settings.dynamic_priority_enabled
                            ? t('Enabled')
                            : t('Disabled')}
                        </div>
                        <div className='text-muted-foreground text-xs'>
                          {t('Success rate first, latency second')}
                        </div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('Diverting')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {dispatchingCount}
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className='pb-2'>
                        <CardTitle className='text-sm'>
                          {t('Manual fuse')}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='text-2xl font-black'>
                        {fusedCount}
                      </CardContent>
                    </Card>
                  </div>
                  <div className='overflow-x-auto rounded-lg border'>
                    <Table className='min-w-[1200px]'>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('Channel')}</TableHead>
                          <TableHead>{t('Health dispatch')}</TableHead>
                          <TableHead>{t('Dispatch status')}</TableHead>
                          <TableHead>{t('Traffic share')}</TableHead>
                          <TableHead>{t('Dispatch score')}</TableHead>
                          <TableHead>{t('Average response')}</TableHead>
                          <TableHead>{t('Reason')}</TableHead>
                          <TableHead className='text-right'>
                            {t('Actions')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {dispatchRows.map((item) => (
                          <TableRow key={item.channel_id}>
                            <TableCell>
                              <div className='font-semibold'>
                                #{item.channel_id} {item.channel_name || '-'}
                              </div>
                              <div className='text-muted-foreground max-w-60 truncate text-xs'>
                                {item.group || '-'}
                              </div>
                            </TableCell>
                            <TableCell>
                              <FlowRole item={item} t={t} />
                            </TableCell>
                            <TableCell>
                              <DispatchBadge item={item} t={t} />
                            </TableCell>
                            <TableCell>
                              {Number(item.traffic_share || 0)}%
                            </TableCell>
                            <TableCell>
                              <ScorePill
                                value={
                                  item.dispatch_score ?? item.effective_priority
                                }
                              />
                            </TableCell>
                            <TableCell>{fmtMs(item)}</TableCell>
                            <TableCell className='max-w-xl truncate'>
                              {item.dispatch_reason || '-'}
                            </TableCell>
                            <TableCell className='text-right'>
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  render={
                                    <Button size='sm' variant='outline'>
                                      {t('Actions')}
                                    </Button>
                                  }
                                />
                                <DropdownMenuContent align='end'>
                                  {isDispatchExcluded(item) ? (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleChannelAction(
                                          item,
                                          isAutoDispatchBlocked(item)
                                            ? 'reset'
                                            : 'restore'
                                        )
                                      }
                                    >
                                      {isAutoDispatchBlocked(item)
                                        ? t('Reset and restore dispatch')
                                        : t('Restore permanent block')}
                                    </DropdownMenuItem>
                                  ) : null}
                                  {!isDispatchExcluded(item) &&
                                  !item.manual_fused ? (
                                    <>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleChannelAction(item, 'fuse_5m')
                                        }
                                      >
                                        {t('Fuse 5m')}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleChannelAction(item, 'fuse_30m')
                                        }
                                      >
                                        {t('Fuse 30m')}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleChannelAction(item, 'fuse_1h')
                                        }
                                      >
                                        {t('Fuse 1h')}
                                      </DropdownMenuItem>
                                    </>
                                  ) : null}
                                  {item.manual_fused ? (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleChannelAction(item, 'unfuse')
                                      }
                                    >
                                      {t('Unfuse')}
                                    </DropdownMenuItem>
                                  ) : null}
                                  {canPermanentlyBlock(item) ? (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        variant='destructive'
                                        onClick={() =>
                                          handleChannelAction(item, 'block')
                                        }
                                      >
                                        {t('Permanent block')}
                                      </DropdownMenuItem>
                                    </>
                                  ) : null}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <MonitorPagination
                    page={tablePage('dispatch')}
                    total={orderedChannels.length}
                    onPageChange={(page) => setTablePage('dispatch', page)}
                  />
                  <Card>
                    <CardHeader>
                      <CardTitle>{t('Auto test task')}</CardTitle>
                    </CardHeader>
                    <CardContent className='grid gap-4 md:grid-cols-3'>
                      <div className='flex items-center gap-3 rounded-lg border p-3'>
                        <Switch
                          checked={autoTestEnabled}
                          onCheckedChange={(v) =>
                            setAutoTestEnabled(Boolean(v))
                          }
                        />
                        <div>
                          <div className='font-semibold'>
                            {t('Page auto test')}
                          </div>
                          <div className='text-muted-foreground text-xs'>
                            {autoTestEnabled ? t('Enabled') : t('Disabled')}
                          </div>
                        </div>
                      </div>
                      <div className='space-y-2'>
                        <Label>{t('Test interval')}</Label>
                        <Select
                          value={String(autoTestInterval)}
                          onValueChange={(v) =>
                            setAutoTestInterval(Number(v || 10))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {[5, 10, 30, 60].map((item) => (
                                <SelectItem key={item} value={String(item)}>
                                  {item} {t('Minutes')}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className='space-y-2'>
                        <Label>{t('Last triggered')}</Label>
                        <div className='rounded-lg border px-3 py-2 text-sm'>
                          {autoTestLastRun
                            ? fmtTime(autoTestLastRun)
                            : t('Not triggered yet')}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value='history' className='mt-4 space-y-4'>
                  <Card>
                    <CardContent className='pt-6'>
                      <div className='flex flex-wrap items-center gap-3'>
                        <Label>{t('Select channel')}</Label>
                        <Select
                          value={String(historyChannel?.channel_id || '')}
                          onValueChange={(v) =>
                            setHistoryChannelId(Number(v || 0))
                          }
                        >
                          <SelectTrigger className='w-[320px]'>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {visibleChannels.map((item) => (
                                <SelectItem
                                  key={item.channel_id}
                                  value={String(item.channel_id)}
                                >
                                  #{item.channel_id} {item.channel_name || '-'}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        <Button variant='outline' onClick={refreshAll}>
                          {t('Refresh')}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                  {historyChannel ? (
                    <Card>
                      <CardHeader>
                        <CardTitle>
                          {t('History trend')}: #{historyChannel.channel_id}{' '}
                          {historyChannel.channel_name || ''}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className='space-y-4'>
                        <div className='grid gap-4 md:grid-cols-4'>
                          <Card>
                            <CardHeader className='pb-2'>
                              <CardTitle className='text-sm'>
                                {t('Success Rate')}
                              </CardTitle>
                            </CardHeader>
                            <CardContent>
                              <PercentBar
                                value={historyChannel.success_rate}
                                total={historyChannel.total_count}
                              />
                            </CardContent>
                          </Card>
                          <Card>
                            <CardHeader className='pb-2'>
                              <CardTitle className='text-sm'>
                                {t('5-minute success rate')}
                              </CardTitle>
                            </CardHeader>
                            <CardContent>
                              <PercentBar
                                value={historyChannel.recent_success_rate}
                                total={historyChannel.recent_total_count}
                              />
                            </CardContent>
                          </Card>
                          <Card>
                            <CardHeader className='pb-2'>
                              <CardTitle className='text-sm'>
                                {t('Window requests')}
                              </CardTitle>
                            </CardHeader>
                            <CardContent className='text-2xl font-black'>
                              {historyChannel.total_count || 0}
                            </CardContent>
                          </Card>
                          <Card>
                            <CardHeader className='pb-2'>
                              <CardTitle className='text-sm'>
                                {t('Failed requests')}
                              </CardTitle>
                            </CardHeader>
                            <CardContent className='text-2xl font-black'>
                              {historyChannel.error_count || 0}
                            </CardContent>
                          </Card>
                        </div>
                        <div className='rounded-lg border p-4'>
                          <div className='mb-3 font-semibold'>
                            {t('Last hour 5-minute trend')}
                          </div>
                          <TrendBars item={historyChannel} />
                        </div>
                      </CardContent>
                    </Card>
                  ) : null}
                </TabsContent>

                <TabsContent value='settings' className='mt-4 space-y-4'>
                  <div className='grid gap-4 md:grid-cols-4'>
                    <div className='space-y-2'>
                      <Label>{t('Priority strategy')}</Label>
                      <Select
                        value={settings.priority_strategy || 'stability'}
                        onValueChange={(value) =>
                          setSettings((s) => ({
                            ...s,
                            priority_strategy: String(value || 'stability'),
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value='stability'>
                            {t('Stability priority')}
                          </SelectItem>
                          <SelectItem value='manual'>
                            {t('Manual priority')}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Enable dynamic priority')}</Label>
                      <div className='flex h-10 items-center gap-2 rounded-lg border px-3'>
                        <Switch
                          checked={settings.dynamic_priority_enabled}
                          onCheckedChange={(value) =>
                            setSettings((s) => ({
                              ...s,
                              dynamic_priority_enabled: Boolean(value),
                            }))
                          }
                        />
                        <span className='text-sm'>
                          {settings.dynamic_priority_enabled
                            ? t('Enabled')
                            : t('Disabled')}
                        </span>
                      </div>
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Window minutes')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={settings.dynamic_priority_window_minutes}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            dynamic_priority_window_minutes: Number(
                              e.target.value || 0
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Priority min samples')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={settings.dynamic_priority_min_samples}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            dynamic_priority_min_samples: Number(
                              e.target.value || 1
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Priority min errors')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={settings.dynamic_priority_min_errors}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            dynamic_priority_min_errors: Number(
                              e.target.value || 1
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Slow threshold seconds')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={settings.slow_threshold_seconds}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            slow_threshold_seconds: Number(e.target.value || 0),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Failure threshold')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={settings.failure_threshold}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            failure_threshold: Number(e.target.value || 0),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('High balance USD')}</Label>
                      <Input
                        type='number'
                        min={0}
                        value={settings.high_balance_usd}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            high_balance_usd: Number(e.target.value || 0),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Balance insufficient block')}</Label>
                      <div className='flex h-10 items-center gap-2 rounded-lg border px-3'>
                        <Switch
                          checked={settings.balance_insufficient_block_enabled}
                          onCheckedChange={(v) =>
                            setSettings((s) => ({
                              ...s,
                              balance_insufficient_block_enabled: Boolean(v),
                            }))
                          }
                        />
                        <span className='text-sm'>
                          {settings.balance_insufficient_block_enabled
                            ? t('Enabled')
                            : t('Disabled')}
                        </span>
                      </div>
                    </div>
                    <div className='space-y-2 md:col-span-2'>
                      <Label>{t('Balance insufficient keywords')}</Label>
                      <Textarea
                        rows={3}
                        className='min-h-24 resize-y rounded-[6px] text-xs whitespace-pre-wrap'
                        value={(
                          settings.balance_insufficient_keywords || []
                        ).join('\n')}
                        onChange={(e) =>
                          updateBalanceInsufficientKeywords(
                            parseEditableLines(e.target.value)
                          )
                        }
                      />
                      <p className='text-muted-foreground text-xs'>
                        {t(
                          'These keywords are included in HTTP 403 balance detection. Enter one keyword per line.'
                        )}
                      </p>
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Balance 403 failure threshold')}</Label>
                      <Input
                        type='number'
                        min={1}
                        max={1000}
                        value={settings.balance_403_failure_threshold}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            balance_403_failure_threshold: Number(
                              e.target.value || 1
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Balance 403 failure window (seconds)')}</Label>
                      <Input
                        type='number'
                        min={1}
                        max={86400}
                        value={settings.balance_403_failure_window_seconds}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            balance_403_failure_window_seconds: Number(
                              e.target.value || 1
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Fast recovery probe attempts')}</Label>
                      <Input
                        type='number'
                        min={1}
                        max={1000}
                        value={settings.balance_403_fast_probe_limit}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            balance_403_fast_probe_limit: Number(
                              e.target.value || 1
                            ),
                          }))
                        }
                      />
                      <p className='text-muted-foreground text-xs'>
                        {t(
                          'Sub2API and New API balances are checked after one minute and then every minute. A positive balance restores traffic. Other channels are tested immediately and every 5 seconds. Repeated failures extend the interval to 10 minutes.'
                        )}
                      </p>
                    </div>
                    <div className='space-y-2'>
                      <Label>
                        {t('Enable temporary blocking after HTTP 429')}
                      </Label>
                      <div className='flex h-10 items-center gap-2 rounded-lg border px-3'>
                        <Switch
                          checked={
                            settings.rate_limit_429_temporary_block_enabled
                          }
                          onCheckedChange={(v) =>
                            setSettings((s) => ({
                              ...s,
                              rate_limit_429_temporary_block_enabled:
                                Boolean(v),
                            }))
                          }
                        />
                        <span className='text-sm'>
                          {settings.rate_limit_429_temporary_block_enabled
                            ? t('Enabled')
                            : t('Disabled')}
                        </span>
                      </div>
                      <p className='text-muted-foreground text-xs'>
                        {t(
                          'The channel will be tested every 30 seconds and restored after a non-429 result'
                        )}
                      </p>
                    </div>
                  </div>
                  <Card>
                    <CardHeader className='pb-3'>
                      <CardTitle className='text-base'>
                        {t('Unified health dispatch')}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className='text-muted-foreground text-sm'>
                        {t(
                          'All available channels enter one health pool. Scheduling uses smoothed success rate first and response latency second.'
                        )}
                      </p>
                    </CardContent>
                  </Card>
                  <div className='grid gap-4 md:grid-cols-3'>
                    <div className='space-y-2'>
                      <Label>{t('Slow response level 1')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={secondsFromMs(
                          settings.main_flow_slow_level1_ms,
                          20
                        )}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            main_flow_slow_level1_ms: msFromSeconds(
                              e.target.value,
                              20
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Slow response level 2')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={secondsFromMs(
                          settings.main_flow_slow_level2_ms,
                          40
                        )}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            main_flow_slow_level2_ms: msFromSeconds(
                              e.target.value,
                              40
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Slow response level 3')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={secondsFromMs(
                          settings.main_flow_slow_level3_ms,
                          60
                        )}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            main_flow_slow_level3_ms: msFromSeconds(
                              e.target.value,
                              60
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Slow response level 4')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={secondsFromMs(
                          settings.main_flow_slow_level4_ms,
                          70
                        )}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            main_flow_slow_level4_ms: msFromSeconds(
                              e.target.value,
                              70
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>{t('Slow response block')}</Label>
                      <Input
                        type='number'
                        min={1}
                        value={secondsFromMs(
                          settings.main_flow_slow_block_ms,
                          100
                        )}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            main_flow_slow_block_ms: msFromSeconds(
                              e.target.value,
                              100
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='space-y-2'>
                      <Label>
                        {t('Main flow slow response baseline (seconds)')}
                      </Label>
                      <Input
                        type='number'
                        min={1}
                        value={secondsFromMs(
                          settings.main_flow_slow_response_ms,
                          60
                        )}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            main_flow_slow_response_ms: msFromSeconds(
                              e.target.value,
                              60
                            ),
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className='grid gap-4 md:grid-cols-2'>
                    <div className='space-y-2'>
                      <Label>{t('Latency exempt models')}</Label>
                      <Textarea
                        rows={4}
                        value={listText(settings.latency_exempt_models)}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            latency_exempt_models: parseEditableLines(
                              e.target.value
                            ),
                          }))
                        }
                      />
                    </div>
                    <div className='bg-muted/20 rounded-lg border p-3 text-sm'>
                      <div className='font-semibold'>{t('Dispatch rules')}</div>
                      <p className='text-muted-foreground mt-1'>
                        {t(
                          'Healthy channels are selected by flow role, load, and priority. Channels with high errors, insufficient balance, a matched block, or priority below 0 are excluded; slow responses reduce priority at 20/40/60/70 seconds and stop dispatch at 100 seconds.'
                        )}
                      </p>
                    </div>
                  </div>
                  <div className='flex flex-wrap gap-2'>
                    <Button disabled={busy} onClick={saveSettings}>
                      <Settings2 className='size-4' />
                      {t('Save settings')}
                    </Button>
                    <Button
                      variant='outline'
                      disabled={busy}
                      onClick={resetSettings}
                    >
                      <RotateCcw className='size-4' />
                      {t('Reset to defaults')}
                    </Button>
                    <Button
                      variant='outline'
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await ensureSuccess(
                            fetchUpstreamRatios(),
                            t('Operation failed')
                          )
                          toast.success(t('Upstream ratios fetched'))
                          await refreshAll()
                        })
                      }
                    >
                      <RefreshCw className='size-4' />
                      {t('Fetch upstream ratios')}
                    </Button>
                  </div>
                </TabsContent>
                <TabsContent value='code' className='mt-4 space-y-3'>
                  <div className='space-y-3 rounded-md border border-blue-200 bg-blue-50/70 p-3 text-sm dark:border-blue-900 dark:bg-blue-950/20'>
                    <p>
                      {t(
                        'Configure upstream error matching rules. When the status code and any keyword match, the downstream status and message are replaced; enabling matched blocking also sets the channel priority to -1.'
                      )}
                    </p>
                    <div className='flex flex-wrap gap-2'>
                      <Button size='sm' onClick={addUpstreamRule}>
                        {t('Add rule')}
                      </Button>
                      <Button size='sm' disabled={busy} onClick={saveSettings}>
                        <Settings2 className='size-4' />
                        {t('Save code configuration')}
                      </Button>
                      <Button
                        size='sm'
                        variant='outline'
                        disabled={busy}
                        onClick={() => void settingsQuery.refetch()}
                      >
                        {t('Reload')}
                      </Button>
                    </div>
                  </div>

                  <div className='space-y-2 rounded-md border p-3'>
                    <Label>{t('System default balance keywords')}</Label>
                    <Textarea
                      rows={3}
                      className='min-h-24 resize-y rounded-[6px] text-xs whitespace-pre-wrap'
                      value={(
                        settings.balance_insufficient_keywords || []
                      ).join('\n')}
                      onChange={(e) =>
                        updateBalanceInsufficientKeywords(
                          parseEditableLines(e.target.value)
                        )
                      }
                    />
                    <p className='text-muted-foreground text-xs'>
                      {t(
                        'These keywords are included in HTTP 403 balance detection. Enter one keyword per line.'
                      )}
                    </p>
                  </div>

                  <div className='overflow-x-auto rounded-md border'>
                    <Table className='min-w-[1460px] table-fixed text-xs'>
                      <TableHeader>
                        <TableRow>
                          <TableHead className='w-[72px] text-center'>
                            {t('Enabled')}
                          </TableHead>
                          <TableHead className='w-[210px]'>
                            {t('Rule name')}
                          </TableHead>
                          <TableHead className='w-[150px]'>
                            {t('Status codes')}
                          </TableHead>
                          <TableHead className='w-[320px]'>
                            {t('Keywords (any match)')}
                          </TableHead>
                          <TableHead className='w-[430px]'>
                            {t('Return to client')}
                          </TableHead>
                          <TableHead className='w-[150px] text-center'>
                            {t('Matched block')}
                          </TableHead>
                          <TableHead className='w-[88px] text-center'>
                            {t('Actions')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(settings.upstream_error_match_rules || []).map(
                          (rule, index) => (
                            <TableRow key={rule.id || index}>
                              <TableCell className='text-center align-top'>
                                <Switch
                                  aria-label={`${t('Enable rule')} ${rule.name || index + 1}`}
                                  checked={rule.enabled !== false}
                                  onCheckedChange={(v) =>
                                    updateUpstreamRule(index, {
                                      enabled: Boolean(v),
                                    })
                                  }
                                />
                              </TableCell>
                              <TableCell className='align-top'>
                                <div className='flex items-center gap-1.5'>
                                  <Input
                                    className='h-8 rounded-[6px] text-xs'
                                    value={rule.name || ''}
                                    onChange={(e) =>
                                      updateUpstreamRule(index, {
                                        name: e.target.value,
                                      })
                                    }
                                  />
                                  {rule.id ===
                                  'upstream-precharge-insufficient' ? (
                                    <Badge
                                      variant='secondary'
                                      className='shrink-0 rounded-[4px]'
                                    >
                                      {t('Built-in default')}
                                    </Badge>
                                  ) : null}
                                </div>
                              </TableCell>
                              <TableCell className='align-top'>
                                <Input
                                  className='h-8 rounded-[6px] text-xs'
                                  placeholder='403,429,502'
                                  inputMode='numeric'
                                  value={
                                    statusCodeInputs[
                                      rule.id || String(index)
                                    ] ?? (rule.status_codes || []).join(',')
                                  }
                                  onChange={(e) =>
                                    updateStatusCodeInput(
                                      index,
                                      rule,
                                      e.target.value
                                    )
                                  }
                                  onBlur={() =>
                                    finishStatusCodeInput(index, rule)
                                  }
                                />
                              </TableCell>
                              <TableCell className='align-top'>
                                <Textarea
                                  rows={2}
                                  className='min-h-20 resize-y rounded-[6px] text-xs whitespace-pre-wrap'
                                  placeholder={t(
                                    'Enter multiple keywords separated by new lines'
                                  )}
                                  value={(rule.keywords || []).join('\n')}
                                  onChange={(e) =>
                                    updateUpstreamRule(index, {
                                      keywords: parseEditableLines(
                                        e.target.value
                                      ),
                                    })
                                  }
                                />
                              </TableCell>
                              <TableCell className='align-top'>
                                <div className='flex items-start gap-2'>
                                  <Input
                                    type='number'
                                    min={400}
                                    max={599}
                                    className='h-8 w-24 shrink-0 rounded-[6px] text-xs'
                                    value={rule.return_status || 502}
                                    onChange={(e) =>
                                      updateUpstreamRule(index, {
                                        return_status: Number(
                                          e.target.value || 502
                                        ),
                                      })
                                    }
                                  />
                                  <Textarea
                                    rows={2}
                                    className='min-h-20 flex-1 resize-y rounded-[6px] text-xs whitespace-pre-wrap'
                                    value={rule.return_message || ''}
                                    onChange={(e) =>
                                      updateUpstreamRule(index, {
                                        return_message: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                              </TableCell>
                              <TableCell className='text-center align-top'>
                                <div className='flex flex-col items-center gap-1.5'>
                                  <Switch
                                    aria-label={`${t('Block channel when matched')} ${rule.name || index + 1}`}
                                    checked={rule.disable_channel === true}
                                    onCheckedChange={(v) =>
                                      updateUpstreamRule(index, {
                                        disable_channel: Boolean(v),
                                      })
                                    }
                                  />
                                  <span className='text-muted-foreground leading-4'>
                                    {rule.disable_channel
                                      ? t('Set priority to -1')
                                      : t('Replace response only')}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className='text-center align-top'>
                                <Button
                                  type='button'
                                  size='icon-sm'
                                  variant='destructive'
                                  aria-label={`${t('Delete rule')} ${rule.name || index + 1}`}
                                  title={t('Delete rule')}
                                  onClick={() => deleteUpstreamRule(index)}
                                >
                                  <Trash2 className='size-4' />
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        )}
                        {(settings.upstream_error_match_rules || []).length ===
                        0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={7}
                              className='text-muted-foreground h-24 text-center text-sm'
                            >
                              {t('No rules yet. Add a rule and save it.')}
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
        {renameTarget && (
          <RenameChannelDialog
            key={renameTarget.channel_id}
            name={renameTarget.channel_name || ''}
            onClose={() => editChannelName(null)}
            onSave={(name) => saveChannelName(renameTarget.channel_id, name)}
          />
        )}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
