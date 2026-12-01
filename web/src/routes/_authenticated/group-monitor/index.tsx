/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

// @ts-nocheck
import { createFileRoute } from '@tanstack/react-router'
import { Activity, Clock3, Layers3, Timer, TriangleAlert } from 'lucide-react'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ReactDOM from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { getSuccessRateDotClass } from '@/features/performance-metrics/lib/format'
import { useStatus } from '@/hooks/use-status'
import { api } from '@/lib/api'
import { getGroupDisplayName as getLocalizedGroupDisplayName } from '@/lib/group-display'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

export const Route = createFileRoute('/_authenticated/group-monitor/')({
  component: GroupMonitorEntry,
})

const API = {
  get: (url) =>
    api.get(url, { skipErrorHandler: true, disableDuplicate: true }),
  put: (url, data) => api.put(url, data, { skipErrorHandler: true }),
}

const showError = (message) => toast.error(String(message || 'Failed to load'))
const showSuccess = (message) => toast.success(String(message || 'Saved'))

const GROUP_MONITOR_EN_FALLBACK = {
  '12\u5c0f\u65f6': '12h',
  '12\u5c0f\u65f6\u524d': '12h ago',
  '1\u5c0f\u65f6': '1h',
  '24\u5c0f\u65f6': '24h',
  '24\u5c0f\u65f6\u524d': '24h ago',
  '30\u5206\u949f\u524d': '30 min ago',
  '3\u5c0f\u65f6\u524d': '3h ago',
  '60\u5206\u949f\u524d': '60 min ago',
  '6\u5c0f\u65f6': '6h',
  '6\u5c0f\u65f6\u524d': '6h ago',
  '\u4e25\u91cd': 'Critical',
  '\u4e2a\u5206\u7ec4': 'groups',
  '\u4fdd\u5b58\u4e2d...': 'Saving...',
  '\u4fdd\u5b58\u914d\u7f6e': 'Save settings',
  '\u4fdd\u5b58\u914d\u7f6e\u5931\u8d25': 'Failed to save config',
  '\u5168\u90e8\u5206\u7ec4': 'All groups',
  '\u516c\u5f00\u53ef\u89c1': 'Public visible',
  '\u5171': 'Total',
  '\u5171\u76d1\u63a7': 'Monitoring',
  '\u5206\u7ec4\u54cd\u5e94\u7f13\u6162': 'Group response is slow',
  '\u5206\u7ec4\u72b6\u6001\u5206\u5e03': 'Group status distribution',
  '\u5206\u7ec4\u72b6\u6001\u76d1\u63a7': 'Group monitor',
  '\u5206\u7ec4\u9519\u8bef\u7387\u8fc7\u9ad8': 'Group error rate too high',
  '\u5206\u949f': 'minute',
  '\u5206\u949f\u524d': 'min ago',
  '\u5237\u65b0\u95f4\u9694\uff08\u79d2\uff09': 'Refresh interval (seconds)',
  '\u544a\u8b66\u6570\u91cf': 'Alert count',
  '\u544a\u8b66\u901a\u77e5': 'Alerts',
  '\u5931\u8d25': 'Failed',
  '\u5931\u8d25\u6b21\u6570': 'Failure count',
  '\u5931\u8d25\u8bf7\u6c42': 'Failed requests',
  '\u5b58\u5728\u5f02\u5e38\u5206\u7ec4': 'Some groups are unhealthy',
  '\u5c0f\u65f6\u524d': 'h ago',
  '\u5c55\u5f00\u6a21\u578b\u8be6\u60c5': 'Show model details',
  '\u5e73\u5747\u54cd\u5e94\u65f6\u95f4': 'Average response time',
  '\u5f00\u542f\u540e\u666e\u901a\u7528\u6237\u4e5f\u53ef\u67e5\u770b':
    'Enabled for all users',
  '\u5f00\u542f\u540e\u666e\u901a\u7528\u6237\u53ef\u5c55\u5f00\u67e5\u770b\u6a21\u578b\u8be6\u60c5':
    'When enabled, regular users can expand model details',
  '\u5f02\u5e38': 'Unhealthy',
  '\u6027\u80fd\u4e00\u822c': 'Moderate performance',
  '\u603b\u4f53\u72b6\u6001': 'Overall status',
  '\u603b\u5206\u7ec4\u6570': 'Total groups',
  '\u603b\u8bf7\u6c42': 'Total requests',
  '\u6210\u529f': 'Success',
  '\u53ef\u7528\u7387': 'Availability',
  '\u53ef\u7528\u7387\u5206\u5e03\u5360\u6bd4': 'Availability distribution',
  '\u6309\u6210\u529f\u8bf7\u6c42\u8ba1\u7b97':
    'Calculated by successful requests',
  '\u6309\u65f6\u95f4\u805a\u5408\u8bf7\u6c42\u3001\u5931\u8d25\u548c\u53ef\u7528\u7387\u53d8\u5316':
    'Aggregated request, failure, and availability trends by time',
  '\u641c\u7d22\u5206\u7ec4\u540d\u79f0...': 'Search group names...',
  '\u6536\u8d77\u6a21\u578b\u8be6\u60c5': 'Hide model details',
  '\u6574\u4f53\u53ef\u7528\u7387': 'Overall availability',
  '\u65f6\u95f4\u7c92\u5ea6': 'Time range',
  '\u6682\u65e0\u544a\u8b66': 'No alerts',
  '\u6682\u65e0\u6570\u636e': 'No data',
  '\u6682\u65e0\u76d1\u63a7\u6570\u636e': 'No monitoring data yet',
  '\u6682\u65e0\u76d1\u63a7\u6570\u636e\uff0c\u8bf7\u5728\u4e0b\u65b9\u914d\u7f6e\u8981\u76d1\u63a7\u7684\u5206\u7ec4\u540e\u4fdd\u5b58':
    'No monitoring data yet. Configure the groups below and save.',
  '\u6682\u65e0\u8bf7\u6c42': 'No requests yet',
  '\u6700\u540e\u66f4\u65b0': 'Last updated',
  '\u6700\u5c11 10 \u79d2': 'At least 10 seconds',
  '\u6b21': 'times',
  '\u72b6\u6001\u5f02\u5e38': 'Unhealthy',
  '\u72b6\u6001\u6982\u89c8': 'Status overview',
  '\u72b6\u6001\u7f13\u6162': 'Slow status',
  '\u72b6\u6001\u964d\u7ea7': 'Degraded',
  '\u73b0\u5728': 'now',
  '\u7528\u6237\u6253\u5f00\u9875\u9762\u65f6\u9ed8\u8ba4\u663e\u793a\u7684\u65f6\u95f4\u8303\u56f4':
    'Default range when opening the page',
  '\u7528\u6237\u7aef\u6a21\u578b\u8be6\u60c5': 'Model details on user side',
  '\u76d1\u63a7\u5206\u7ec4': 'Monitored groups',
  '\u76d1\u63a7\u8bf4\u660e':
    'No monitored data yet. Configure groups below and save.',
  '\u76d1\u63a7\u914d\u7f6e': 'Monitor settings',
  '\u79d2': 'second',
  '\u7b49\u5f85\u65b0\u7684\u8bf7\u6c42\u6570\u636e':
    'Waiting for new request data',
  '\u7b49\u5f85\u8bf7\u6c42\u6570\u636e': 'Waiting for request data',
  '\u7cfb\u7edf\u8fd0\u884c\u6b63\u5e38': 'System is healthy',
  '\u81ea\u52a8\u5237\u65b0': 'Auto refresh',
  '\u826f\u597d': 'Healthy',
  '\u83b7\u53d6\u5206\u7ec4\u76d1\u63a7\u6570\u636e\u5931\u8d25':
    'Failed to load group monitor data',
  '\u83b7\u53d6\u914d\u7f6e\u5931\u8d25': 'Failed to load config',
  '\u8b66\u544a': 'Warning',
  '\u8bf7\u6c42\u8d8b\u52bf': 'Request trends',
  '\u8fd0\u884c\u826f\u597d': 'Healthy',
  '\u8fd1': 'Last',
  '\u9009\u62e9\u8981\u76d1\u63a7\u7684\u5206\u7ec4':
    'Select groups to monitor',
  '\u90e8\u5206\u5206\u7ec4\u964d\u7ea7': 'Some groups are degraded',
  '\u914d\u7f6e\u5df2\u4fdd\u5b58': 'Config saved',
  '\u964d\u7ea7': 'Degraded',
  '\u9ed8\u8ba4\u65f6\u95f4\u7a97\u53e3': 'Default time window',
  '45\u5206\u949f\u524d': '45 min ago',
  '15\u5206\u949f\u524d': '15 min ago',
  '4.5\u5c0f\u65f6\u524d': '4.5h ago',
  '1.5\u5c0f\u65f6\u524d': '1.5h ago',
  '9\u5c0f\u65f6\u524d': '9h ago',
  '18\u5c0f\u65f6\u524d': '18h ago',
  '\u65e0\u8bf7\u6c42': 'No requests',
  '\u8fd0\u884c\u6b63\u5e38': 'Healthy',
}

const hasCjkText = (value) =>
  /[\u3400-\u9fff\uf900-\ufaff]/.test(String(value || ''))

const normalizeLanguageCode = (language = '') =>
  String(language || '')
    .toLowerCase()
    .replace('_', '-')

const isChineseGroupLanguage = (language = '') =>
  normalizeLanguageCode(language).startsWith('zh')

const joinNumberText = (value, text) =>
  hasCjkText(text) ? `${value}${text}` : `${value} ${text}`
const pluralizeUnit = (value, unit) => {
  if (hasCjkText(unit)) return unit
  if (Number(value) === 1) return unit
  if (unit === 'minute') return 'minutes'
  if (unit === 'second') return 'seconds'
  return unit
}

function useGroupMonitorTranslation() {
  const translation = useTranslation()
  const language =
    translation.i18n?.resolvedLanguage || translation.i18n?.language || 'en'
  const chinese = isChineseGroupLanguage(language)
  const japanese = normalizeLanguageCode(language).startsWith('ja')
  const safeT = useCallback(
    (key, options) => {
      const translated = translation.t(key, options)
      if (
        !chinese &&
        (!translated ||
          translated === key ||
          (!japanese && hasCjkText(translated)))
      ) {
        return GROUP_MONITOR_EN_FALLBACK[key] || key
      }
      return translated
    },
    [translation.t, chinese, japanese]
  )
  return { ...translation, t: safeT }
}

function NativeSelect({
  value,
  onChange,
  optionList = [],
  multiple = false,
  placeholder = '',
  style = {},
  className = '',
  disabled = false,
}) {
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef(null)
  const options = Array.isArray(optionList) ? optionList : []
  const currentValue = multiple
    ? Array.isArray(value)
      ? value
      : []
    : (value ?? '')

  useEffect(() => {
    if (!multiple || !open) return undefined
    const onPointerDown = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [multiple, open])

  if (multiple) {
    const selectedSet = new Set(currentValue.map(String))
    const selectedOptions = options.filter((option) =>
      selectedSet.has(String(option.value))
    )
    const selectedText =
      selectedOptions.length > 0
        ? selectedOptions.map((option) => option.label).join(', ')
        : placeholder
    const toggleOption = (optionValue) => {
      if (disabled) return
      const valueText = String(optionValue)
      const next = selectedSet.has(valueText)
        ? currentValue.filter((item) => String(item) !== valueText)
        : [...currentValue, optionValue]
      onChange?.(next)
    }
    return (
      <div
        ref={wrapperRef}
        className={`relative min-w-0 ${className}`}
        style={style}
      >
        <button
          type='button'
          disabled={disabled}
          onClick={() => setOpen((next) => !next)}
          className='gm-control border-input bg-background text-foreground focus:border-ring focus:ring-ring/25 flex min-h-10 w-full min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold shadow-sm transition outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60'
        >
          <span
            className={`min-w-0 flex-1 truncate ${selectedOptions.length ? '' : 'text-muted-foreground/70'}`}
          >
            {selectedText}
          </span>
          <svg
            className={`text-muted-foreground h-4 w-4 shrink-0 transition ${open ? 'rotate-180' : ''}`}
            viewBox='0 0 24 24'
            fill='none'
            stroke='currentColor'
            strokeWidth='2.4'
            strokeLinecap='round'
            strokeLinejoin='round'
          >
            <path d='m6 9 6 6 6-6' />
          </svg>
        </button>
        {open && (
          <div className='border-border bg-popover text-popover-foreground absolute top-[calc(100%+6px)] right-0 left-0 z-50 max-h-72 overflow-auto rounded-xl border p-2 shadow-xl'>
            {options.length === 0 ? (
              <div className='text-muted-foreground px-3 py-2 text-sm'>
                {placeholder}
              </div>
            ) : (
              options.map((option) => {
                const checked = selectedSet.has(String(option.value))
                return (
                  <button
                    type='button'
                    key={String(option.value)}
                    onClick={() => toggleOption(option.value)}
                    className={`hover:bg-muted flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${checked ? 'bg-muted text-foreground' : 'text-muted-foreground'}`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}
                    >
                      {checked && (
                        <svg
                          className='h-3 w-3'
                          viewBox='0 0 24 24'
                          fill='none'
                          stroke='currentColor'
                          strokeWidth='3'
                          strokeLinecap='round'
                          strokeLinejoin='round'
                        >
                          <path d='m5 12 4 4L19 6' />
                        </svg>
                      )}
                    </span>
                    <span className='min-w-0 flex-1 truncate'>
                      {option.label}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <select
      value={currentValue}
      disabled={disabled}
      onChange={(event) => onChange?.(event.currentTarget.value)}
      className={`gm-control border-input bg-background text-foreground focus:border-ring focus:ring-ring/25 h-10 min-w-0 rounded-xl border px-3 py-2 text-sm font-semibold shadow-sm transition outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      style={style}
    >
      {placeholder ? (
        <option value='' disabled>
          {placeholder}
        </option>
      ) : null}
      {options.map((option) => (
        <option key={String(option.value)} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

function NativeInputNumber({
  value,
  onChange,
  min,
  max,
  style = {},
  disabled = false,
}) {
  return (
    <input
      type='number'
      min={min}
      max={max}
      value={value ?? ''}
      disabled={disabled}
      onChange={(event) => onChange?.(Number(event.currentTarget.value))}
      className='gm-control border-input bg-background text-foreground focus:border-ring focus:ring-ring/25 h-10 min-w-0 rounded-xl border px-3 py-2 text-sm font-semibold shadow-sm transition outline-none focus:ring-4 disabled:cursor-not-allowed disabled:opacity-60'
      style={style}
    />
  )
}

function NativeSwitch({ checked, onChange, disabled = false }) {
  return (
    <button
      type='button'
      disabled={disabled}
      aria-pressed={Boolean(checked)}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-[22px] w-[42px] shrink-0 items-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-60 ${checked ? 'border-primary bg-primary' : 'border-border bg-muted'}`}
    >
      <span
        className={`bg-background block h-[18px] w-[18px] rounded-full shadow transition ${checked ? 'translate-x-[20px]' : 'translate-x-[2px]'}`}
      />
    </button>
  )
}

function Spin({ size }) {
  return (
    <span
      className={`gm-native-spin ${size === 'large' ? 'gm-native-spin-lg' : ''}`}
    />
  )
}

const Select = NativeSelect
const InputNumber = NativeInputNumber
const Switch = NativeSwitch

const getGroupDisplayName = (groupName, displayNames = {}, language = 'en') => {
  const name = String(groupName || '').trim()
  if (!name) return ''
  return getLocalizedGroupDisplayName(name, displayNames[name], language)
}
const STATUS_STYLE = {
  green: {
    blockColor: '#10b981',
    badgeBg: 'color-mix(in oklch, #10b981 12%, var(--card))',
    badgeColor: '#10b981',
    badgeBorder: 'color-mix(in oklch, #10b981 34%, var(--border))',
    dotColor: '#10b981',
    metricColor: '#10b981',
  },
  orange: {
    blockColor: '#f59e0b',
    badgeBg: 'color-mix(in oklch, #f59e0b 12%, var(--card))',
    badgeColor: '#f59e0b',
    badgeBorder: 'color-mix(in oklch, #f59e0b 34%, var(--border))',
    dotColor: '#f59e0b',
    metricColor: '#f59e0b',
  },
  red: {
    blockColor: '#ef4444',
    badgeBg: 'color-mix(in oklch, #ef4444 12%, var(--card))',
    badgeColor: '#ef4444',
    badgeBorder: 'color-mix(in oklch, #ef4444 34%, var(--border))',
    dotColor: '#ef4444',
    metricColor: '#ef4444',
  },
  empty: {
    blockColor: '#94a3b8',
    badgeBg: 'var(--muted)',
    badgeColor: 'var(--muted-foreground)',
    badgeBorder: 'var(--border)',
    dotColor: 'var(--muted-foreground)',
    metricColor: 'var(--muted-foreground)',
  },
}

const getStatusLabel = (key, t) => {
  const labels = {
    green: t('运行良好'),
    orange: t('状态降级'),
    red: t('状态异常'),
    empty: t('暂无数据'),
  }
  return labels[key] || key
}

const getWindowOptions = (t) => [
  { label: t('1小时'), value: '1h' },
  { label: t('6小时'), value: '6h' },
  { label: t('12小时'), value: '12h' },
  { label: t('24小时'), value: '24h' },
]

const getPublicWindowOptions = (t) => [
  { label: t('1小时'), value: '1h' },
  { label: t('6小时'), value: '6h' },
  { label: t('12小时'), value: '12h' },
  { label: t('24小时'), value: '24h' },
  { label: t('30天'), value: '30d' },
]

// Bucket duration in seconds for each window (must match backend windowParams)
const BUCKET_SECS = {
  '1h': 60,
  '6h': 360,
  '12h': 1800,
  '24h': 3600,
  '30d': 86400,
}
const BUCKET_COUNTS = { '1h': 60, '6h': 60, '12h': 24, '24h': 24, '30d': 30 }

// How many of the last buckets represent ~1 hour
const LAST_HOUR_BUCKETS = { '1h': 60, '6h': 10, '12h': 2, '24h': 1, '30d': 1 }

const getWindowLabel = (windowKey = '6h') => {
  const map = {
    '1h': '1H',
    '6h': '6H',
    '12h': '12H',
    '24h': '24H',
    '30d': '30D',
  }
  return map[windowKey] || '6H'
}

const getWindowRangeLabel = (windowKey, t) => {
  switch (windowKey) {
    case '1h':
      return t('最近1小时')
    case '12h':
      return t('最近12小时')
    case '24h':
      return t('最近24小时')
    default:
      return t('最近6小时')
  }
}

const makeEmptyBucket = (index) => ({
  index,
  success_count: 0,
  error_count: 0,
  total_count: 0,
  success_rate: 100,
  status: 'green',
})

const normalizeBucketsForWindow = (buckets, windowKey) => {
  const expectedCount = BUCKET_COUNTS[windowKey] || BUCKET_COUNTS['6h']
  const normalized = Array.from({ length: expectedCount }, (_, index) =>
    makeEmptyBucket(index)
  )
  ;(buckets || []).forEach((bucket, position) => {
    const index = Number.isInteger(bucket?.index) ? bucket.index : position
    if (index < 0 || index >= expectedCount) return
    normalized[index] = {
      ...makeEmptyBucket(index),
      ...bucket,
      index,
      status:
        (bucket?.total_count || 0) > 0 ? bucket?.status || 'green' : 'green',
      success_rate:
        (bucket?.total_count || 0) > 0 ? (bucket?.success_rate ?? 100) : 100,
    }
  })
  return normalized
}

const getBucketAvailabilityRate = (bucket) => {
  const requests = Number(bucket?.total_count || 0)
  if (requests <= 0) return 100
  const reportedRate = Number(bucket?.success_rate)
  if (Number.isFinite(reportedRate)) {
    return Math.min(100, Math.max(0, reportedRate))
  }
  return Math.min(
    100,
    Math.max(0, (Number(bucket?.success_count || 0) / requests) * 100)
  )
}

const getWindowTicks = (windowKey = '6h', t = (x) => x) => {
  const map = {
    '1h': ['60分钟前', '45分钟前', '30分钟前', '15分钟前', '现在'],
    '6h': ['6小时前', '4.5小时前', '3小时前', '1.5小时前', '现在'],
    '12h': ['12小时前', '9小时前', '6小时前', '3小时前', '现在'],
    '24h': ['24小时前', '18小时前', '12小时前', '6小时前', '现在'],
    '30d': ['30天前', '20天前', '10天前', '5天前', '现在'],
  }
  return (map[windowKey] || map['6h']).map((label) => t(label))
}

const formatClock = (date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

const formatBucketRange = (index, total, windowKey, baseTime, t = (x) => x) => {
  const bucketSecs = BUCKET_SECS[windowKey] || 360
  if (baseTime != null) {
    const start = new Date((baseTime + index * bucketSecs) * 1000)
    const end = new Date((baseTime + (index + 1) * bucketSecs) * 1000)
    return `${formatClock(start)} - ${formatClock(end)}`
  }
  const startAgo = Math.round(((total - index) * bucketSecs) / 60)
  const endAgo = Math.max(
    0,
    Math.round(((total - index - 1) * bucketSecs) / 60)
  )
  const fmt = (mins) =>
    mins >= 60
      ? joinNumberText(
          (mins / 60).toFixed(mins % 60 === 0 ? 0 : 1),
          t('小时前')
        )
      : mins === 0
        ? t('现在')
        : joinNumberText(mins, t('分钟前'))
  return `${fmt(startAgo)} - ${fmt(endAgo)}`
}

const getRecentHourStats = (buckets, windowKey) => {
  const lastN = LAST_HOUR_BUCKETS[windowKey] || 1
  const tail = (buckets || []).slice(-lastN)
  const totalCount = tail.reduce(
    (sum, bucket) => sum + (bucket?.total_count || 0),
    0
  )
  const successCount = tail.reduce(
    (sum, bucket) => sum + (bucket?.success_count || 0),
    0
  )
  const errorCount = tail.reduce(
    (sum, bucket) => sum + (bucket?.error_count || 0),
    0
  )

  return {
    totalCount,
    successCount,
    errorCount,
    successRate: totalCount > 0 ? (successCount / totalCount) * 100 : 100,
  }
}

const getWindowStats = (buckets, windowKey) => {
  const items = windowKey
    ? normalizeBucketsForWindow(buckets, windowKey)
    : buckets || []
  const totalCount = items.reduce(
    (sum, bucket) => sum + (bucket?.total_count || 0),
    0
  )
  const successCount = items.reduce(
    (sum, bucket) => sum + (bucket?.success_count || 0),
    0
  )
  const errorCount = items.reduce(
    (sum, bucket) => sum + (bucket?.error_count || 0),
    0
  )
  const availabilityRate = items.length
    ? items.reduce(
        (sum, bucket) => sum + getBucketAvailabilityRate(bucket),
        0
      ) / items.length
    : 100
  return {
    totalCount,
    successCount,
    errorCount,
    successRate: availabilityRate,
  }
}

function BlockTooltip({
  content,
  children,
  wrapperClassName = 'h-full flex-1',
  wrapperStyle = {},
}) {
  const [visible, setVisible] = useState(false)
  const [pos, setPos] = useState({ x: 0, y: 0 })

  const handleMouseEnter = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setPos({ x: rect.left + rect.width / 2, y: rect.top + window.scrollY })
    setVisible(true)
  }

  const tooltip =
    visible && content
      ? ReactDOM.createPortal(
          <div
            className='bg-popover text-popover-foreground pointer-events-none absolute z-[99999] min-w-[160px] -translate-x-1/2 -translate-y-full rounded-lg px-4 py-3 text-center text-[13px] leading-6 font-semibold whitespace-pre shadow-xl'
            style={{ left: pos.x, top: pos.y - 9 }}
          >
            {content}
            <div className='border-t-popover absolute bottom-[-5px] left-1/2 h-0 w-0 -translate-x-1/2 border-x-[5px] border-t-[5px] border-x-transparent' />
          </div>,
          document.body
        )
      : null

  return (
    <div
      className={wrapperClassName}
      style={wrapperStyle}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setVisible(false)}
    >
      {children}
      {tooltip}
    </div>
  )
}

function TrendMetric({ value, label, color, mini = false, sub }) {
  return (
    <div
      className={mini ? 'min-w-[68px] text-right' : 'min-w-[82px] text-right'}
    >
      <div
        className={
          mini
            ? 'text-sm leading-none font-bold tabular-nums'
            : 'text-[15px] leading-none font-bold tabular-nums'
        }
        style={{ color }}
      >
        {value}
      </div>
      <div
        className={
          mini
            ? 'text-muted-foreground/70 mt-1 text-[10px] font-medium whitespace-nowrap'
            : 'text-muted-foreground/70 mt-1 text-[11px] font-medium whitespace-nowrap'
        }
      >
        {label}
      </div>
      {sub && (
        <div className='text-muted-foreground/60 mt-0.5 text-[10px] font-medium whitespace-nowrap'>
          {sub}
        </div>
      )}
    </div>
  )
}

function TimelineBlocks({ buckets, baseTime, windowKey, mini }) {
  const { t, i18n } = useGroupMonitorTranslation()
  const bucketSecs = BUCKET_SECS[windowKey] || 1440
  const items = normalizeBucketsForWindow(buckets, windowKey)
  const squareBars = windowKey === '1h' || windowKey === '6h'

  const timeLabels = {
    '1h': [t('60分钟前'), t('30分钟前'), t('现在')],
    '6h': [t('6小时前'), t('3小时前'), t('现在')],
    '12h': [t('12小时前'), t('6小时前'), t('现在')],
    '24h': [t('24小时前'), t('12小时前'), t('现在')],
  }
  const labels = timeLabels[windowKey] || timeLabels['24h']

  const trackHeight = mini ? 20 : 32

  return (
    <div>
      {/* Track */}
      <div
        className='gm-timeline-track bg-muted/50 flex'
        style={{
          gap: mini ? 1.5 : 2,
          height: trackHeight,
          padding: mini ? 1.5 : 2,
          borderRadius: mini ? 4 : 6,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {items.map((h, i) => {
          const isEmpty = !h || h.total_count === 0
          const cfg = STATUS_STYLE[isEmpty ? 'green' : h?.status || 'green']

          let tip = ''
          if (baseTime != null) {
            const bStart = new Date((baseTime + i * bucketSecs) * 1000)
            const bEnd = new Date((baseTime + (i + 1) * bucketSecs) * 1000)
            const fmt = (d) => {
              const mo = String(d.getMonth() + 1).padStart(2, '0')
              const dd = String(d.getDate()).padStart(2, '0')
              const hh = String(d.getHours()).padStart(2, '0')
              const mm = String(d.getMinutes()).padStart(2, '0')
              return `${mo}/${dd} ${hh}:${mm}`
            }
            if (isEmpty) {
              tip = `${fmt(bStart)} - ${fmt(bEnd)}\n${t('可用率')} 100.0%`
            } else {
              const errLine = `\n${t('失败')}  ${(h.error_count || 0).toLocaleString()} ${t('次')}`
              tip = `${fmt(bStart)} - ${fmt(bEnd)}\n${t('可用率')}  ${h.success_rate.toFixed(1)}%${errLine}`
            }
          }

          return (
            <BlockTooltip key={i} content={tip}>
              <div
                style={{
                  flex: 1,
                  height: '100%',
                  background: cfg.blockColor,
                  borderRadius: squareBars ? 0 : mini ? 3 : 4,
                  cursor: 'default',
                  transition: 'all 0.2s ease',
                  opacity: 1,
                  boxShadow: isEmpty
                    ? 'none'
                    : 'inset 0 1px 0 color-mix(in oklch, var(--background) 65%, transparent)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.filter = 'brightness(0.88)'
                  e.currentTarget.style.transform = 'scaleY(1.1)'
                  e.currentTarget.style.transformOrigin = 'center'
                  e.currentTarget.style.boxShadow =
                    '0 2px 4px color-mix(in oklch, var(--foreground) 12%, transparent)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.filter = ''
                  e.currentTarget.style.transform = ''
                  e.currentTarget.style.boxShadow = isEmpty
                    ? 'none'
                    : 'inset 0 1px 0 color-mix(in oklch, var(--background) 65%, transparent)'
                }}
              />
            </BlockTooltip>
          )
        })}
      </div>
      {/* Time labels */}
      {!mini && (
        <div className='text-muted-foreground mt-2.5 flex justify-between px-1 text-xs font-medium'>
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
          <span>{labels[2]}</span>
        </div>
      )}
    </div>
  )
}

function MonitorHeroIllustration({ compact = false }) {
  const size = compact ? 'h-40 w-52' : 'h-44 w-56'
  return (
    <div
      className={`${size} border-border bg-card relative shrink-0 overflow-hidden rounded-3xl border`}
    >
      <div className='bg-muted/20 absolute inset-0' />
      <div className='border-primary/20 bg-primary/80 shadow-primary/15 absolute top-12 left-11 h-16 w-24 -skew-y-6 rounded-xl border shadow-2xl'>
        <div className='bg-primary/50 absolute inset-2 rounded-lg' />
        <svg
          className='text-primary-foreground/90 absolute top-5 left-5 h-12 w-16'
          viewBox='0 0 80 48'
          fill='none'
        >
          <path
            d='M4 34c9-15 19-15 30-2 9 10 17 8 26-7 5-8 10-11 16-10'
            stroke='currentColor'
            strokeWidth='6'
            strokeLinecap='round'
          />
        </svg>
      </div>
      <div className='bg-primary/20 absolute bottom-8 left-16 h-5 w-20 rounded-full blur-md' />
      <div className='bg-card/80 absolute bottom-12 left-20 h-9 w-12 rounded-xl shadow-sm' />
      <div className='bg-primary/35 absolute bottom-8 left-14 h-3 w-24 rounded-full' />
      <div className='bg-primary text-primary-foreground shadow-primary/15 absolute top-20 right-8 flex h-12 w-12 items-center justify-center rounded-2xl shadow-xl'>
        <svg
          className='h-7 w-7'
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          strokeWidth='3'
          strokeLinecap='round'
          strokeLinejoin='round'
        >
          <path d='m5 12 4 4L19 6' />
        </svg>
      </div>
      <span className='bg-primary/20 absolute top-7 left-8 h-3 w-3 rounded-full' />
      <span className='bg-primary/20 absolute top-9 right-14 h-2 w-2 rounded-full' />
      <span className='bg-primary/20 absolute right-20 bottom-11 h-2.5 w-2.5 rounded-full' />
    </div>
  )
}

function ShieldIllustration() {
  return (
    <div className='border-border bg-card relative hidden min-h-[190px] flex-1 items-center justify-center overflow-hidden rounded-3xl border md:flex'>
      <div className='bg-muted/20 absolute inset-0' />
      <div className='bg-muted/40 absolute bottom-8 h-8 w-36 rounded-full blur-md' />
      <div className='bg-primary/15 shadow-primary/10 relative flex h-32 w-32 items-center justify-center rounded-full shadow-2xl'>
        <svg
          className='text-primary h-24 w-24 drop-shadow-sm'
          viewBox='0 0 120 120'
          fill='none'
        >
          <path
            d='M60 10 96 24v28c0 27-15 45-36 58-21-13-36-31-36-58V24L60 10Z'
            fill='currentColor'
            opacity='.18'
          />
          <path
            d='M60 18 88 29v23c0 22-11 36-28 47-17-11-28-25-28-47V29l28-11Z'
            fill='currentColor'
            opacity='.26'
          />
          <path
            d='m43 58 12 12 25-29'
            stroke='currentColor'
            strokeWidth='9'
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        </svg>
      </div>
      <span className='bg-primary/20 absolute top-14 left-14 h-3 w-3 rounded-full' />
      <span className='bg-primary/30 absolute top-10 right-20 h-3 w-3 rounded-full' />
      <span className='bg-primary/20 absolute bottom-16 left-20 h-2.5 w-2.5 rounded-full' />
    </div>
  )
}

function SummaryMetric({ icon, iconClass, value, label, sub }) {
  return (
    <div className='flex min-w-[120px] flex-1 flex-col items-center justify-center px-3 py-2 text-center'>
      <div
        className={`text-primary-foreground mb-3 flex h-12 w-12 items-center justify-center rounded-full shadow-sm ${iconClass}`}
      >
        {icon}
      </div>
      <div className='text-foreground text-3xl leading-none font-extrabold tracking-tight'>
        {value}
      </div>
      <div className='text-foreground/80 mt-3 text-sm font-bold'>{label}</div>
      <div className='text-muted-foreground/70 mt-1.5 text-xs font-semibold'>
        {sub}
      </div>
    </div>
  )
}

function OverviewPanel({ stats, windowKey, t }) {
  const totalGroups = stats.length
  const totalCount = stats.reduce(
    (sum, stat) => sum + (stat.total_count || 0),
    0
  )
  const successCount = stats.reduce(
    (sum, stat) => sum + (stat.success_count || 0),
    0
  )
  const errorCount = stats.reduce(
    (sum, stat) => sum + (stat.error_count || 0),
    0
  )
  const successRate = totalCount > 0 ? (successCount / totalCount) * 100 : null
  const statusKey = getOverallStatusFromPct(successRate)
  const statusText =
    statusKey === 'green'
      ? t('良好')
      : statusKey === 'orange'
        ? t('降级')
        : statusKey === 'red'
          ? t('异常')
          : t('暂无数据')
  const statusSub =
    statusKey === 'green'
      ? t('系统运行正常')
      : statusKey === 'orange'
        ? t('部分分组降级')
        : statusKey === 'red'
          ? t('存在异常分组')
          : t('等待请求数据')
  const statusColor =
    statusKey === 'green'
      ? 'text-emerald-500'
      : statusKey === 'orange'
        ? 'text-amber-500'
        : statusKey === 'red'
          ? 'text-rose-500'
          : 'text-muted-foreground/70'
  const windowLabel = getWindowLabel(windowKey)

  return (
    <div className='gm-overview-card border-border/80 bg-card/80 mb-7 flex flex-col gap-6 rounded-[22px] border p-6 shadow-sm backdrop-blur-xl lg:flex-row lg:items-center'>
      <MonitorHeroIllustration />
      <div className='border-border/80 flex min-w-[170px] flex-col justify-center lg:h-32 lg:border-r lg:pr-10'>
        <div className='text-foreground/80 text-sm font-bold'>
          {t('总体状态')}
        </div>
        <div
          className={`mt-5 text-3xl font-extrabold tracking-tight ${statusColor}`}
        >
          {statusText}
        </div>
        <div className='border-border bg-muted/50 text-muted-foreground mt-4 inline-flex w-fit items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold'>
          <span
            className={`h-3.5 w-3.5 rounded-full ${statusKey === 'green' ? 'bg-emerald-500' : statusKey === 'orange' ? 'bg-amber-500' : statusKey === 'red' ? 'bg-rose-500' : 'bg-muted-foreground/30'}`}
          />
          {statusSub}
        </div>
      </div>
      <div className='grid flex-1 grid-cols-2 gap-3 md:grid-cols-4'>
        <SummaryMetric
          icon={
            <svg
              className='h-5 w-5'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.4'
            >
              <rect x='4' y='4' width='6' height='6' rx='1.5' />
              <rect x='14' y='4' width='6' height='6' rx='1.5' />
              <rect x='14' y='14' width='6' height='6' rx='1.5' />
              <rect x='4' y='14' width='6' height='6' rx='1.5' />
            </svg>
          }
          iconClass='bg-primary shadow-primary/15'
          value={totalGroups}
          label={t('监控分组')}
          sub={t('全部分组')}
        />
        <SummaryMetric
          icon={
            <svg
              className='h-5 w-5'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.4'
              strokeLinecap='round'
              strokeLinejoin='round'
            >
              <path d='M4 17 9 12l4 4 7-9' />
              <path d='M4 7h3' />
            </svg>
          }
          iconClass='bg-emerald-500 '
          value={successRate !== null ? `${successRate.toFixed(0)}%` : '-'}
          label={t('整体可用率')}
          sub={`${t('近')} ${windowLabel}`}
        />
        <SummaryMetric
          icon={
            <svg
              className='h-5 w-5'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.4'
              strokeLinecap='round'
              strokeLinejoin='round'
            >
              <path d='M3 12h4l3-8 4 16 3-8h4' />
            </svg>
          }
          iconClass='bg-amber-500 '
          value={errorCount.toLocaleString()}
          label={t('失败次数')}
          sub={`${t('近')} ${windowLabel}`}
        />
        <SummaryMetric
          icon={
            <svg
              className='h-5 w-5'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.4'
              strokeLinecap='round'
              strokeLinejoin='round'
            >
              <path d='M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7' />
              <path d='M13.73 21a2 2 0 0 1-3.46 0' />
            </svg>
          }
          iconClass='bg-rose-500 '
          value='0'
          label={t('告警通知')}
          sub={t('暂无告警')}
        />
      </div>
    </div>
  )
}

function ModelRow({ ms, baseTime, windowKey }) {
  const { t, i18n } = useGroupMonitorTranslation()
  const buckets = ms.buckets || []
  const {
    totalCount,
    errorCount,
    successRate: pct,
  } = getWindowStats(buckets, windowKey)
  const hasRequests = totalCount > 0

  const statusKey = getOverallStatusFromPct(pct)
  const cfg = STATUS_STYLE[statusKey]

  return (
    <div className='border-border border-t py-4'>
      <div className='mb-3 flex flex-wrap items-center justify-between gap-3'>
        <div className='flex min-w-0 items-center gap-2'>
          <span
            className='inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium'
            style={{
              background: cfg.badgeBg,
              color: cfg.badgeColor,
              borderColor: cfg.badgeBorder,
            }}
          >
            <span
              style={{
                width: 5,
                height: 5,
                borderRadius: '50%',
                background: cfg.dotColor,
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            {getStatusLabel(statusKey, t)}
          </span>
          <span className='text-foreground/80 max-w-[400px] truncate text-[13px] font-medium whitespace-nowrap'>
            {ms.model_name}
          </span>
        </div>
        <div className='divide-border grid w-full grid-cols-2 divide-x text-center sm:w-[220px]'>
          <div>
            <div
              className={`text-sm font-extrabold ${statusKey === 'empty' ? 'text-muted-foreground/70' : 'text-emerald-500'}`}
            >
              {pct !== null ? `${pct.toFixed(1)}%` : '-'}
            </div>
            <div className='text-muted-foreground/70 mt-1 text-[10px] font-semibold'>
              {t('可用率')}
            </div>
          </div>
          <div>
            <div
              className={`text-sm font-extrabold ${errorCount > 0 ? 'text-rose-500' : 'text-muted-foreground'}`}
            >
              {hasRequests ? errorCount.toLocaleString() : '--'}
            </div>
            <div className='text-muted-foreground/70 mt-1 text-[10px] font-semibold'>
              {hasRequests ? t('失败请求') : t('暂无请求')}
            </div>
          </div>
        </div>
      </div>
      <EqualStatusBars
        buckets={buckets}
        windowKey={windowKey}
        baseTime={baseTime}
      />
    </div>
  )
}

function GroupRow({ stat, modelStats, windowKey, showModelToggle }) {
  const { t, i18n } = useGroupMonitorTranslation()
  const [expanded, setExpanded] = useState(false)
  const buckets = stat.buckets || []
  const baseTime = stat.updated_at
    ? stat.updated_at - buckets.length * (BUCKET_SECS[windowKey] || 1440)
    : null

  const {
    totalCount,
    errorCount,
    successRate: pct,
  } = getWindowStats(buckets, windowKey)
  const hasRequests = totalCount > 0
  const pctStr = pct !== null ? pct.toFixed(1) : '-'
  const windowLabel = getWindowLabel(windowKey)

  const overallStatus = getOverallStatusFromPct(pct)

  const cfg = STATUS_STYLE[overallStatus]
  const hasModels = modelStats && modelStats.length > 0

  return (
    <div className='gm-card border-border/80 bg-card/85 hover:border-primary/30 rounded-[18px] border p-7 shadow-sm backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md'>
      {/* Card header: icon + group name + badge ... percentage + count */}
      <div className='mb-3 flex items-center justify-between gap-2'>
        {/* Left: group icon + name + status badge */}
        <div className='flex min-w-0 items-center gap-2'>
          {/* Group icon */}
          <span className='bg-muted inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[13px] shadow-sm'>
            <svg
              width='18'
              height='18'
              viewBox='0 0 24 24'
              fill='none'
              stroke='var(--muted-foreground)'
              strokeWidth='2'
              strokeLinecap='round'
              strokeLinejoin='round'
            >
              <rect x='3' y='3' width='7' height='7' />
              <rect x='14' y='3' width='7' height='7' />
              <rect x='14' y='14' width='7' height='7' />
              <rect x='3' y='14' width='7' height='7' />
            </svg>
          </span>
          <span className='text-foreground truncate text-lg font-extrabold tracking-[-0.2px] whitespace-nowrap'>
            {stat.group}
          </span>
          <span
            className='inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium'
            style={{
              background: cfg.badgeBg,
              color: cfg.badgeColor,
              borderColor: cfg.badgeBorder,
            }}
          >
            <span
              style={{
                width: 5,
                height: 5,
                borderRadius: '50%',
                background: cfg.dotColor,
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            {getStatusLabel(overallStatus, t)}
          </span>
        </div>

        {/* Right: availability and error count for the selected window */}
        <div className='flex shrink-0 items-center gap-3'>
          <TrendMetric
            value={`${pctStr}${pct !== null ? '%' : ''}`}
            label={`${t('可用率')} (${windowLabel})`}
            color={cfg.metricColor}
          />
          <div className='bg-border h-[30px] w-px shrink-0' />
          <TrendMetric
            value={hasRequests ? errorCount.toLocaleString() : '--'}
            label={
              hasRequests ? `${t('失败次数')} (${windowLabel})` : t('暂无请求')
            }
            color={errorCount > 0 ? '#ef4444' : 'var(--muted-foreground)'}
          />
        </div>
      </div>

      {/* Timeline */}
      <TimelineBlocks
        buckets={buckets}
        baseTime={baseTime}
        windowKey={windowKey}
      />

      {/* Model expand toggle */}
      {showModelToggle && hasModels && (
        <>
          <div
            onClick={() => setExpanded(!expanded)}
            className='text-muted-foreground hover:text-foreground/80 mt-3 flex cursor-pointer items-center gap-1.5 py-1 text-xs font-medium transition-colors select-none'
          >
            <svg
              width='12'
              height='12'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              strokeLinejoin='round'
              style={{
                transition: 'transform 0.2s ease',
                transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
              }}
            >
              <polyline points='9 18 15 12 9 6' />
            </svg>
            {expanded
              ? t('收起模型详情')
              : `${t('展开模型详情')} (${modelStats.length})`}
          </div>

          {expanded && (
            <div className='mt-1'>
              {modelStats
                .sort((a, b) => b.total_count - a.total_count)
                .map((ms) => (
                  <ModelRow
                    key={ms.model_name}
                    ms={ms}
                    baseTime={baseTime}
                    windowKey={windowKey}
                  />
                ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function GlassSection({ title, icon, children }) {
  return (
    <div className='gm-tw-section border-border/80 bg-card/80 rounded-[22px] border p-7 shadow-sm backdrop-blur-xl'>
      <div className='mb-6 flex items-center gap-2.5'>
        <div className='bg-primary text-primary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm'>
          {icon}
        </div>
        <span className='text-foreground text-xl font-extrabold tracking-tight'>
          {title}
        </span>
      </div>
      <div className='flex gap-8'>
        <div className='min-w-0 flex-[1.35]'>{children}</div>
        <ShieldIllustration />
      </div>
    </div>
  )
}

function getOverallStatusFromPct(pct) {
  if (pct === null || pct === undefined) return 'green'
  if (pct >= 80) return 'green'
  if (pct >= 60) return 'orange'
  return 'red'
}

const getStatPct = (stat, windowKey) => {
  if (windowKey) {
    const buckets = normalizeBucketsForWindow(stat?.buckets || [], windowKey)
    if (buckets.length === 0) return 100
    return (
      buckets.reduce(
        (sum, bucket) => sum + getBucketAvailabilityRate(bucket),
        0
      ) / buckets.length
    )
  }
  if ((stat?.total_count || 0) <= 0) return 100
  if (Number.isFinite(stat?.success_rate)) return Number(stat.success_rate)
  return ((stat?.success_count || 0) / (stat.total_count || 1)) * 100
}

const getStatStatusKey = (stat) => getOverallStatusFromPct(getStatPct(stat))

const getAlertStats = (stats, windowKey) =>
  (stats || [])
    .map((s) => ({
      group: s.group,
      status: getOverallStatusFromPct(getStatPct(s, windowKey)),
      error: s.error_count || 0,
      pct: getStatPct(s, windowKey),
    }))
    .filter((a) => a.status === 'red' || a.status === 'orange')
    .sort((a, b) => {
      const ap = a.pct - 100
      const bp = b.pct - 100
      if (ap !== bp) return ap - bp
      return (b.error || 0) - (a.error || 0)
    })

const getAverageUseTime = (stats) => {
  const totalSuccess = (stats || []).reduce(
    (sum, s) => sum + (s.success_count || 0),
    0
  )
  if (totalSuccess <= 0) {
    const previousPeriodValues = (stats || [])
      .map((stat) => Number(stat?.avg_use_time || 0))
      .filter((value) => Number.isFinite(value) && value > 0)
    if (previousPeriodValues.length === 0) return null
    return (
      previousPeriodValues.reduce((sum, value) => sum + value, 0) /
      previousPeriodValues.length
    )
  }
  const weighted = (stats || []).reduce(
    (sum, s) => sum + (s.avg_use_time || 0) * (s.success_count || 0),
    0
  )
  return weighted / totalSuccess
}

const getRecentAverageUseTime = (stats, windowKey) => {
  const lastN = LAST_HOUR_BUCKETS[windowKey] || 1
  let totalSuccess = 0
  let weighted = 0
  ;(stats || []).forEach((stat) => {
    const buckets = normalizeBucketsForWindow(stat?.buckets || [], windowKey)
    buckets.slice(-lastN).forEach((bucket) => {
      const success = bucket?.success_count || 0
      if (success <= 0) return
      totalSuccess += success
      weighted += (bucket?.avg_use_time || 0) * success
    })
  })
  if (totalSuccess <= 0) return null
  return weighted / totalSuccess
}

const formatUseTime = (seconds, t = (x) => x) => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--'
  if (seconds < 1) return joinNumberText(Math.round(seconds * 1000), t('毫秒'))
  if (seconds < 60) {
    const displaySeconds = seconds.toFixed(seconds < 10 ? 1 : 0)
    return joinNumberText(
      displaySeconds,
      pluralizeUnit(displaySeconds, t('秒'))
    )
  }
  const minutes = Math.floor(seconds / 60)
  const remain = Math.round(seconds % 60)
  return `${joinNumberText(minutes, pluralizeUnit(minutes, t('分钟')))}${remain ? ` ${joinNumberText(remain, pluralizeUnit(remain, t('秒')))}` : ''}`
}

function OverviewMetricCard({
  icon,
  tone = 'emerald',
  label,
  value,
  sub,
  delta,
}) {
  const tones = {
    emerald: 'border-border bg-emerald-500/10 text-emerald-500 shadow-none',
    blue: 'border-border bg-card text-primary shadow-none',
    amber: 'border-border bg-amber-500/10 text-amber-500 shadow-none',
    violet: 'border-border bg-card text-primary shadow-none',
  }

  return (
    <BlockTooltip content={`${label}\n${value}${delta ? `\n${delta}` : ''}`}>
      <div
        className={`flex h-full items-center gap-3 rounded-xl border p-3 text-left shadow-sm ${tones[tone] || tones.emerald}`}
      >
        <div className='bg-card/70 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm'>
          {icon}
        </div>
        <div className='min-w-0'>
          <div className='text-foreground text-2xl leading-tight font-extrabold tracking-tight'>
            {value}
          </div>
          <div className='text-muted-foreground mt-1 text-xs font-bold'>
            {label}
          </div>
          <div className='text-muted-foreground/70 mt-1 text-[11px] font-semibold'>
            {sub}
          </div>
          {delta && (
            <div className='mt-1 text-xs font-bold text-emerald-500'>
              {delta}
            </div>
          )}
        </div>
      </div>
    </BlockTooltip>
  )
}

function StatusOverviewDonut({ rows, totalGroups, t }) {
  const colors = {
    green: '#10b981',
    orange: '#f59e0b',
    red: '#f43f5e',
    empty: '#94a3b8',
  }
  const total = Math.max(totalGroups, 1)
  let acc = 0
  const gradientParts = rows.map((row) => {
    const start = acc
    const end = acc + (row.count / total) * 100
    acc = end
    return `${colors[row.colorKey]} ${start}% ${end}%`
  })
  const donutBg =
    totalGroups > 0
      ? `conic-gradient(${gradientParts.join(', ')})`
      : 'var(--muted)'

  return (
    <BlockTooltip content={`${t('总分组数')} ${totalGroups}`}>
      <div className='flex flex-col gap-3 md:flex-row md:items-center'>
        <div
          className='border-border relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full border'
          style={{ background: donutBg }}
        >
          <div className='bg-card flex h-16 w-16 flex-col items-center justify-center rounded-full text-center shadow-inner'>
            <div className='text-foreground text-2xl leading-none font-extrabold'>
              {totalGroups}
            </div>
            <div className='text-muted-foreground mt-1 text-[10px] font-bold'>
              {t('总分组数')}
            </div>
          </div>
        </div>
        <div className='min-w-[210px] flex-1 space-y-3'>
          {rows.map((row) => (
            <BlockTooltip
              key={row.key}
              content={`${t(row.label)}\n${row.count} (${row.percent.toFixed(1)}%)`}
            >
              <div className='flex items-center justify-between gap-5 text-sm'>
                <span className='text-muted-foreground inline-flex items-center gap-2 font-bold'>
                  <i
                    className='h-3 w-3 rounded-full'
                    style={{ background: colors[row.colorKey] }}
                  />
                  {t(row.label)}
                </span>
                <span className='text-foreground font-extrabold'>
                  {row.count}
                  <span className='text-muted-foreground/70 ml-3 font-bold'>
                    ({row.percent.toFixed(1)}%)
                  </span>
                </span>
              </div>
            </BlockTooltip>
          ))}
        </div>
      </div>
    </BlockTooltip>
  )
}

function SummaryStrip({ stats, windowKey, t }) {
  const totalGroups = stats.length
  const availabilityRates = stats.flatMap((stat) =>
    normalizeBucketsForWindow(stat?.buckets || [], windowKey).map(
      getBucketAvailabilityRate
    )
  )
  const successRate = availabilityRates.length
    ? availabilityRates.reduce((sum, rate) => sum + rate, 0) /
      availabilityRates.length
    : 100
  const alertCount = getAlertStats(stats).length
  const avgUseTime = getAverageUseTime(stats)
  const statusRows = [
    {
      key: 'green',
      color: '#10b981',
      label: '运行正常',
      test: (pct) => pct === null || pct >= 80,
    },
    {
      key: 'orange',
      color: '#f59e0b',
      label: '性能一般',
      test: (pct) => pct !== null && pct >= 60 && pct < 80,
    },
    {
      key: 'red',
      color: '#f43f5e',
      label: '状态异常',
      test: (pct) => pct !== null && pct < 60,
    },
  ].map((row) => ({
    ...row,
    count: stats.filter((s) => row.test(getStatPct(s, windowKey))).length,
    percent: totalGroups
      ? (stats.filter((s) => row.test(getStatPct(s, windowKey))).length /
          totalGroups) *
        100
      : 0,
  }))

  const overallStatusKey = getOverallStatusFromPct(successRate)
  const overallStatus = {
    green: { label: '运行正常', color: '#10b981' },
    orange: { label: '性能一般', color: '#f59e0b' },
    red: { label: '状态异常', color: '#f43f5e' },
  }[overallStatusKey]
  const windowRangeLabel = getWindowRangeLabel(windowKey, t)
  const availabilityWidth = `${Math.min(100, Math.max(0, successRate))}%`

  return (
    <section className='border-border bg-card mb-5 overflow-hidden rounded-lg border shadow-sm'>
      <header className='border-border flex min-h-12 items-center justify-between border-b px-4 py-2 sm:px-5'>
        <div>
          <h2 className='text-foreground text-sm font-extrabold'>
            {t('状态概览')}
          </h2>
          <p className='text-muted-foreground/70 mt-0.5 text-[11px] font-medium'>
            {t('分组状态监控')}
          </p>
        </div>
        <div className='text-muted-foreground flex items-center gap-1.5 text-[11px] font-semibold'>
          <Clock3 className='h-3.5 w-3.5' aria-hidden='true' />
          {windowRangeLabel}
        </div>
      </header>

      <div className='grid lg:grid-cols-[minmax(280px,1.15fr)_minmax(0,1.85fr)]'>
        <div className='border-border p-4 sm:p-5 lg:border-r'>
          <div className='flex items-start justify-between gap-4'>
            <div>
              <div className='text-muted-foreground text-xs font-semibold'>
                {t('整体可用率')}
              </div>
              <div
                className='mt-2 text-[34px] leading-none font-extrabold tabular-nums'
                style={{ color: overallStatus.color }}
              >
                {successRate.toFixed(1)}%
              </div>
            </div>
            <div
              className='flex items-center gap-2 pt-1 text-xs font-bold'
              style={{ color: overallStatus.color }}
            >
              <span
                className='h-2.5 w-2.5 rounded-sm'
                style={{ background: overallStatus.color }}
              />
              {t(overallStatus.label)}
            </div>
          </div>
          <div className='bg-muted mt-4 h-1.5 w-full overflow-hidden rounded-sm'>
            <div
              className='h-full transition-[width] duration-300'
              style={{
                width: availabilityWidth,
                background: overallStatus.color,
              }}
            />
          </div>
          <div className='text-muted-foreground/70 mt-2 flex items-center justify-between text-[10px] font-medium'>
            <span>{windowRangeLabel}</span>
            <span>{t('按监控时段平均')}</span>
          </div>
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-3'>
          <div className='border-border flex min-h-24 items-center gap-3 border-b px-4 py-4 sm:border-r sm:border-b-0 sm:px-5'>
            <span className='bg-muted text-muted-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-md'>
              <Layers3 className='h-4 w-4' aria-hidden='true' />
            </span>
            <div className='min-w-0'>
              <div className='text-muted-foreground text-[11px] font-semibold'>
                {t('监控分组')}
              </div>
              <div className='text-foreground mt-1 text-xl leading-none font-extrabold tabular-nums'>
                {totalGroups}
              </div>
              <div className='text-muted-foreground/60 mt-1 text-[10px] font-medium'>
                {t('总分组数')}
              </div>
            </div>
          </div>
          <div className='border-border flex min-h-24 items-center gap-3 border-b px-4 py-4 sm:border-r sm:border-b-0 sm:px-5'>
            <span className='bg-muted text-muted-foreground flex h-9 w-9 shrink-0 items-center justify-center rounded-md'>
              <Timer className='h-4 w-4' aria-hidden='true' />
            </span>
            <div className='min-w-0'>
              <div className='text-muted-foreground text-[11px] font-semibold'>
                {t('平均响应时间')}
              </div>
              <div className='text-foreground mt-1 text-xl leading-none font-extrabold tabular-nums'>
                {Math.max(0, avgUseTime || 0).toFixed(2)}s
              </div>
              <div className='text-muted-foreground/60 mt-1 text-[10px] font-medium'>
                {windowRangeLabel}
              </div>
            </div>
          </div>
          <div className='flex min-h-24 items-center gap-3 px-4 py-4 sm:px-5'>
            <span
              className='flex h-9 w-9 shrink-0 items-center justify-center rounded-md'
              style={{
                background: alertCount > 0 ? '#f43f5e12' : 'var(--muted)',
                color: alertCount > 0 ? '#f43f5e' : 'var(--muted-foreground)',
              }}
            >
              <TriangleAlert className='h-4 w-4' aria-hidden='true' />
            </span>
            <div className='min-w-0'>
              <div className='text-muted-foreground text-[11px] font-semibold'>
                {t('告警数量')}
              </div>
              <div
                className='mt-1 text-xl leading-none font-extrabold tabular-nums'
                style={{
                  color: alertCount > 0 ? '#f43f5e' : 'var(--foreground)',
                }}
              >
                {alertCount}
              </div>
              <div className='text-muted-foreground/60 mt-1 text-[10px] font-medium'>
                {windowRangeLabel}
              </div>
            </div>
          </div>
        </div>
      </div>

      <footer className='border-border bg-muted/15 flex flex-col border-t sm:flex-row'>
        {statusRows.map((row) => (
          <div
            key={row.key}
            className='border-border text-muted-foreground flex min-h-10 flex-1 items-center gap-2 border-b px-4 text-[11px] font-semibold last:border-b-0 sm:border-r sm:border-b-0 sm:last:border-r-0'
          >
            <span
              className='h-2 w-2 rounded-sm'
              style={{ background: row.color }}
            />
            <span>{t(row.label)}</span>
            <span className='text-foreground ml-auto font-extrabold tabular-nums'>
              {row.percent.toFixed(1)}%
            </span>
          </div>
        ))}
      </footer>
    </section>
  )
}

function EqualStatusBars({ buckets = [], windowKey = '6h', baseTime = null }) {
  const { t, i18n } = useGroupMonitorTranslation()
  const items = normalizeBucketsForWindow(buckets, windowKey)
  const getBucketRate = (bucket) => {
    const total = Number(bucket?.total_count || 0)
    if (total <= 0) return null
    const reportedRate = Number(bucket?.success_rate)
    if (Number.isFinite(reportedRate)) {
      return Math.min(100, Math.max(0, reportedRate))
    }
    return Math.min(
      100,
      Math.max(0, (Number(bucket?.success_count || 0) / total) * 100)
    )
  }
  const getBarHeight = () => '100%'
  return (
    <div className='mt-1.5'>
      <div className='gm-equal-bars-track relative flex h-8 items-end gap-[2px] overflow-hidden'>
        {items.map((bucket, idx) => {
          const rate = getBucketRate(bucket)
          const range = formatBucketRange(
            idx,
            items.length,
            windowKey,
            baseTime,
            t
          )
          const isEmpty = rate === null
          const colorClass = isEmpty
            ? 'bg-emerald-500'
            : getSuccessRateDotClass(rate)
          const tooltip = `${range}\n${t('可用率')} ${(rate ?? 100).toFixed(1)}%`
          return (
            <BlockTooltip key={idx} content={tooltip}>
              <div className='flex h-full min-w-0 flex-1 items-end'>
                <span
                  className={`block w-full overflow-hidden transition-[height,opacity] hover:opacity-80 ${colorClass}`}
                  style={{ height: getBarHeight() }}
                />
              </div>
            </BlockTooltip>
          )
        })}
      </div>
      <div className='text-muted-foreground/70 mt-1 flex justify-between text-[10px] font-bold sm:text-[11px]'>
        {getWindowTicks(windowKey, t).map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  )
}

function GroupDashboardRow({
  stat,
  modelStats,
  windowKey,
  showModelToggle,
  cell = false,
  displayGroupName,
}) {
  const { t, i18n } = useGroupMonitorTranslation()
  const [expanded, setExpanded] = useState(false)
  const buckets = normalizeBucketsForWindow(stat.buckets, windowKey)
  const baseTime = stat.updated_at
    ? stat.updated_at - buckets.length * (BUCKET_SECS[windowKey] || 1440)
    : null
  const { successRate: pct } = getWindowStats(buckets, windowKey)
  const statusKey = getOverallStatusFromPct(pct)
  const cfg = STATUS_STYLE[statusKey]
  const hasModels = modelStats && modelStats.length > 0
  const avgUseTime = Number(stat.avg_use_time || 0)
  const responseTimeValue = `${Math.max(0, avgUseTime).toFixed(2)}s`
  const badgeText =
    statusKey === 'green'
      ? t('运行良好')
      : statusKey === 'orange'
        ? t('状态缓慢')
        : statusKey === 'red'
          ? t('状态异常')
          : t('暂无请求')
  const iconColor = cfg.dotColor

  return (
    <div
      className={
        cell
          ? 'px-5 py-3'
          : 'border-border/80 border-b px-5 py-3 last:border-b-0'
      }
    >
      <div className='flex items-center justify-between gap-4'>
        <div className='flex min-w-0 flex-1 items-center gap-2.5'>
          <span
            className='text-muted-foreground inline-flex h-5 w-5 shrink-0 items-center justify-center'
            style={{ color: iconColor }}
          >
            <svg
              className='h-5 w-5'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.2'
              strokeLinecap='round'
              strokeLinejoin='round'
            >
              <path d='M12 3 4 7l8 4 8-4-8-4Z' />
              <path d='m4 12 8 4 8-4' />
              <path d='m4 17 8 4 8-4' />
            </svg>
          </span>
          <div className='min-w-0'>
            <div className='flex min-w-0 items-center gap-3'>
              <div className='text-foreground truncate text-base font-extrabold'>
                {displayGroupName || stat.group}
              </div>
              <span
                className='inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold'
                style={{
                  background: cfg.badgeBg,
                  color: cfg.badgeColor,
                  borderColor: cfg.badgeBorder,
                }}
              >
                <span
                  className='h-1.5 w-1.5 rounded-full'
                  style={{ background: cfg.dotColor }}
                />
                {badgeText}
              </span>
            </div>
          </div>
        </div>
        <div className='hidden w-[250px] shrink-0 grid-cols-2 divide-x text-center sm:grid'>
          <div className='flex min-h-11 flex-col items-center justify-center px-3'>
            <div className='text-muted-foreground/70 text-[11px] font-semibold whitespace-nowrap'>
              {t('可用率')}
            </div>
            <div
              className='mt-1 text-[15px] leading-none font-bold tabular-nums'
              style={{
                color:
                  statusKey === 'empty' ? 'var(--muted-foreground)' : '#10b981',
              }}
            >
              {pct !== null ? `${pct.toFixed(1)}%` : '--'}
            </div>
          </div>
          <div className='flex min-h-11 flex-col items-center justify-center px-3'>
            <div className='text-muted-foreground/70 text-[11px] font-semibold whitespace-nowrap'>
              {t('平均响应时间')}
            </div>
            <div className='text-foreground mt-1 text-[15px] leading-none font-bold tabular-nums'>
              {responseTimeValue}
            </div>
          </div>
        </div>
        <button
          type='button'
          className='text-muted-foreground/70 hover:text-foreground/80 mt-1 transition'
          onClick={() => setExpanded(!expanded)}
        >
          <svg
            className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
            viewBox='0 0 24 24'
            fill='none'
            stroke='currentColor'
            strokeWidth='2.4'
            strokeLinecap='round'
            strokeLinejoin='round'
          >
            <path d='m6 9 6 6 6-6' />
          </svg>
        </button>
      </div>

      <div className='border-border mt-2 grid grid-cols-2 divide-x text-center sm:hidden'>
        <div className='flex min-h-12 flex-col items-center justify-center px-2'>
          <div className='text-muted-foreground/70 text-[10px] font-semibold'>
            {t('可用率')}
          </div>
          <div
            className={`mt-1 text-base font-extrabold ${statusKey === 'empty' ? 'text-muted-foreground/70' : 'text-emerald-500'}`}
          >
            {pct !== null ? `${pct.toFixed(1)}%` : '-'}
          </div>
        </div>
        <div className='flex min-h-12 flex-col items-center justify-center px-2'>
          <div className='text-muted-foreground/70 text-[10px] font-semibold'>
            {t('平均响应时间')}
          </div>
          <div className='text-foreground mt-1 text-base font-extrabold tabular-nums'>
            {responseTimeValue}
          </div>
        </div>
      </div>

      <EqualStatusBars
        buckets={buckets}
        windowKey={windowKey}
        baseTime={baseTime}
      />

      {expanded && showModelToggle && hasModels && (
        <div className='border-border mt-2 border-t pt-2'>
          {modelStats
            .sort((a, b) => b.total_count - a.total_count)
            .map((ms) => (
              <ModelRow
                key={ms.model_name}
                ms={ms}
                baseTime={baseTime}
                windowKey={windowKey}
              />
            ))}
        </div>
      )}
    </div>
  )
}

function aggregateBuckets(stats) {
  const maxLen = Math.max(0, ...stats.map((s) => (s.buckets || []).length))
  return Array.from({ length: maxLen }, (_, i) => {
    const success = stats.reduce(
      (sum, s) => sum + (s.buckets?.[i]?.success_count || 0),
      0
    )
    const error = stats.reduce(
      (sum, s) => sum + (s.buckets?.[i]?.error_count || 0),
      0
    )
    const slow = stats.reduce((sum, s) => {
      const bucket = s.buckets?.[i]
      if (!bucket || bucket.total_count === 0) return sum
      return (
        sum +
        (bucket.status === 'orange'
          ? Math.max(1, Math.round(bucket.total_count * 0.08))
          : 0)
      )
    }, 0)
    const total = stats.reduce(
      (sum, s) => sum + (s.buckets?.[i]?.total_count || 0),
      0
    )
    const successRate = total > 0 ? (success / total) * 100 : 0
    const slowRate = total > 0 ? (slow / total) * 100 : 0
    const errorRate = total > 0 ? (error / total) * 100 : 0
    return { success, slow, error, total, successRate, slowRate, errorRate }
  })
}

function MiniTrendPanel({ stats, windowKey, t }) {
  const [hoverPoint, setHoverPoint] = useState(null)
  const rawData = aggregateBuckets(stats)
  const targetPointCount = 12
  const emptyPoint = { success: 0, slow: 0, error: 0, total: 0, successRate: 0 }
  const compactData = (items, count) => {
    if (!items || items.length === 0) {
      return Array.from({ length: count }, () => ({ ...emptyPoint }))
    }
    if (items.length <= count) {
      const padded = [...items]
      while (padded.length < count) padded.unshift({ ...emptyPoint })
      return padded
    }
    const step = items.length / count
    return Array.from({ length: count }, (_, i) => {
      const start = Math.floor(i * step)
      const end =
        i === count - 1
          ? items.length
          : Math.max(start + 1, Math.floor((i + 1) * step))
      const slice = items.slice(start, end)
      const success = slice.reduce((sum, d) => sum + (d.success || 0), 0)
      const slow = slice.reduce((sum, d) => sum + (d.slow || 0), 0)
      const error = slice.reduce((sum, d) => sum + (d.error || 0), 0)
      const total = slice.reduce((sum, d) => sum + (d.total || 0), 0)
      const successRate = total > 0 ? (success / total) * 100 : 0
      const slowRate = total > 0 ? (slow / total) * 100 : 0
      const errorRate = total > 0 ? (error / total) * 100 : 0
      return { success, slow, error, total, successRate, slowRate, errorRate }
    })
  }

  const data = compactData(rawData, targetPointCount)
  const summary = data.reduce(
    (acc, d) => ({
      success: acc.success + (d.success || 0),
      slow: acc.slow + (d.slow || 0),
      error: acc.error + (d.error || 0),
      total: acc.total + (d.total || 0),
    }),
    { success: 0, slow: 0, error: 0, total: 0 }
  )
  const successRate =
    summary.total > 0 ? (summary.success / summary.total) * 100 : 0
  const hasData = summary.total > 0

  const width = 920
  const height = 300
  const padL = 52
  const padR = 48
  const padT = 26
  const padB = 42
  const plotW = width - padL - padR
  const plotH = height - padT - padB
  const getNiceMax = (value) => {
    if (!Number.isFinite(value) || value <= 0) return 10
    const padded = Math.max(4, value * 1.18)
    const power = Math.pow(10, Math.floor(Math.log10(padded)))
    const scaled = padded / power
    const nice = scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10
    return nice * power
  }
  const maxValue = getNiceMax(Math.max(0, ...data.map((d) => d.total || 0)))
  const barGap = 14
  const slotW = plotW / Math.max(1, data.length)
  const barW = Math.max(14, Math.min(42, slotW - barGap))
  const yByCount = (value) => padT + plotH - ((value || 0) / maxValue) * plotH
  const xByIndex = (i) => padL + slotW * i + slotW / 2
  const yByRate = (value) =>
    padT + plotH - (Math.max(0, Math.min(100, value || 0)) / 100) * plotH
  const ratePoints = data.map((d, i) => [
    xByIndex(i),
    yByRate(d.total > 0 ? d.successRate : successRate),
  ])
  const ratePath = ratePoints.length
    ? ratePoints
        .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`)
        .join(' ')
    : ''
  const yTicks = [1, 0.75, 0.5, 0.25, 0].map((ratio) => {
    const value = Math.round(maxValue * ratio)
    return {
      value,
      label: value.toLocaleString(),
      y: padT + (1 - ratio) * plotH,
    }
  })
  const windowMinutes =
    { '1h': 60, '6h': 360, '12h': 720, '24h': 1440 }[windowKey] || 360
  const formatTime = (date) =>
    `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  const xLabels = data.map((_, i) => {
    const offset =
      windowMinutes - (i + 0.5) * (windowMinutes / Math.max(1, data.length))
    return formatTime(new Date(Date.now() - Math.max(0, offset) * 60 * 1000))
  })
  const showXAxisLabel = (idx) =>
    idx === 0 || idx === data.length - 1 || idx === Math.floor(data.length / 2)
  const StatPill = ({ label, value, tone }) => {
    const toneMap = {
      emerald: 'bg-emerald-500/10 text-emerald-500 border-border',
      amber: 'bg-amber-500/10 text-amber-500 border-border',
      rose: 'bg-rose-500/10 text-rose-500 border-border',
      slate: 'bg-muted/50 text-foreground/80 border-border',
    }
    return (
      <div
        className={`rounded-xl border px-3 py-2 ${toneMap[tone] || toneMap.slate}`}
      >
        <div className='text-[10px] font-extrabold opacity-70'>{label}</div>
        <div className='mt-0.5 text-base font-black'>{value}</div>
      </div>
    )
  }

  return (
    <div className='border-border/80 bg-card relative overflow-hidden rounded-2xl border px-5 py-4 shadow-sm'>
      <div className='mb-4 flex flex-wrap items-start justify-between gap-3'>
        <div>
          <div className='text-foreground flex items-center gap-2 text-lg font-black'>
            <span className='bg-primary/5 text-primary inline-flex h-9 w-9 items-center justify-center rounded-xl'>
              <svg
                width='18'
                height='18'
                viewBox='0 0 24 24'
                fill='none'
                stroke='currentColor'
                strokeWidth='2.4'
                strokeLinecap='round'
                strokeLinejoin='round'
              >
                <path d='M3 17h18' />
                <path d='m5 14 4-4 4 3 6-7' />
                <path d='M15 6h4v4' />
              </svg>
            </span>
            <span>{t('请求趋势')}</span>
            <span className='bg-muted text-muted-foreground rounded-full px-2.5 py-1 text-xs font-black'>
              {t('近')} {getWindowLabel(windowKey)}
            </span>
          </div>
          <div className='text-muted-foreground/70 mt-1 text-xs font-semibold'>
            {t('按时间聚合请求、失败和可用率变化')}
          </div>
        </div>
        <div className='grid grid-cols-3 gap-2'>
          <StatPill
            label={t('总请求')}
            value={summary.total.toLocaleString()}
            tone='slate'
          />
          <StatPill
            label={t('可用率')}
            value={`${successRate.toFixed(1)}%`}
            tone='emerald'
          />
          <StatPill
            label={t('失败')}
            value={summary.error.toLocaleString()}
            tone={summary.error > 0 ? 'rose' : 'slate'}
          />
        </div>
      </div>

      <div className='text-muted-foreground mb-2 flex flex-wrap items-center gap-4 text-[12px] font-extrabold'>
        <span className='inline-flex items-center gap-2'>
          <i className='h-2.5 w-2.5 rounded-full bg-emerald-500' />
          {t('成功')}
        </span>
        <span className='inline-flex items-center gap-2'>
          <i className='h-2.5 w-2.5 rounded-full bg-amber-500' />
          {t('状态缓慢')}
        </span>
        <span className='inline-flex items-center gap-2'>
          <i className='h-2.5 w-2.5 rounded-full bg-rose-500' />
          {t('失败')}
        </span>
        <span className='inline-flex items-center gap-2'>
          <i className='bg-primary/50 h-0.5 w-6 rounded-full' />
          {t('可用率')}
        </span>
      </div>

      <div className='border-border bg-card/75 relative rounded-2xl border p-2'>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className='h-[270px] w-full max-sm:h-64'
        >
          <defs>
            <linearGradient id='gmTrendBg' x1='0' x2='0' y1='0' y2='1'>
              <stop offset='0%' stopColor='var(--primary)' stopOpacity='.8' />
              <stop offset='100%' stopColor='var(--card)' stopOpacity='.1' />
            </linearGradient>
            <filter
              id='gmTrendShadow'
              x='-20%'
              y='-20%'
              width='140%'
              height='140%'
            >
              <feDropShadow
                dx='0'
                dy='7'
                stdDeviation='5'
                floodColor='var(--foreground)'
                floodOpacity='.10'
              />
            </filter>
          </defs>
          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={plotH}
            rx='18'
            fill='url(#gmTrendBg)'
          />
          {yTicks.map((tick) => (
            <g key={tick.y}>
              <text
                x={padL - 12}
                y={tick.y + 5}
                textAnchor='end'
                fontSize='12'
                fontWeight='800'
                fill='var(--muted-foreground)'
              >
                {tick.label}
              </text>
              <line
                x1={padL}
                x2={width - padR}
                y1={tick.y}
                y2={tick.y}
                stroke='var(--border)'
                strokeDasharray='6 7'
                strokeWidth='1'
              />
            </g>
          ))}
          {[100, 50, 0].map((rate) => (
            <text
              key={rate}
              x={width - 10}
              y={yByRate(rate) + 4}
              textAnchor='end'
              fontSize='11'
              fontWeight='900'
              fill='var(--primary)'
            >
              {rate}%
            </text>
          ))}

          {data.map((d, i) => {
            const x = xByIndex(i) - barW / 2
            const totalH = ((d.total || 0) / maxValue) * plotH
            const successH = ((d.success || 0) / maxValue) * plotH
            const slowH = ((d.slow || 0) / maxValue) * plotH
            const errorH = ((d.error || 0) / maxValue) * plotH
            const baseY = padT + plotH
            const active = hoverPoint?.idx === i
            return (
              <g
                key={i}
                onMouseEnter={() =>
                  setHoverPoint({
                    idx: i,
                    x: xByIndex(i),
                    y: yByCount(d.total),
                    d,
                    label: xLabels[i],
                  })
                }
                onMouseMove={() =>
                  setHoverPoint({
                    idx: i,
                    x: xByIndex(i),
                    y: yByCount(d.total),
                    d,
                    label: xLabels[i],
                  })
                }
                onMouseLeave={() => setHoverPoint(null)}
              >
                <rect
                  x={x - 7}
                  y={padT}
                  width={barW + 14}
                  height={plotH}
                  fill='transparent'
                />
                <rect
                  x={x}
                  y={baseY - Math.max(totalH, hasData ? 2 : 0)}
                  width={barW}
                  height={Math.max(totalH, hasData ? 2 : 0)}
                  rx='8'
                  fill='var(--muted-foreground)'
                  opacity={hasData ? '.35' : '.25'}
                />
                {d.success > 0 && (
                  <rect
                    x={x}
                    y={baseY - successH}
                    width={barW}
                    height={successH}
                    rx='7'
                    fill='#10b981'
                    opacity={active ? '1' : '.86'}
                    filter={active ? 'url(#gmTrendShadow)' : undefined}
                  />
                )}
                {d.slow > 0 && (
                  <rect
                    x={x}
                    y={baseY - successH - slowH}
                    width={barW}
                    height={slowH}
                    rx='4'
                    fill='#f59e0b'
                    opacity={active ? '1' : '.9'}
                  />
                )}
                {d.error > 0 && (
                  <rect
                    x={x}
                    y={baseY - successH - slowH - errorH}
                    width={barW}
                    height={errorH}
                    rx='4'
                    fill='#f43f5e'
                    opacity={active ? '1' : '.92'}
                  />
                )}
                {showXAxisLabel(i) && (
                  <text
                    x={xByIndex(i)}
                    y={height - 12}
                    textAnchor='middle'
                    fontSize='12'
                    fontWeight='900'
                    fill='var(--muted-foreground)'
                  >
                    {xLabels[i]}
                  </text>
                )}
              </g>
            )
          })}

          {hasData && (
            <path
              d={ratePath}
              fill='none'
              stroke='var(--primary)'
              strokeWidth='3.4'
              strokeLinecap='round'
              strokeLinejoin='round'
              opacity='.95'
            />
          )}
          {hasData &&
            ratePoints.map(([x, y], i) => (
              <circle
                key={`rate-${i}`}
                cx={x}
                cy={y}
                r={hoverPoint?.idx === i ? '4.2' : '3'}
                fill='var(--card)'
                stroke='var(--primary)'
                strokeWidth='2.2'
              />
            ))}

          {!hasData && (
            <g>
              <circle
                cx={width / 2}
                cy={padT + plotH / 2 - 16}
                r='34'
                fill='var(--muted)'
                stroke='var(--border)'
              />
              <path
                d='M445 135h30M460 120v30'
                stroke='var(--muted-foreground)'
                strokeWidth='3'
                strokeLinecap='round'
              />
              <text
                x={width / 2}
                y={padT + plotH / 2 + 42}
                textAnchor='middle'
                fontSize='16'
                fontWeight='900'
                fill='var(--muted-foreground)'
              >
                {t('暂无请求')}
              </text>
              <text
                x={width / 2}
                y={padT + plotH / 2 + 66}
                textAnchor='middle'
                fontSize='12'
                fontWeight='700'
                fill='var(--muted-foreground)'
              >
                {t('等待新的请求数据')}
              </text>
            </g>
          )}

          {hoverPoint && hasData && (
            <g
              pointerEvents='none'
              transform={`translate(${Math.min(width - 218, Math.max(padL, hoverPoint.x + 16))}, ${Math.max(16, hoverPoint.y - 124)})`}
            >
              <rect
                width='210'
                height='114'
                rx='16'
                fill='var(--popover)'
                opacity='.96'
              />
              <text
                x='16'
                y='26'
                fontSize='13'
                fontWeight='900'
                fill='var(--popover-foreground)'
              >
                {hoverPoint.label}
              </text>
              <text
                x='16'
                y='48'
                fontSize='13'
                fontWeight='900'
                fill='var(--muted-foreground)'
              >{`${t('总请求')} ${(hoverPoint.d.total || 0).toLocaleString()}`}</text>
              <text
                x='16'
                y='68'
                fontSize='13'
                fontWeight='900'
                fill='#34d399'
              >{`${t('成功')} ${(hoverPoint.d.success || 0).toLocaleString()} / ${(hoverPoint.d.successRate || 0).toFixed(1)}%`}</text>
              <text
                x='16'
                y='88'
                fontSize='13'
                fontWeight='900'
                fill='#fbbf24'
              >{`${t('性能一般')} ${(hoverPoint.d.slow || 0).toLocaleString()}`}</text>
              <text
                x='16'
                y='108'
                fontSize='13'
                fontWeight='900'
                fill='#fb7185'
              >{`${t('失败')} ${(hoverPoint.d.error || 0).toLocaleString()}`}</text>
            </g>
          )}
        </svg>
      </div>
    </div>
  )
}

function DonutPanel({ stats, t, windowKey }) {
  const distribution = { green: 0, orange: 0, red: 0, total: 0 }
  let availabilityTotal = 0
  stats.forEach((stat) => {
    normalizeBucketsForWindow(stat?.buckets || [], windowKey).forEach(
      (bucket) => {
        const requests = Number(bucket?.total_count || 0)
        const reportedRate = Number(bucket?.success_rate)
        const rate =
          requests <= 0
            ? 100
            : Number.isFinite(reportedRate)
              ? Math.min(100, Math.max(0, reportedRate))
              : Math.min(
                  100,
                  Math.max(
                    0,
                    (Number(bucket?.success_count || 0) / requests) * 100
                  )
                )
        const status = getOverallStatusFromPct(rate)
        distribution[status] += 1
        distribution.total += 1
        availabilityTotal += rate
      }
    )
  })
  const availabilityPct = distribution.total
    ? availabilityTotal / distribution.total
    : 100
  const availableStatusPct = distribution.total
    ? (distribution.green / distribution.total) * 100
    : 100
  const slowPct = distribution.total
    ? (distribution.orange / distribution.total) * 100
    : 0
  const errorPct = Math.max(0, 100 - availableStatusPct - slowPct)
  const overallStatus = {
    green: { color: '#10b981', label: '运行正常' },
    orange: { color: '#f59e0b', label: '性能一般' },
    red: { color: '#f43f5e', label: '状态异常' },
  }[getOverallStatusFromPct(availabilityPct)]
  const rows = [
    { label: '可用率', value: availableStatusPct, color: '#10b981' },
    { label: '性能一般', value: slowPct, color: '#f59e0b' },
    { label: '状态异常', value: errorPct, color: '#f43f5e' },
  ]

  return (
    <section className='border-border bg-card overflow-hidden rounded-lg border shadow-sm'>
      <header className='border-border flex h-12 items-center justify-between border-b px-4'>
        <div className='flex items-center gap-2.5'>
          <span className='h-4 w-1 rounded-sm bg-emerald-500' />
          <h2 className='text-foreground text-sm font-extrabold'>
            {t('可用率分布占比')}
          </h2>
        </div>
        <span className='text-muted-foreground flex items-center gap-1.5 text-[11px] font-semibold'>
          <Clock3 className='h-3.5 w-3.5' aria-hidden='true' />
          {getWindowRangeLabel(windowKey, t)}
        </span>
      </header>
      <div className='grid min-h-44 sm:grid-cols-[minmax(150px,0.8fr)_minmax(220px,1.2fr)]'>
        <div className='border-border flex flex-col justify-center border-b px-5 py-5 sm:border-r sm:border-b-0'>
          <div className='text-muted-foreground text-[11px] font-semibold'>
            {t('整体可用率')}
          </div>
          <div
            className='mt-2 text-[32px] leading-none font-extrabold tabular-nums'
            style={{ color: overallStatus.color }}
          >
            {availabilityPct.toFixed(1)}%
          </div>
          <div
            className='mt-3 flex items-center gap-2 text-[11px] font-bold'
            style={{ color: overallStatus.color }}
          >
            <span
              className='h-2 w-2 rounded-sm'
              style={{ background: overallStatus.color }}
            />
            {t(overallStatus.label)}
          </div>
          <div className='text-muted-foreground/60 mt-1.5 text-[10px] font-medium'>
            {distribution.total.toLocaleString()} {t('监控时段')}
          </div>
        </div>
        <div className='flex flex-col justify-center gap-4 px-5 py-5'>
          {rows.map((row) => (
            <div key={row.label}>
              <div className='mb-1.5 flex items-center justify-between gap-3'>
                <span className='text-muted-foreground flex items-center gap-2 text-[11px] font-semibold'>
                  <i
                    className='h-2.5 w-1 rounded-sm'
                    style={{ background: row.color }}
                  />
                  {t(row.label)}
                </span>
                <strong className='text-foreground text-xs font-extrabold tabular-nums'>
                  {row.value.toFixed(1)}%
                </strong>
              </div>
              <div className='bg-muted h-1.5 overflow-hidden rounded-sm'>
                <div
                  className='h-full transition-[width] duration-300'
                  style={{ width: `${row.value}%`, background: row.color }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function StatusDistributionPanel({ stats, t }) {
  const rows = ['green', 'orange', 'red', 'empty'].map((key) => {
    const count = stats.filter((s) => {
      const pct =
        (s.total_count || 0) > 0
          ? ((s.success_count || 0) / (s.total_count || 1)) * 100
          : null
      return getOverallStatusFromPct(pct) === key
    }).length
    return { key, count, pct: stats.length ? (count / stats.length) * 100 : 0 }
  })
  const meta = {
    green: ['运行良好', 'bg-emerald-500/10 text-emerald-500'],
    orange: ['状态缓慢', 'bg-amber-500/10 text-amber-500'],
    red: ['状态异常', 'bg-rose-500/10 text-rose-500'],
    empty: ['无请求', 'bg-muted/50 text-muted-foreground/70'],
  }
  return (
    <div className='border-border/80 bg-card/85 rounded-2xl border p-4 shadow-sm backdrop-blur-xl'>
      <div className='text-foreground mb-4 text-sm font-extrabold'>
        {t('分组状态分布')}
      </div>
      <div className='grid grid-cols-4 gap-2 text-center'>
        {rows.map((row) => (
          <div
            key={row.key}
            className='bg-card/80 rounded-xl p-3'
            title={`${t(meta[row.key][0])}: ${row.count} (${row.pct.toFixed(1)}%)`}
          >
            <div
              className={`mx-auto mb-2 flex h-7 w-7 items-center justify-center rounded-full ${meta[row.key][1]}`}
            >
              <span className='h-2 w-2 rounded-full bg-current' />
            </div>
            <div
              className='text-[11px] font-bold'
              style={{ color: STATUS_STYLE[row.key].badgeColor }}
            >
              {t(meta[row.key][0])}
            </div>
            <div className='text-foreground mt-1 text-lg font-extrabold'>
              {row.count}
            </div>
            <div className='text-muted-foreground/70 text-[10px] font-semibold'>
              {row.pct.toFixed(1)}%
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function AlertsPanel({ stats, t }) {
  const alerts = getAlertStats(stats).slice(0, 4)

  return (
    <section className='border-border bg-card overflow-hidden rounded-lg border shadow-sm'>
      <header className='border-border flex h-12 items-center justify-between border-b px-4'>
        <div className='flex items-center gap-2.5'>
          <span className='h-4 w-1 rounded-sm bg-rose-500' />
          <h2 className='text-foreground text-sm font-extrabold'>
            {t('告警通知')}
          </h2>
        </div>
        <span className='flex h-6 min-w-6 items-center justify-center rounded-md bg-rose-500/10 px-1.5 text-[11px] font-extrabold text-rose-500'>
          {alerts.length}
        </span>
      </header>
      {alerts.length === 0 ? (
        <div className='flex min-h-40 flex-col items-center justify-center gap-2 px-4 py-5 text-center'>
          <span className='flex h-9 w-9 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600'>
            <Activity className='h-5 w-5' aria-hidden='true' />
          </span>
          <span className='text-sm font-semibold text-emerald-600'>
            {t('暂无告警')}
          </span>
        </div>
      ) : (
        <div className='min-h-40'>
          {alerts.map((a) => (
            <div
              key={a.group}
              className='border-border flex min-h-16 items-center gap-3 border-b px-4 py-3 last:border-b-0'
            >
              <span
                className={`h-2.5 w-1 shrink-0 ${a.status === 'red' ? 'bg-rose-500' : 'bg-amber-500'}`}
              />
              <div className='min-w-0 flex-1'>
                <div className='text-foreground truncate text-xs font-extrabold'>
                  {a.group}{' '}
                  {a.status === 'red' ? t('分组错误率过高') : t('分组响应缓慢')}
                </div>
                <div className='text-muted-foreground/70 mt-1 text-[11px] font-medium'>
                  {a.pct !== null
                    ? `${t('可用率')} ${a.pct.toFixed(1)}%`
                    : t('暂无请求')}
                </div>
              </div>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${a.status === 'red' ? 'bg-rose-500/10 text-rose-500' : 'bg-amber-500/10 text-amber-500'}`}
              >
                {a.status === 'red' ? t('严重') : t('警告')}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function RightInsights({ stats, windowKey, t }) {
  return (
    <div className='grid items-stretch gap-4 lg:grid-cols-2'>
      <AlertsPanel stats={stats} t={t} />
      <DonutPanel stats={stats} windowKey={windowKey} t={t} />
    </div>
  )
}

function PublicStatusBars({ buckets, windowKey, baseTime, t }) {
  const items = normalizeBucketsForWindow(buckets, windowKey)
  const bucketSecs = BUCKET_SECS[windowKey] || 3600

  return (
    <div className='gm-public-bars-wrap'>
      <div className='gm-public-bars'>
        {items.map((bucket, index) => {
          const total = Number(bucket?.total_count || 0)
          const success = Number(bucket?.success_count || 0)
          const reportedRate = Number(bucket?.success_rate)
          const rate =
            total > 0
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    Number.isFinite(reportedRate)
                      ? reportedRate
                      : (success / total) * 100
                  )
                )
              : null
          const status =
            rate === null
              ? 'empty'
              : rate >= 90
                ? 'green'
                : rate >= 70
                  ? 'orange'
                  : 'red'
          const cfg = STATUS_STYLE[status]
          const start = baseTime
            ? new Date((baseTime + index * bucketSecs) * 1000)
            : null
          const end = baseTime
            ? new Date((baseTime + (index + 1) * bucketSecs) * 1000)
            : null
          const dateLabel =
            start && end
              ? `${formatClock(start)} - ${formatClock(end)}`
              : `${index + 1}`
          const tooltip = `${dateLabel}\n${t('可用率')} ${(rate ?? 100).toFixed(1)}%`
          return (
            <BlockTooltip
              key={`${index}-${bucket?.index ?? index}`}
              content={tooltip}
              wrapperClassName='gm-public-bar-slot'
              wrapperStyle={{ height: '100%' }}
            >
              <span
                className='gm-public-bar'
                style={{
                  backgroundColor: cfg.blockColor,
                  height: `${rate === null ? 100 : Math.max(8, rate)}%`,
                }}
              />
            </BlockTooltip>
          )
        })}
      </div>
      <div className='gm-public-bar-labels'>
        <span>{getWindowTicks(windowKey, t)[0]}</span>
        <span>{getWindowTicks(windowKey, t)[2]}</span>
        <span>{t('现在')}</span>
      </div>
    </div>
  )
}

function getPublicStatus(stats) {
  const total = (stats || []).reduce(
    (sum, stat) => sum + Number(stat?.total_count || 0),
    0
  )
  const success = (stats || []).reduce(
    (sum, stat) => sum + Number(stat?.success_count || 0),
    0
  )
  if (total <= 0) return { key: 'empty', rate: null }
  const rate = (success / total) * 100
  return { key: rate >= 90 ? 'green' : rate >= 70 ? 'orange' : 'red', rate }
}

function getPublicLatencySeries(stats, windowKey) {
  const count = BUCKET_COUNTS[windowKey] || 24
  const buckets = Array.from({ length: count }, (_, index) => {
    let weighted = 0
    let success = 0
    ;(stats || []).forEach((stat) => {
      const bucket = normalizeBucketsForWindow(stat?.buckets || [], windowKey)[
        index
      ]
      const bucketSuccess = Number(bucket?.success_count || 0)
      if (bucketSuccess > 0) {
        weighted += Number(bucket?.avg_use_time || 0) * 1000 * bucketSuccess
        success += bucketSuccess
      }
    })
    return success > 0 ? weighted / success : null
  })
  return buckets
}

function PublicLatencyChart({ stats, windowKey, t }) {
  const series = getPublicLatencySeries(stats, windowKey)
  const valid = series.filter(
    (value) => value !== null && Number.isFinite(value)
  )
  const current = valid.length ? valid[valid.length - 1] : null
  const min = valid.length ? Math.max(0, Math.min(...valid) * 0.85) : 0
  const max = valid.length ? Math.max(min + 1, Math.max(...valid) * 1.15) : 1
  const points = series
    .map((value, index) => {
      if (value === null || !Number.isFinite(value)) return null
      const x = series.length <= 1 ? 450 : (index / (series.length - 1)) * 900
      const y = 158 - ((value - min) / (max - min)) * 132
      return `${x.toFixed(1)},${Math.max(12, Math.min(158, y)).toFixed(1)}`
    })
    .filter(Boolean)
  const path = points.length > 1 ? `M ${points.join(' L ')}` : ''

  return (
    <div className='gm-public-chart'>
      <div className='gm-public-chart-grid' aria-hidden='true'>
        <span />
        <span />
        <span />
        <span />
      </div>
      {path ? (
        <svg
          viewBox='0 0 900 180'
          preserveAspectRatio='none'
          role='img'
          aria-label={t('API响应延迟')}
        >
          <path
            d={path}
            fill='none'
            stroke='var(--primary)'
            strokeWidth='3'
            vectorEffect='non-scaling-stroke'
          />
        </svg>
      ) : (
        <div className='gm-public-chart-empty'>{t('暂无请求')}</div>
      )}
      <div className='gm-public-chart-value'>
        {t('当前')}:{' '}
        <strong>{current === null ? '--' : `${Math.round(current)}ms`}</strong>
      </div>
    </div>
  )
}

function PublicIncidentList({ stats, windowKey, t }) {
  const incidents = []
  ;(stats || []).forEach((stat) => {
    normalizeBucketsForWindow(stat?.buckets || [], windowKey).forEach(
      (bucket, index) => {
        const total = Number(bucket?.total_count || 0)
        const rate = total > 0 ? Number(bucket?.success_rate ?? 0) : null
        if (rate !== null && rate < 90) {
          incidents.push({ group: stat.group, rate, index, total })
        }
      }
    )
  })
  incidents.sort((a, b) => a.rate - b.rate)
  const visible = incidents.slice(0, 5)

  return (
    <section className='gm-public-incidents'>
      <h2>{t('历史事件')}</h2>
      {visible.length === 0 ? (
        <p className='gm-public-empty'>{t('暂无历史事件')}</p>
      ) : (
        <div className='gm-public-incident-list'>
          {visible.map((incident) => (
            <article
              className='gm-public-incident'
              key={`${incident.group}-${incident.index}`}
            >
              <div className='gm-public-incident-date'>{t('监控记录')}</div>
              <div className='gm-public-incident-title'>
                {incident.group} · {incident.rate.toFixed(1)}% {t('可用率')}
              </div>
              <p>
                {t('该分组在当前时间范围内出现可用率下降')} ·{' '}
                {incident.total.toLocaleString()} {t('次')}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function PublicGroupMonitorPage() {
  const { t } = useGroupMonitorTranslation()
  const [stats, setStats] = useState([])
  const [serverEnabledGroups, setServerEnabledGroups] = useState(null)
  const [windowKey, setWindowKey] = useState('24h')
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState(null)
  const timerRef = useRef(null)
  const windowKeyRef = useRef(windowKey)

  const fetchStats = useCallback(
    async (nextWindow = windowKey) => {
      try {
        const res = await API.get(
          `/api/group_monitor/status?window=${nextWindow}`
        )
        if (res.data?.success) {
          setStats(Array.isArray(res.data.data) ? res.data.data : [])
          if (Array.isArray(res.data.enabled_groups)) {
            setServerEnabledGroups(res.data.enabled_groups)
          }
          setLastUpdated(new Date())
        }
      } catch {
        // The empty state remains visible when the public monitor is unavailable.
      } finally {
        setLoading(false)
      }
    },
    [windowKey]
  )

  useEffect(() => {
    windowKeyRef.current = windowKey
  }, [windowKey])

  useEffect(() => {
    fetchStats('24h')
    timerRef.current = setInterval(
      () => fetchStats(windowKeyRef.current),
      60000
    )
    return () => clearInterval(timerRef.current)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!loading) fetchStats(windowKey)
  }, [windowKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const publicStatus = getPublicStatus(stats)
  const statusStyle = STATUS_STYLE[publicStatus.key]
  const total = stats.reduce(
    (sum, stat) => sum + Number(stat?.total_count || 0),
    0
  )
  const baseTime = stats[0]?.updated_at
    ? stats[0].updated_at -
      (BUCKET_COUNTS[windowKey] || 24) * (BUCKET_SECS[windowKey] || 3600)
    : null

  return (
    <main className='gm-public-page'>
      <header className='gm-public-header'>
        <button
          type='button'
          className='gm-public-action'
          onClick={() => fetchStats()}
          disabled={loading}
        >
          {t('刷新')}{' '}
          {lastUpdated
            ? `· ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
            : ''}
        </button>
      </header>

      <nav className='gm-public-filters' aria-label={t('时间粒度')}>
        {getPublicWindowOptions(t).map((option) => (
          <button
            type='button'
            key={option.value}
            className={windowKey === option.value ? 'active' : ''}
            onClick={() => setWindowKey(option.value)}
          >
            {option.label}
          </button>
        ))}
      </nav>

      <section className={`gm-public-hero ${publicStatus.key}`}>
        <div className='gm-public-hero-left'>
          <span
            className='gm-public-status-pulse'
            style={{
              background: statusStyle.blockColor,
              '--gm-status-color': statusStyle.blockColor,
            }}
          />
          <div>
            <h2>
              {publicStatus.key === 'green'
                ? t('所有系统运行正常')
                : publicStatus.key === 'orange'
                  ? t('部分系统异常')
                  : publicStatus.key === 'red'
                    ? t('系统服务异常')
                    : t('等待请求数据')}
            </h2>
            <p>
              {t('系统整体状态')} · {stats.length} {t('个分组')}
            </p>
          </div>
        </div>
        <div className='gm-public-metric'>
          <strong>
            {publicStatus.rate === null
              ? '--'
              : `${publicStatus.rate.toFixed(2)}%`}
          </strong>
          <span>{t('可用率')}</span>
        </div>
      </section>

      <section className='gm-public-card gm-public-chart-card'>
        <div className='gm-public-section-head'>
          <h2>{t('API响应延迟')}</h2>
          <span>
            {total.toLocaleString()} {t('次')}
          </span>
        </div>
        <PublicLatencyChart stats={stats} windowKey={windowKey} t={t} />
      </section>

      <section className='gm-public-card gm-public-services'>
        <div className='gm-public-services-head'>
          <h2>{t('服务监控')}</h2>
          <div className='gm-public-legend'>
            <span>
              <i className='green' />
              {t('可用率 ≥ 90%')}
            </span>
            <span>
              <i className='orange' />
              {t('可用率 70-89%')}
            </span>
            <span>
              <i className='red' />
              {t('可用率 < 70%')}
            </span>
          </div>
        </div>
        {loading && stats.length === 0 ? (
          <div className='gm-public-empty'>{t('加载中...')}</div>
        ) : stats.length === 0 ? (
          <div className='gm-public-empty'>{t('暂无监控数据')}</div>
        ) : (
          stats.map((stat) => {
            const rate = getStatPct(stat)
            const key =
              rate === null
                ? 'empty'
                : rate >= 90
                  ? 'green'
                  : rate >= 70
                    ? 'orange'
                    : 'red'
            const label =
              key === 'green'
                ? t('正常运行')
                : key === 'orange'
                  ? t('性能下降')
                  : key === 'red'
                    ? t('服务中断')
                    : t('暂无数据')
            const statBuckets = normalizeBucketsForWindow(
              stat.buckets,
              windowKey
            )
            const statBaseTime = stat.updated_at
              ? stat.updated_at -
                statBuckets.length * (BUCKET_SECS[windowKey] || 3600)
              : baseTime
            return (
              <article className='gm-public-service' key={stat.group}>
                <div className='gm-public-service-head'>
                  <h3>{stat.group}</h3>
                  <span style={{ color: STATUS_STYLE[key].badgeColor }}>
                    {label}
                  </span>
                </div>
                <PublicStatusBars
                  buckets={statBuckets}
                  windowKey={windowKey}
                  baseTime={statBaseTime}
                  t={t}
                />
                <div className='gm-public-service-foot'>
                  <span>{getWindowTicks(windowKey, t)[0]}</span>
                  <strong>
                    {rate === null
                      ? '--'
                      : `${rate.toFixed(2)}% ${t('可用率')}`}
                  </strong>
                  <span>{t('现在')}</span>
                </div>
              </article>
            )
          })
        )}
      </section>

      <PublicIncidentList stats={stats} windowKey={windowKey} t={t} />
      <style>{`
        .gm-public-page {
          --gm-public-green: #10b981;
          --gm-public-orange: #f59e0b;
          --gm-public-red: #ef4444;
          --gm-public-text: var(--foreground);
          --gm-public-muted: var(--muted-foreground);
          --gm-public-border: var(--border);
          width: 100%;
          min-height: 100%;
          box-sizing: border-box;
          padding: 40px 24px 56px;
          color: var(--gm-public-text);
          background: var(--background);
          font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          line-height: 1.5;
        }
        .gm-public-page * { box-sizing: border-box; }
        .gm-public-header,
        .gm-public-filters,
        .gm-public-hero,
        .gm-public-card,
        .gm-public-incidents,
        .gm-public-footer {
          width: min(900px, 100%);
          margin-left: auto;
          margin-right: auto;
        }
        .gm-public-header {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          flex-wrap: wrap;
          gap: 12px 20px;
          margin-bottom: 32px;
        }
        .gm-public-brand {
          min-width: 0;
          flex: 1 1 auto;
          margin: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 24px;
          font-weight: 750;
          letter-spacing: 0;
        }
        .gm-public-action {
          display: inline-flex;
          min-height: 36px;
          flex: 0 0 auto;
          align-items: center;
          gap: 6px;
          border: 1px solid var(--gm-public-border);
          border-radius: 6px;
          padding: 7px 14px;
          background: var(--card);
          color: var(--gm-public-text);
          font-size: 13px;
          font-weight: 650;
          cursor: pointer;
          box-shadow: 0 1px 2px color-mix(in oklch, var(--foreground) 5%, transparent);
          transition: background .2s ease, border-color .2s ease;
        }
        .gm-public-action:hover:not(:disabled) { background: var(--muted); }
        .gm-public-action:disabled { cursor: wait; opacity: .6; }
        .gm-public-filters {
          display: flex;
          width: fit-content;
          max-width: 100%;
          margin-bottom: 24px;
          overflow-x: auto;
          border: 1px solid var(--gm-public-border);
          border-radius: 8px;
          padding: 4px;
          background: var(--card);
          box-shadow: 0 1px 2px color-mix(in oklch, var(--foreground) 4%, transparent);
        }
        .gm-public-filters button {
          flex: 0 0 auto;
          border: 0;
          border-radius: 6px;
          padding: 6px 16px;
          background: transparent;
          color: var(--gm-public-muted);
          font-size: 13px;
          font-weight: 650;
          cursor: pointer;
        }
        .gm-public-filters button:hover { color: var(--gm-public-text); }
        .gm-public-filters button.active { background: var(--muted); color: var(--gm-public-text); }
        .gm-public-hero,
        .gm-public-card {
          border: 1px solid var(--gm-public-border);
          border-radius: 12px;
          background: var(--card);
          box-shadow: 0 4px 12px color-mix(in oklch, var(--foreground) 5%, transparent);
        }
        .gm-public-hero {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 24px;
          min-height: 112px;
          margin-bottom: 28px;
          overflow: hidden;
          padding: 24px 32px;
        }
        .gm-public-hero::before {
          position: absolute;
          top: 0;
          right: 0;
          left: 0;
          height: 4px;
          background: var(--gm-public-green);
          content: '';
        }
        .gm-public-hero.orange::before { background: var(--gm-public-orange); }
        .gm-public-hero.red::before { background: var(--gm-public-red); }
        .gm-public-hero-left { display: flex; min-width: 0; align-items: center; gap: 20px; }
        .gm-public-status-pulse {
          position: relative;
          width: 16px;
          height: 16px;
          flex: 0 0 16px;
          border-radius: 50%;
        }
        .gm-public-status-pulse::after {
          position: absolute;
          top: -4px;
          right: -4px;
          bottom: -4px;
          left: -4px;
          border: 2px solid var(--gm-status-color);
          border-radius: 50%;
          content: '';
          animation: gm-public-pulse 2s cubic-bezier(.4, 0, .6, 1) infinite;
        }
        @keyframes gm-public-pulse { from { opacity: .75; transform: scale(.8); } to { opacity: 0; transform: scale(2.2); } }
        .gm-public-hero h2 { margin: 0; font-size: 23px; font-weight: 750; }
        .gm-public-hero p { margin: 4px 0 0; color: var(--gm-public-muted); font-size: 14px; }
        .gm-public-metric { flex: 0 0 auto; text-align: right; }
        .gm-public-metric strong { display: block; font-size: 31px; line-height: 1; font-variant-numeric: tabular-nums; }
        .gm-public-metric span { display: block; margin-top: 5px; color: var(--gm-public-muted); font-size: 12px; font-weight: 650; text-transform: uppercase; }
        .gm-public-chart-card { margin-bottom: 28px; padding: 24px; }
        .gm-public-section-head,
        .gm-public-services-head,
        .gm-public-service-head,
        .gm-public-service-foot { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
        .gm-public-section-head { margin-bottom: 20px; }
        .gm-public-section-head h2,
        .gm-public-services-head h2,
        .gm-public-incidents h2 { margin: 0; font-size: 16px; font-weight: 700; }
        .gm-public-section-head > span { color: var(--gm-public-muted); font-size: 13px; }
        .gm-public-chart { position: relative; height: 180px; overflow: hidden; }
        .gm-public-chart-grid { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; }
        .gm-public-chart-grid span { display: block; border-top: 1px solid color-mix(in oklch, var(--gm-public-border) 55%, transparent); }
        .gm-public-chart svg { position: absolute; inset: 0; width: 100%; height: 100%; }
        .gm-public-chart-value { position: absolute; right: 0; bottom: 0; color: var(--gm-public-muted); font-size: 13px; }
        .gm-public-chart-value strong { color: var(--gm-public-text); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
        .gm-public-chart-empty { display: grid; height: 100%; place-items: center; color: var(--gm-public-muted); font-size: 13px; }
        .gm-public-services { margin-bottom: 44px; overflow: hidden; }
        .gm-public-services-head { align-items: flex-start; border-bottom: 1px solid var(--gm-public-border); padding: 20px 24px; background: color-mix(in oklch, var(--muted) 35%, var(--card)); }
        .gm-public-legend { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px 16px; color: var(--gm-public-muted); font-size: 12px; }
        .gm-public-legend span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
        .gm-public-legend i { width: 10px; height: 10px; border-radius: 2px; background: var(--gm-public-green); }
        .gm-public-legend i.orange { background: var(--gm-public-orange); }
        .gm-public-legend i.red { background: var(--gm-public-red); }
        .gm-public-service { border-bottom: 1px solid var(--gm-public-border); padding: 24px; }
        .gm-public-service:last-child { border-bottom: 0; }
        .gm-public-service-head { margin-bottom: 16px; }
        .gm-public-service-head h3 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; font-weight: 650; }
        .gm-public-service-head span { flex: 0 0 auto; font-size: 14px; font-weight: 650; }
        .gm-public-bars-wrap { min-width: 0; }
        .gm-public-bars { display: flex; height: 48px; min-height: 48px; align-items: stretch; gap: 3px; margin-bottom: 12px; border-bottom: 1px solid color-mix(in oklch, var(--gm-public-border) 55%, transparent); padding-bottom: 1px; }
        .gm-public-bar-slot { display: flex; min-width: 0; min-height: 0; flex: 1 1 0; align-items: flex-end; }
        .gm-public-bar { display: block; width: 100%; min-width: 2px; flex: 0 0 auto; border-radius: 3px 3px 0 0; cursor: pointer; transition: opacity .15s ease, filter .15s ease; }
        .gm-public-bars:hover .gm-public-bar { opacity: .52; }
        .gm-public-bars .gm-public-bar:hover { opacity: 1; filter: brightness(.9); }
        .gm-public-bar-labels { display: flex; align-items: center; justify-content: space-between; color: var(--gm-public-muted); font-size: 12px; }
        .gm-public-service-foot { margin-top: 12px; color: var(--gm-public-muted); font-size: 12px; }
        .gm-public-service-foot strong { color: var(--gm-public-text); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 13px; }
        .gm-public-incidents { margin-bottom: 48px; }
        .gm-public-incidents h2 { margin-bottom: 24px; font-size: 20px; }
        .gm-public-incident-list { border-left: 2px solid var(--gm-public-border); padding-left: 16px; }
        .gm-public-incident { margin-bottom: 24px; border: 1px solid var(--gm-public-border); border-radius: 6px; padding: 16px; background: var(--card); }
        .gm-public-incident:last-child { margin-bottom: 0; }
        .gm-public-incident-date { margin-bottom: 8px; color: var(--gm-public-muted); font-size: 12px; font-weight: 650; }
        .gm-public-incident-title { margin-bottom: 6px; font-size: 15px; font-weight: 700; }
        .gm-public-incident p { margin: 0; color: var(--gm-public-muted); font-size: 13px; }
        .gm-public-empty { margin: 0; padding: 28px 24px; color: var(--gm-public-muted); text-align: center; font-size: 13px; }
        .gm-public-footer { display: flex; align-items: center; justify-content: space-between; gap: 16px; border-top: 1px solid var(--gm-public-border); padding-top: 24px; color: var(--gm-public-muted); font-size: 12px; }
        @media (max-width: 640px) {
          .gm-public-page { padding: 24px 16px 40px; }
          .gm-public-header { align-items: flex-start; margin-bottom: 24px; }
          .gm-public-brand { font-size: 20px; }
          .gm-public-action { padding: 7px 10px; }
          .gm-public-filters { width: 100%; }
          .gm-public-filters button { padding-right: 12px; padding-left: 12px; }
          .gm-public-hero { align-items: flex-start; padding: 20px; }
          .gm-public-hero h2 { font-size: 18px; }
          .gm-public-hero-left { align-items: flex-start; gap: 14px; }
          .gm-public-metric strong { font-size: 24px; }
          .gm-public-services-head { flex-direction: column; gap: 12px; }
          .gm-public-legend { justify-content: flex-start; }
          .gm-public-service { padding: 20px; }
          .gm-public-service-head { align-items: flex-start; }
          .gm-public-service-head h3 { max-width: 68%; }
          .gm-public-footer { align-items: flex-start; flex-direction: column; gap: 6px; }
        }
      `}</style>
    </main>
  )
}

function StatusPagePublicMonitor() {
  const { t } = useGroupMonitorTranslation()
  const [stats, setStats] = useState([])
  const [windowKey, setWindowKey] = useState('24h')
  const [loading, setLoading] = useState(true)
  const [countdown, setCountdown] = useState(60)
  const lastUpdatedRef = useRef(null)
  const windowRef = useRef(windowKey)
  const refreshTimerRef = useRef(null)
  const countdownTimerRef = useRef(null)

  const fetchStats = useCallback(
    async (requestedWindow = windowRef.current) => {
      try {
        const res = await API.get(
          `/api/group_monitor/status?window=${requestedWindow}`
        )
        if (res.data?.success) {
          setStats(Array.isArray(res.data.data) ? res.data.data : [])
          lastUpdatedRef.current = new Date()
        }
      } catch {
        // Keep the last successful snapshot visible when a refresh fails.
      } finally {
        setLoading(false)
        setCountdown(60)
      }
    },
    []
  )

  useEffect(() => {
    windowRef.current = windowKey
  }, [windowKey])

  useEffect(() => {
    fetchStats('24h')
    refreshTimerRef.current = setInterval(() => fetchStats(), 60000)
    countdownTimerRef.current = setInterval(() => {
      setCountdown((value) => (value > 0 ? value - 1 : 60))
    }, 1000)
    return () => {
      clearInterval(refreshTimerRef.current)
      clearInterval(countdownTimerRef.current)
    }
  }, [fetchStats])

  useEffect(() => {
    if (!loading) fetchStats(windowKey)
  }, [windowKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const publicStatus = getPublicStatus(stats)
  const statusStyle = STATUS_STYLE[publicStatus.key]
  const total = stats.reduce(
    (sum, stat) => sum + Number(stat?.total_count || 0),
    0
  )
  const latencySeries = getPublicLatencySeries(stats, windowKey).filter(
    (value) => value !== null && Number.isFinite(value)
  )
  const averageLatency = latencySeries.length
    ? Math.round(
        latencySeries.reduce((sum, value) => sum + value, 0) /
          latencySeries.length
      )
    : null
  const updatedLabel = lastUpdatedRef.current
    ? lastUpdatedRef.current.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '--'

  return (
    <main className='gm-status-page'>
      <header className='gm-status-header'>
        <div className='gm-status-header-actions'>
          <span className='gm-status-refresh-indicator' title={t('自动刷新')}>
            {countdown}s
            <span
              className='gm-status-refresh-ring'
              style={{
                background: `conic-gradient(currentColor ${((60 - countdown) / 60) * 360}deg, var(--border) 0deg)`,
              }}
            />
          </span>
          <button
            type='button'
            className='gm-status-button'
            onClick={() => fetchStats()}
            disabled={loading}
          >
            <svg
              width='14'
              height='14'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              strokeLinejoin='round'
              aria-hidden='true'
            >
              <path d='M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4' />
              <path d='M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4' />
            </svg>
            {t('刷新')}
          </button>
        </div>
      </header>

      <section
        className={`gm-status-card gm-status-overview ${publicStatus.key}`}
      >
        <div className='gm-status-overview-copy'>
          <span
            className='gm-status-state-icon'
            style={{
              color: statusStyle.blockColor,
              background: statusStyle.badgeBg,
            }}
          >
            {publicStatus.key === 'red'
              ? '×'
              : publicStatus.key === 'orange'
                ? '!'
                : '✓'}
          </span>
          <div>
            <h1>
              {publicStatus.key === 'green'
                ? t('所有系统运行正常')
                : publicStatus.key === 'orange'
                  ? t('部分系统异常')
                  : publicStatus.key === 'red'
                    ? t('系统服务异常')
                    : t('等待请求数据')}
            </h1>
            <p>
              {t('服务状态')} · {stats.length} {t('个分组')} · {t('最后更新')}{' '}
              {updatedLabel}
            </p>
          </div>
        </div>
        <div className='gm-status-overview-metrics'>
          <div>
            <strong style={{ color: statusStyle.metricColor }}>
              {publicStatus.rate === null
                ? '--'
                : `${publicStatus.rate.toFixed(2)}%`}
            </strong>
            <span>{t('可用率')}</span>
          </div>
          <div>
            <strong>
              {averageLatency === null ? '--' : `${averageLatency}ms`}
            </strong>
            <span>P99 {t('Latency')}</span>
          </div>
        </div>
      </section>

      <section className='gm-status-card gm-status-services'>
        <div className='gm-status-card-header'>
          <h2>{t('服务监控')}</h2>
          <div className='gm-status-time-tabs'>
            {getPublicWindowOptions(t).map((option) => (
              <button
                type='button'
                key={option.value}
                className={windowKey === option.value ? 'active' : ''}
                onClick={() => setWindowKey(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className='gm-status-legend'>
          <span>
            <i className='green' />
            {t('可用率 ≥ 90%')}
          </span>
          <span>
            <i className='orange' />
            {t('可用率 70-89%')}
          </span>
          <span>
            <i className='red' />
            {t('可用率 < 70%')}
          </span>
          <span>
            <i className='empty' />
            {t('暂无请求')}
          </span>
        </div>
        {loading && stats.length === 0 ? (
          <p className='gm-status-empty'>{t('加载中...')}</p>
        ) : stats.length === 0 ? (
          <p className='gm-status-empty'>{t('暂无监控数据')}</p>
        ) : (
          <div className='gm-status-service-list'>
            {stats.map((stat) => {
              const rate = getStatPct(stat)
              const statusKey =
                rate === null
                  ? 'empty'
                  : rate >= 90
                    ? 'green'
                    : rate >= 70
                      ? 'orange'
                      : 'red'
              const buckets = normalizeBucketsForWindow(stat.buckets, windowKey)
              return (
                <article className='gm-status-service' key={stat.group}>
                  <div className='gm-status-service-head'>
                    <strong title={stat.group}>{stat.group}</strong>
                    <span style={{ color: STATUS_STYLE[statusKey].badgeColor }}>
                      {getStatusLabel(statusKey, t)}{' '}
                      {rate === null ? '' : `${rate.toFixed(2)}%`}
                    </span>
                  </div>
                  <PublicStatusBars
                    buckets={buckets}
                    windowKey={windowKey}
                    baseTime={
                      stat.updated_at
                        ? stat.updated_at -
                          buckets.length * (BUCKET_SECS[windowKey] || 3600)
                        : null
                    }
                    t={t}
                  />
                  <div className='gm-status-service-foot'>
                    <span>{getWindowTicks(windowKey, t)[0]}</span>
                    <span>
                      {t('总请求')}{' '}
                      {Number(stat.total_count || 0).toLocaleString()}
                    </span>
                    <span>{t('现在')}</span>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section className='gm-status-card gm-status-latency'>
        <div className='gm-status-card-header'>
          <h2>P99 {t('API响应延迟')}</h2>
          <span>
            {total.toLocaleString()} {t('次')}
          </span>
        </div>
        <PublicLatencyChart stats={stats} windowKey={windowKey} t={t} />
      </section>

      <PublicIncidentList stats={stats} windowKey={windowKey} t={t} />
      <style>{`
        .gm-status-page { --gm-green:#10b981; --gm-orange:#f59e0b; --gm-red:#ef4444; width:100%; min-height:100%; padding:32px 16px 48px; color:var(--foreground); background:var(--background); font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; line-height:1.5; }
        .gm-status-page * { box-sizing:border-box; }
        .gm-status-header,.gm-status-card,.gm-status-footer,.gm-status-page > .gm-public-incidents { width:min(800px,100%); margin-left:auto; margin-right:auto; }
        .gm-status-header { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:12px 16px; margin-bottom:24px; }
        .gm-status-brand,.gm-status-header-actions,.gm-status-overview-copy,.gm-status-overview-metrics,.gm-status-card-header,.gm-status-service-head,.gm-status-service-foot,.gm-status-legend { display:flex; align-items:center; }
        .gm-status-brand { min-width:0; flex:1 1 auto; font-size:16px; }
        .gm-status-brand strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .gm-status-logo { display:flex; width:28px; height:28px; flex:0 0 28px; align-items:center; justify-content:center; overflow:hidden; border:1px solid var(--border); border-radius:6px; background:var(--foreground); color:var(--background); font-size:14px; font-weight:800; }
        .gm-status-logo img { width:100%; height:100%; object-fit:contain; background:var(--card); }
        .gm-status-header-actions { gap:8px; }
        .gm-status-refresh-indicator { display:flex; align-items:center; gap:6px; color:var(--muted-foreground); font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; }
        .gm-status-refresh-ring { width:16px; height:16px; display:block; border-radius:50%; position:relative; }
        .gm-status-refresh-ring::after { content:""; position:absolute; inset:3px; border-radius:50%; background:var(--background); }
        .gm-status-button { display:inline-flex; height:32px; align-items:center; justify-content:center; gap:6px; border:1px solid var(--border); border-radius:6px; padding:0 12px; background:var(--card); color:var(--muted-foreground); cursor:pointer; font-size:13px; font-weight:600; box-shadow:0 1px 2px color-mix(in oklch,var(--foreground) 5%,transparent); }
        .gm-status-button:hover:not(:disabled) { color:var(--foreground); border-color:var(--ring); }
        .gm-status-button:disabled { cursor:wait; opacity:.6; }
        .gm-status-card { border:1px solid var(--border); border-radius:12px; background:var(--card); box-shadow:0 1px 2px color-mix(in oklch,var(--foreground) 5%,transparent); }
        .gm-status-overview { position:relative; display:flex; align-items:center; justify-content:space-between; gap:24px; min-height:116px; margin-bottom:20px; overflow:hidden; padding:24px 28px; }
        .gm-status-overview::before { content:""; position:absolute; top:0; right:0; left:0; height:4px; background:var(--gm-green); }
        .gm-status-overview.orange::before { background:var(--gm-orange); } .gm-status-overview.red::before { background:var(--gm-red); }
        .gm-status-overview-copy { min-width:0; gap:16px; }
        .gm-status-state-icon { display:flex; width:40px; height:40px; flex:0 0 40px; align-items:center; justify-content:center; border-radius:50%; font-size:24px; font-weight:700; }
        .gm-status-overview h1 { margin:0 0 2px; font-size:20px; font-weight:650; }
        .gm-status-overview p { margin:0; color:var(--muted-foreground); font-size:13px; }
        .gm-status-overview-metrics { gap:24px; text-align:right; }
        .gm-status-overview-metrics div { display:flex; flex-direction:column; }
        .gm-status-overview-metrics strong { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:18px; line-height:1.2; }
        .gm-status-overview-metrics span,.gm-status-card-header > span { color:var(--muted-foreground); font-size:12px; }
        .gm-status-services { margin-bottom:20px; overflow:hidden; }
        .gm-status-card-header { justify-content:space-between; gap:16px; padding:20px 24px; }
        .gm-status-card-header h2 { margin:0; font-size:15px; font-weight:650; }
        .gm-status-time-tabs { display:flex; gap:2px; padding:3px; border-radius:8px; background:var(--muted); }
        .gm-status-time-tabs button { border:0; border-radius:6px; padding:5px 10px; background:transparent; color:var(--muted-foreground); cursor:pointer; font-size:12px; font-weight:600; }
        .gm-status-time-tabs button.active { background:var(--card); color:var(--foreground); box-shadow:0 1px 2px color-mix(in oklch,var(--foreground) 8%,transparent); }
        .gm-status-legend { flex-wrap:wrap; gap:8px 16px; padding:0 24px 16px; color:var(--muted-foreground); font-size:11px; }
        .gm-status-legend span { display:inline-flex; align-items:center; gap:6px; white-space:nowrap; }
        .gm-status-legend i { display:block; width:8px; height:8px; border-radius:2px; background:var(--gm-green); } .gm-status-legend i.orange{background:var(--gm-orange);} .gm-status-legend i.red{background:var(--gm-red);} .gm-status-legend i.empty{background:var(--muted-foreground);}
        .gm-status-service-list { border-top:1px solid var(--border); }
        .gm-status-service { padding:20px 24px; border-bottom:1px solid var(--border); } .gm-status-service:last-child{border-bottom:0;}
        .gm-status-service-head { justify-content:space-between; gap:12px; margin-bottom:8px; font-size:14px; }
        .gm-status-service-head strong { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:600; }
        .gm-status-service-head span { flex:0 0 auto; font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; font-weight:650; }
        .gm-status-service .gm-public-bars-wrap { min-width:0; }
        .gm-status-service .gm-public-bars { height:44px; min-height:44px; gap:3px; margin-bottom:6px; border-bottom:1px solid var(--border); }
        .gm-status-service .gm-public-bar-slot { display:flex; min-width:0; min-height:0; flex:1 1 0; align-items:flex-end; }
        .gm-status-service .gm-public-bar { display:block; width:100%; min-width:2px; flex:0 0 auto; border-radius:2px 2px 0 0; }
        .gm-status-service .gm-public-bar-labels { display:flex; justify-content:space-between; color:var(--muted-foreground); font-size:11px; }
        .gm-status-service-foot { justify-content:space-between; gap:8px; color:var(--muted-foreground); font-size:11px; }
        .gm-status-latency { margin-bottom:20px; padding-bottom:18px; } .gm-status-latency .gm-status-card-header{padding-bottom:4px;}
        .gm-status-latency .gm-public-chart { position:relative; height:120px; margin:0 24px; overflow:hidden; }
        .gm-status-latency .gm-public-chart-grid { position:absolute; inset:0; display:flex; flex-direction:column; justify-content:space-between; }
        .gm-status-latency .gm-public-chart-grid span { display:block; border-top:1px solid color-mix(in oklch,var(--border) 55%,transparent); }
        .gm-status-latency .gm-public-chart svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
        .gm-status-latency .gm-public-chart-value { position:absolute; right:0; bottom:0; color:var(--muted-foreground); font-size:12px; }
        .gm-status-latency .gm-public-chart-value strong { color:var(--foreground); font-family:ui-monospace,SFMono-Regular,Consolas,monospace; }
        .gm-status-latency .gm-public-chart-empty { display:grid; height:100%; place-items:center; color:var(--muted-foreground); font-size:13px; }
        .gm-status-latency .gm-public-chart-value { right:0; bottom:0; }
        .gm-status-latency .gm-public-chart + * { margin-left:24px; margin-right:24px; }
        .gm-status-empty { margin:0; padding:28px 24px; border-top:1px solid var(--border); color:var(--muted-foreground); text-align:center; font-size:13px; }
        .gm-status-footer { display:flex; justify-content:space-between; gap:16px; border-top:1px solid var(--border); padding-top:20px; color:var(--muted-foreground); font-size:12px; }
        .gm-status-page .gm-public-incidents { margin-bottom:20px; } .gm-status-page .gm-public-incidents h2{margin:0 0 16px; font-size:15px; font-weight:650;}
        .gm-status-page .gm-public-incident-list { border-left:2px solid var(--border); padding-left:16px; }
        .gm-status-page .gm-public-incident { margin-bottom:16px; border:1px solid var(--border); border-radius:6px; padding:14px 16px; background:var(--card); }
        .gm-status-page .gm-public-incident:last-child { margin-bottom:0; }
        .gm-status-page .gm-public-incident-date { margin-bottom:4px; color:var(--muted-foreground); font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:11px; }
        .gm-status-page .gm-public-incident-title { margin-bottom:5px; font-size:13px; font-weight:650; }
        .gm-status-page .gm-public-incident p { margin:0; color:var(--muted-foreground); font-size:12px; }
        @media (max-width:600px) { .gm-status-page{padding:24px 12px 36px;} .gm-status-header{align-items:flex-start;} .gm-status-header-actions{flex:0 0 auto;} .gm-status-refresh-indicator{display:none;} .gm-status-overview{align-items:flex-start; flex-direction:column; gap:16px; padding:22px 20px;} .gm-status-overview-metrics{width:100%; justify-content:flex-start; text-align:left; gap:28px;} .gm-status-card-header{align-items:flex-start; flex-direction:column; padding:18px 20px;} .gm-status-time-tabs{width:100%; overflow-x:auto;} .gm-status-time-tabs button{flex:1 0 auto;} .gm-status-legend{padding-right:20px; padding-left:20px;} .gm-status-service{padding:18px 20px;} .gm-status-latency .gm-public-chart{margin-right:20px; margin-left:20px;} .gm-status-footer{align-items:flex-start; flex-direction:column; gap:6px;} }
      `}</style>
    </main>
  )
}

function SketchLatencyChart({ stats, windowKey, t }) {
  const series = getPublicLatencySeries(stats, windowKey)
  const valid = series.filter(
    (value) => value !== null && Number.isFinite(value)
  )
  if (valid.length === 0) {
    return <div className='sketch-latency-empty'>{t('暂无请求')}</div>
  }

  const min = Math.max(0, Math.min(...valid) * 0.85)
  const max = Math.max(min + 1, Math.max(...valid) * 1.15)
  const points = series
    .map((value, index) => {
      if (value === null || !Number.isFinite(value)) return null
      const x = series.length <= 1 ? 500 : (index / (series.length - 1)) * 1000
      const y = 92 - ((value - min) / (max - min)) * 78
      return `${x.toFixed(1)},${Math.max(10, Math.min(92, y)).toFixed(1)}`
    })
    .filter(Boolean)
  const line = points.length > 1 ? `M ${points.join(' L ')}` : ''
  const first = points[0]?.split(',')
  const last = points[points.length - 1]?.split(',')
  const area =
    line && first && last ? `${line} L ${last[0]},100 L ${first[0]},100 Z` : ''
  const current = valid[valid.length - 1]

  return (
    <>
      <div className='sketch-latency-chart'>
        <div className='sketch-latency-grid' aria-hidden='true'>
          <span />
          <span />
          <span />
          <span />
        </div>
        <svg
          viewBox='0 0 1000 100'
          preserveAspectRatio='none'
          role='img'
          aria-label={t('API响应延迟')}
        >
          <defs>
            <linearGradient
              id='sketch-latency-gradient'
              x1='0'
              x2='0'
              y1='0'
              y2='1'
            >
              <stop
                offset='0%'
                stopColor='var(--sketch-blue)'
                stopOpacity='.28'
              />
              <stop
                offset='100%'
                stopColor='var(--sketch-blue)'
                stopOpacity='0'
              />
            </linearGradient>
          </defs>
          {area && <path d={area} fill='url(#sketch-latency-gradient)' />}
          {line && <path d={line} className='sketch-latency-line' />}
        </svg>
        <div className='sketch-latency-current'>
          {t('当前')}: <strong>{Math.round(current)}ms</strong>
        </div>
      </div>
      <div className='sketch-chart-legend'>
        {getWindowTicks(windowKey, t).map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </>
  )
}

function SketchStatusBars({ buckets, windowKey, baseTime, t }) {
  const items = normalizeBucketsForWindow(buckets, windowKey)
  const bucketSecs = BUCKET_SECS[windowKey] || 3600

  return (
    <div className='sketch-bars-wrap'>
      <div className='sketch-bars'>
        {items.map((bucket, index) => {
          const total = Number(bucket?.total_count || 0)
          const success = Number(bucket?.success_count || 0)
          const reported = Number(bucket?.success_rate)
          const rate =
            total > 0
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    Number.isFinite(reported)
                      ? reported
                      : (success / total) * 100
                  )
                )
              : null
          const status =
            rate === null
              ? 'empty'
              : rate >= 90
                ? 'green'
                : rate >= 70
                  ? 'orange'
                  : 'red'
          const height =
            status === 'green'
              ? 100
              : status === 'orange'
                ? 60
                : status === 'red'
                  ? 20
                  : 100
          const start =
            baseTime == null
              ? null
              : new Date((baseTime + index * bucketSecs) * 1000)
          const end =
            baseTime == null
              ? null
              : new Date((baseTime + (index + 1) * bucketSecs) * 1000)
          const range =
            start && end
              ? `${formatClock(start)} - ${formatClock(end)}`
              : `${index + 1}`
          const content = `${range}\n${t('可用率')} ${(rate ?? 100).toFixed(1)}%`
          return (
            <BlockTooltip
              key={`${index}-${bucket?.index ?? index}`}
              content={content}
              wrapperClassName='sketch-bar-slot'
              wrapperStyle={{ height: '100%' }}
            >
              <span
                className={`sketch-bar ${status}`}
                style={{ height: `${height}%` }}
                aria-label={content}
              />
            </BlockTooltip>
          )
        })}
      </div>
      <div className='sketch-chart-legend'>
        {getWindowTicks(windowKey, t).map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  )
}

function SketchIncidentList({ stats, windowKey, t }) {
  const incidents = []
  ;(stats || []).forEach((stat) => {
    normalizeBucketsForWindow(stat?.buckets || [], windowKey).forEach(
      (bucket, index) => {
        const total = Number(bucket?.total_count || 0)
        if (total === 0) return
        const success = Number(bucket?.success_count || 0)
        const rate = Number.isFinite(Number(bucket?.success_rate))
          ? Number(bucket.success_rate)
          : (success / total) * 100
        if (rate < 90) incidents.push({ group: stat.group, rate, total, index })
      }
    )
  })
  incidents.sort((a, b) => a.rate - b.rate)
  const visible = incidents.slice(0, 5)

  return (
    <section className='sketch-card sketch-incidents'>
      <div className='sketch-card-title'>{t('历史事件记录')}</div>
      {visible.length === 0 ? (
        <p className='sketch-empty'>{t('暂无历史事件')}</p>
      ) : (
        <div className='sketch-incident-list'>
          {visible.map((incident) => (
            <article
              className='sketch-incident'
              key={`${incident.group}-${incident.index}`}
            >
              <div className='sketch-incident-date'>{t('监控记录')}</div>
              <div className='sketch-incident-title'>
                <span className='sketch-incident-dot' />
                {incident.group} · {incident.rate.toFixed(1)}% {t('可用率')}
              </div>
              <p>
                {t('该分组在当前时间范围内出现可用率下降')} ·{' '}
                {incident.total.toLocaleString()} {t('次')}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function SketchStatusPageMonitor() {
  const { t } = useGroupMonitorTranslation()
  const [stats, setStats] = useState([])
  const [serverEnabledGroups, setServerEnabledGroups] = useState(null)
  const [modelDetail, setModelDetail] = useState({})
  const [windowKey, setWindowKey] = useState('24h')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const timerRef = useRef(null)
  const windowRef = useRef(windowKey)

  const fetchStats = useCallback(
    async (requestedWindow = windowRef.current) => {
      setRefreshing(true)
      try {
        const res = await API.get(
          `/api/group_monitor/status?window=${requestedWindow}&model_detail=true`
        )
        if (res.data?.success) {
          setStats(Array.isArray(res.data.data) ? res.data.data : [])
          setModelDetail(
            res.data.model_detail && typeof res.data.model_detail === 'object'
              ? res.data.model_detail
              : {}
          )
          setLastUpdated(new Date())
        }
      } catch {
        // Keep the last successful snapshot visible during a temporary refresh failure.
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    []
  )

  useEffect(() => {
    windowRef.current = windowKey
  }, [windowKey])

  useEffect(() => {
    fetchStats('24h')
    timerRef.current = setInterval(() => fetchStats(windowRef.current), 60000)
    return () => clearInterval(timerRef.current)
  }, [fetchStats])

  useEffect(() => {
    if (!loading) fetchStats(windowKey)
  }, [windowKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const total = stats.reduce(
    (sum, stat) => sum + Number(stat?.total_count || 0),
    0
  )
  const success = stats.reduce(
    (sum, stat) => sum + Number(stat?.success_count || 0),
    0
  )
  const overallRate = total > 0 ? (success / total) * 100 : null
  const statusKey =
    overallRate === null
      ? 'empty'
      : overallRate >= 90
        ? 'green'
        : overallRate >= 70
          ? 'orange'
          : 'red'
  const statusColor =
    statusKey === 'green'
      ? 'var(--sketch-green)'
      : statusKey === 'orange'
        ? 'var(--sketch-orange)'
        : statusKey === 'red'
          ? 'var(--sketch-red)'
          : 'var(--muted-foreground)'
  const latencySeries = getPublicLatencySeries(stats, windowKey).filter(
    (value) => value !== null && Number.isFinite(value)
  )
  const averageLatency = latencySeries.length
    ? Math.round(
        latencySeries.reduce((sum, value) => sum + value, 0) /
          latencySeries.length
      )
    : null
  const updatedLabel = lastUpdated
    ? lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '--'

  const title =
    statusKey === 'green'
      ? t('所有系统运行正常')
      : statusKey === 'orange'
        ? t('部分服务降级')
        : statusKey === 'red'
          ? t('服务中断')
          : t('等待请求数据')
  const description =
    statusKey === 'green'
      ? t('所有服务均在线且运行正常。')
      : statusKey === 'orange'
        ? t('部分服务响应延迟。')
        : statusKey === 'red'
          ? t('当前存在活动状态的故障事件。')
          : t('等待请求数据')

  return (
    <main className='sketch-status-page'>
      <header className='sketch-status-header' aria-label={t('状态监控')}>
        <div className='sketch-header-actions'>
          <span className='sketch-refresh-indicator'>
            {refreshing ? '...' : '60s'}
            <span className='sketch-refresh-ring' aria-hidden='true' />
          </span>
          <button
            type='button'
            className='sketch-button'
            onClick={() => fetchStats()}
            disabled={refreshing}
          >
            {t('刷新')}
          </button>
        </div>
      </header>

      <section className='sketch-card sketch-overview-card'>
        <div className='sketch-hero-left'>
          <span
            className='sketch-status-icon'
            style={{
              color: statusColor,
              background: `color-mix(in srgb, ${statusColor} 15%, transparent)`,
            }}
          >
            {statusKey === 'green'
              ? '✓'
              : statusKey === 'orange'
                ? '!'
                : statusKey === 'red'
                  ? '×'
                  : '−'}
          </span>
          <div className='sketch-hero-text'>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        </div>
        <div className='sketch-metrics-mini'>
          <div className='sketch-metric-mini-item'>
            <div className='sketch-metric-mini-value'>
              {overallRate === null ? '--' : `${overallRate.toFixed(2)}%`}
            </div>
            <div className='sketch-metric-mini-label'>{t('平均可用率')}</div>
          </div>
          <div className='sketch-metric-mini-item'>
            <div className='sketch-metric-mini-value'>
              {averageLatency === null ? '--' : `${averageLatency}ms`}
            </div>
            <div className='sketch-metric-mini-label'>P99 {t('延迟')}</div>
          </div>
        </div>
      </section>

      <section className='sketch-card sketch-services-card'>
        <div className='sketch-card-header'>
          <div className='sketch-card-title'>{t('服务监控指标')}</div>
          <div className='sketch-time-tabs'>
            {getPublicWindowOptions(t).map((option) => (
              <button
                type='button'
                key={option.value}
                className={windowKey === option.value ? 'active' : ''}
                onClick={() => setWindowKey(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        {loading && stats.length === 0 ? (
          <p className='sketch-empty'>{t('加载中...')}</p>
        ) : stats.length === 0 ? (
          <p className='sketch-empty'>{t('暂无监控数据')}</p>
        ) : (
          <div className='sketch-service-list'>
            {stats.map((stat) => {
              const rate = getStatPct(stat)
              const status =
                rate === null
                  ? 'empty'
                  : rate >= 90
                    ? 'green'
                    : rate >= 70
                      ? 'orange'
                      : 'red'
              const models = Array.isArray(modelDetail[stat.group])
                ? modelDetail[stat.group]
                : []
              const buckets = normalizeBucketsForWindow(stat.buckets, windowKey)
              const baseTime = stat.updated_at
                ? stat.updated_at -
                  buckets.length * (BUCKET_SECS[windowKey] || 3600)
                : null
              return (
                <SketchServiceRow
                  key={stat.group}
                  stat={stat}
                  rate={rate}
                  status={status}
                  models={models}
                  buckets={buckets}
                  windowKey={windowKey}
                  baseTime={baseTime}
                  t={t}
                />
              )
            })}
          </div>
        )}
      </section>

      <section className='sketch-card sketch-latency-card'>
        <div className='sketch-card-header sketch-latency-header'>
          <div className='sketch-card-title'>
            P99 {t('响应延迟')} (API Latency)
          </div>
          <span>
            {total.toLocaleString()} {t('次')}
          </span>
        </div>
        <SketchLatencyChart stats={stats} windowKey={windowKey} t={t} />
      </section>

      <SketchIncidentList stats={stats} windowKey={windowKey} t={t} />
      <style>{`
        .sketch-status-page {
          --sketch-green: #10b981;
          --sketch-orange: #f59e0b;
          --sketch-red: #ef4444;
          --sketch-blue: #3b82f6;
          --sketch-bg: var(--background);
          --sketch-card: var(--card);
          --sketch-element: var(--muted);
          --sketch-border: var(--border);
          --sketch-primary-text: var(--foreground);
          --sketch-secondary-text: var(--muted-foreground);
          width: 100%;
          min-height: 100%;
          box-sizing: border-box;
          padding: 32px 16px;
          color: var(--sketch-primary-text);
          background: var(--sketch-bg);
          font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          line-height: 1.5;
          -webkit-font-smoothing: antialiased;
        }
        .sketch-status-page * { box-sizing: border-box; }
        .sketch-status-header,
        .sketch-card { width: min(800px, 100%); margin-right: auto; margin-left: auto; }
        .sketch-status-header { display: flex; align-items: center; justify-content: flex-end; min-height: 32px; margin-bottom: 24px; }
        .sketch-header-actions { display: flex; align-items: center; gap: 8px; }
        .sketch-refresh-indicator { display: flex; align-items: center; gap: 6px; margin-right: 8px; color: var(--sketch-secondary-text); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
        .sketch-refresh-ring { position: relative; display: block; width: 16px; height: 16px; border: 2px solid var(--sketch-border); border-top-color: var(--sketch-secondary-text); border-radius: 50%; }
        .sketch-button { display: inline-flex; height: 32px; align-items: center; justify-content: center; gap: 6px; border: 1px solid var(--sketch-border); border-radius: 6px; padding: 0 12px; background: var(--sketch-card); color: var(--sketch-secondary-text); box-shadow: 0 1px 2px color-mix(in srgb, var(--foreground) 12%, transparent); cursor: pointer; font-family: inherit; font-size: 13px; font-weight: 500; }
        .sketch-button:hover:not(:disabled) { border-color: var(--foreground); color: var(--sketch-primary-text); }
        .sketch-button:disabled { cursor: wait; opacity: .6; }
        .sketch-card { margin-bottom: 20px; border: 1px solid var(--sketch-border); border-radius: 12px; padding: 24px 28px; background: var(--sketch-card); box-shadow: 0 1px 2px color-mix(in srgb, var(--foreground) 18%, transparent); }
        .sketch-overview-card { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
        .sketch-hero-left { display: flex; align-items: center; gap: 16px; min-width: 0; }
        .sketch-status-icon { display: flex; width: 40px; height: 40px; flex: 0 0 40px; align-items: center; justify-content: center; border-radius: 50%; font-size: 24px; font-weight: 700; }
        .sketch-hero-text { min-width: 0; }
        .sketch-hero-text h1 { margin: 0 0 2px; font-size: 20px; font-weight: 600; letter-spacing: 0; }
        .sketch-hero-text p { margin: 0; color: var(--sketch-secondary-text); font-size: 13px; }
        .sketch-metrics-mini { display: flex; gap: 24px; text-align: right; }
        .sketch-metric-mini-item { display: flex; flex-direction: column; }
        .sketch-metric-mini-value { color: var(--sketch-primary-text); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 18px; font-weight: 700; }
        .sketch-metric-mini-label { color: var(--sketch-secondary-text); font-size: 12px; white-space: nowrap; }
        .sketch-card-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
        .sketch-card-title { font-size: 15px; font-weight: 600; }
        .sketch-time-tabs { display: flex; gap: 0; padding: 4px; border-radius: 8px; background: var(--sketch-element); }
        .sketch-time-tabs button { border: 0; border-radius: 6px; padding: 4px 12px; background: transparent; color: var(--sketch-secondary-text); cursor: pointer; font-family: inherit; font-size: 12px; font-weight: 500; white-space: nowrap; }
        .sketch-time-tabs button:hover { color: var(--sketch-primary-text); }
        .sketch-time-tabs button.active { background: var(--sketch-card); color: var(--sketch-primary-text); box-shadow: 0 1px 2px color-mix(in srgb, var(--foreground) 15%, transparent); }
        .sketch-service-list { display: flex; flex-direction: column; gap: 24px; }
        .sketch-service-item { display: flex; flex-direction: column; min-width: 0; }
        .sketch-service-head { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 6px; border: 0; padding: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; text-align: left; }
        .sketch-service-head:disabled { cursor: default; }
        .sketch-service-head:not(:disabled):hover .sketch-service-name { color: var(--sketch-primary-text); }
        .sketch-service-name-group { display: flex; min-width: 0; align-items: center; gap: 8px; }
        .sketch-service-name { overflow: hidden; color: var(--sketch-secondary-text); text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 500; transition: color .2s; }
        .sketch-service-uptime { flex: 0 0 auto; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 14px; font-weight: 600; }
        .sketch-chevron { width: 16px; height: 16px; flex: 0 0 16px; color: var(--sketch-secondary-text); transition: transform .3s; }
        .sketch-chevron.open { transform: rotate(180deg); }
        .sketch-chevron-placeholder { display: block; width: 16px; height: 16px; flex: 0 0 16px; }
        .sketch-sub-services { display: flex; max-height: 0; flex-direction: column; gap: 8px; overflow: hidden; padding-left: 24px; opacity: 0; transition: max-height .3s ease-out, opacity .3s ease-out, margin-bottom .3s ease-out; }
        .sketch-sub-services.open { max-height: 400px; margin-bottom: 8px; opacity: 1; }
        .sketch-sub-service-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 2px 0; color: var(--sketch-secondary-text); font-size: 13px; }
        .sketch-sub-service-name { display: flex; min-width: 0; align-items: center; gap: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sketch-sub-service-status { flex: 0 0 auto; font-weight: 500; }
        .sketch-sub-status-dot { width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; }
        .sketch-bars-wrap { position: relative; min-width: 0; }
        .sketch-bars { display: flex; height: 44px; min-height: 44px; align-items: flex-end; gap: 3px; overflow: hidden; border-radius: 2px; }
        .sketch-bar-slot { display: flex; width: 100%; height: 100%; min-width: 0; min-height: 0; flex: 1 1 0; align-items: flex-end; }
        .sketch-bar { display: block; width: 100%; min-width: 2px; flex: 0 0 auto; border-radius: 2px 2px 0 0; cursor: pointer; transition: opacity .2s; }
        .sketch-bar.green { background: var(--sketch-green); opacity: .8; }
        .sketch-bar.orange { background: var(--sketch-orange); opacity: .9; }
        .sketch-bar.red { background: var(--sketch-red); opacity: 1; }
        .sketch-bar.empty { background: var(--sketch-element); opacity: .65; }
        .sketch-bars:hover .sketch-bar { opacity: .3; }
        .sketch-bars .sketch-bar:hover { opacity: 1; }
        .sketch-chart-legend { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 6px; color: var(--sketch-secondary-text); font-size: 11.5px; }
        .sketch-chart-legend span { min-width: 0; flex: 1; overflow: hidden; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
        .sketch-chart-legend span:first-child { text-align: left; }
        .sketch-chart-legend span:last-child { text-align: right; }
        .sketch-latency-card { padding-bottom: 24px; }
        .sketch-latency-header { margin-bottom: 8px; }
        .sketch-latency-header > span { color: var(--sketch-secondary-text); font-size: 12px; }
        .sketch-latency-chart { position: relative; width: 100%; height: 120px; margin-top: 8px; }
        .sketch-latency-grid { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; }
        .sketch-latency-grid span { display: block; border-top: 1px solid color-mix(in srgb, var(--sketch-border) 65%, transparent); }
        .sketch-latency-chart svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
        .sketch-latency-line { fill: none; stroke: var(--sketch-blue); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
        .sketch-latency-current { position: absolute; right: 0; bottom: 0; color: var(--sketch-secondary-text); font-size: 12px; }
        .sketch-latency-current strong { color: var(--sketch-primary-text); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
        .sketch-latency-empty { display: grid; height: 120px; place-items: center; color: var(--sketch-secondary-text); font-size: 13px; }
        .sketch-incidents { margin-bottom: 0; }
        .sketch-incidents > .sketch-card-title { margin-bottom: 16px; }
        .sketch-incident-list { display: flex; flex-direction: column; gap: 16px; }
        .sketch-incident { padding-bottom: 16px; border-bottom: 1px solid var(--sketch-border); }
        .sketch-incident:last-child { border-bottom: 0; padding-bottom: 0; }
        .sketch-incident-date { margin-bottom: 4px; color: var(--sketch-secondary-text); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; }
        .sketch-incident-title { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 14px; font-weight: 600; }
        .sketch-incident-dot { width: 8px; height: 8px; flex: 0 0 8px; border-radius: 50%; background: var(--sketch-orange); }
        .sketch-incident p { margin: 0; color: var(--sketch-secondary-text); font-size: 13px; line-height: 1.5; }
        .sketch-empty { margin: 0; color: var(--sketch-secondary-text); text-align: center; font-size: 13px; }
        @media (max-width: 600px) {
          .sketch-status-page { padding: 24px 16px 36px; }
          .sketch-overview-card { align-items: flex-start; flex-direction: column; gap: 16px; }
          .sketch-metrics-mini { width: 100%; justify-content: flex-start; gap: 32px; text-align: left; }
          .sketch-card { padding: 20px; }
          .sketch-card-header { align-items: flex-start; flex-direction: column; }
          .sketch-time-tabs { width: 100%; overflow-x: auto; }
          .sketch-time-tabs button { flex: 1 0 auto; }
          .sketch-service-name { max-width: 64vw; }
          .sketch-sub-service-status { font-size: 12px; }
          .sketch-chart-legend { font-size: 10px; }
        }
      `}</style>
    </main>
  )
}

function SketchServiceRow({
  stat,
  rate,
  status,
  models,
  buckets,
  windowKey,
  baseTime,
  t,
}) {
  const [open, setOpen] = useState(false)
  const statusText =
    status === 'green'
      ? t('运行正常')
      : status === 'orange'
        ? t('性能下降')
        : status === 'red'
          ? t('服务中断')
          : t('暂无数据')
  const statusColor =
    status === 'green'
      ? 'var(--sketch-green)'
      : status === 'orange'
        ? 'var(--sketch-orange)'
        : status === 'red'
          ? 'var(--sketch-red)'
          : 'var(--muted-foreground)'
  const canExpand = models.length > 0

  return (
    <div className='sketch-service-item'>
      <button
        type='button'
        className='sketch-service-head'
        onClick={() => canExpand && setOpen((value) => !value)}
        disabled={!canExpand}
        aria-expanded={canExpand ? open : undefined}
      >
        <span className='sketch-service-name-group'>
          {canExpand ? (
            <svg
              className={`sketch-chevron ${open ? 'open' : ''}`}
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              strokeLinejoin='round'
              aria-hidden='true'
            >
              <polyline points='6 9 12 15 18 9' />
            </svg>
          ) : (
            <span className='sketch-chevron-placeholder' />
          )}
          <span className='sketch-service-name' title={stat.group}>
            {stat.group}
          </span>
        </span>
        <span className='sketch-service-uptime' style={{ color: statusColor }}>
          {rate === null ? '--' : `${rate.toFixed(2)}%`}
        </span>
      </button>
      {canExpand && (
        <div className={`sketch-sub-services ${open ? 'open' : ''}`}>
          {models.map((model) => {
            const modelRate = getStatPct(model)
            const modelStatus =
              modelRate === null
                ? 'empty'
                : modelRate >= 90
                  ? 'green'
                  : modelRate >= 70
                    ? 'orange'
                    : 'red'
            const modelColor =
              modelStatus === 'green'
                ? 'var(--sketch-green)'
                : modelStatus === 'orange'
                  ? 'var(--sketch-orange)'
                  : modelStatus === 'red'
                    ? 'var(--sketch-red)'
                    : 'var(--muted-foreground)'
            return (
              <div className='sketch-sub-service-item' key={model.model_name}>
                <span className='sketch-sub-service-name'>
                  <span
                    className='sketch-sub-status-dot'
                    style={{ background: modelColor }}
                  />
                  {model.model_name}
                </span>
                <span
                  className='sketch-sub-service-status'
                  style={{ color: modelColor }}
                >
                  {modelRate === null
                    ? t('暂无数据')
                    : modelStatus === 'green'
                      ? t('运行正常')
                      : modelStatus === 'orange'
                        ? t('性能下降')
                        : t('服务中断')}
                </span>
              </div>
            )
          })}
        </div>
      )}
      <SketchStatusBars
        buckets={buckets}
        windowKey={windowKey}
        baseTime={baseTime}
        t={t}
      />
    </div>
  )
}

function GroupMonitorEntry() {
  return <AdminGroupMonitorPage />
}

function AdminGroupMonitorPage() {
  const { t, i18n } = useGroupMonitorTranslation()
  const { status } = useStatus()
  const user = useAuthStore((state) => state.auth.user)
  const admin = Number(user?.role || 0) >= ROLE.ADMIN
  const language =
    i18n?.resolvedLanguage ||
    i18n?.language ||
    status?.locale ||
    document.documentElement.lang ||
    'zh-CN'
  const userGroupDisplayNames = useMemo(
    () => status?.user_group_display_names_localized || {},
    [status?.user_group_display_names_localized]
  )
  const displayGroup = useMemo(
    () => (group) =>
      getGroupDisplayName(group, userGroupDisplayNames, language),
    [userGroupDisplayNames, language]
  )

  const [stats, setStats] = useState([])
  const [serverEnabledGroups, setServerEnabledGroups] = useState(null)
  const [modelDetail, setModelDetail] = useState({})
  const [canSeeModelDetail, setCanSeeModelDetail] = useState(false)
  const [statsLoading, setStatsLoading] = useState(false)
  const [windowKey, setWindowKey] = useState(null)
  const [defaultWindowLoaded, setDefaultWindowLoaded] = useState(false)
  const [config, setConfig] = useState({
    enabled_groups: [],
    refresh_interval: 60,
    public_visible: false,
    model_detail_visible: false,
    default_window: '6h',
  })
  const [allGroups, setAllGroups] = useState([])
  const [configLoading, setConfigLoading] = useState(false)
  const [configLoaded, setConfigLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const [lastUpdated, setLastUpdated] = useState('')
  const [searchKeyword, setSearchKeyword] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const timerRef = useRef(null)
  const countdownRef = useRef(null)
  const networkErrorRef = useRef(false)

  const fetchStats = useCallback(
    async (win) => {
      const w = win || windowKey || '6h'
      setStatsLoading(true)
      try {
        const params = new URLSearchParams({ window: w })
        params.set('model_detail', 'true')
        const res = await API.get(
          `/api/group_monitor/status?${params.toString()}`
        )
        if (res.data.success) {
          networkErrorRef.current = false
          setStats(Array.isArray(res.data.data) ? res.data.data : [])
          if (Array.isArray(res.data.enabled_groups)) {
            setServerEnabledGroups(res.data.enabled_groups)
          }
          setModelDetail(
            res.data.model_detail && typeof res.data.model_detail === 'object'
              ? res.data.model_detail
              : {}
          )
          setCanSeeModelDetail(!!res.data.model_detail_visible)
          // On first load, use the server-configured default window
          if (!defaultWindowLoaded && res.data.default_window) {
            const dw = res.data.default_window
            setWindowKey(dw)
            setDefaultWindowLoaded(true)
            // If the server default differs from what we just fetched, re-fetch with correct window
            if (dw !== w) {
              setStatsLoading(false)
              fetchStats(dw)
              return
            }
          } else if (!defaultWindowLoaded) {
            setWindowKey('6h')
            setDefaultWindowLoaded(true)
          }
          const now = new Date()
          setLastUpdated(
            `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`
          )
        } else {
          showError(res.data.message)
        }
      } catch (error) {
        const isNetworkError =
          error?.code === 'ERR_NETWORK' ||
          error?.message === 'Network Error' ||
          !error?.response
        if (isNetworkError) {
          if (!networkErrorRef.current) {
            console.warn(
              'Group monitor API unavailable, polling paused.',
              error
            )
            networkErrorRef.current = true
          }
          if (timerRef.current) clearInterval(timerRef.current)
          if (countdownRef.current) clearInterval(countdownRef.current)
        } else {
          showError(t('获取分组监控数据失败'))
        }
      } finally {
        setStatsLoading(false)
      }
    },
    [windowKey, defaultWindowLoaded, admin, t]
  )

  const fetchConfig = useCallback(async () => {
    if (!admin) return
    setConfigLoading(true)
    try {
      const [cfgRes, grpRes] = await Promise.all([
        API.get('/api/group_monitor/admin/config'),
        API.get('/api/group/selectable'),
      ])
      if (cfgRes.data.success) {
        setConfig(cfgRes.data.data)
        setConfigLoaded(true)
      }
      if (grpRes.data.success)
        setAllGroups(Array.isArray(grpRes.data.data) ? grpRes.data.data : [])
    } catch {
      showError(t('获取配置失败'))
    } finally {
      setConfigLoading(false)
    }
  }, [admin, t])

  const saveConfig = async () => {
    setSaving(true)
    try {
      const res = await API.put('/api/group_monitor/admin/config', config)
      if (res.data.success) {
        showSuccess(t('配置已保存'))
        setTimeout(() => fetchStats(), 800)
      } else showError(res.data.message)
    } catch {
      showError(t('保存配置失败'))
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    fetchStats()
    if (admin) fetchConfig()
  }, []) // eslint-disable-line

  // Re-fetch when window changes (skip initial null)
  useEffect(() => {
    if (windowKey) fetchStats(windowKey)
  }, [windowKey]) // eslint-disable-line

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (countdownRef.current) clearInterval(countdownRef.current)

    const ms = Math.max(10, config.refresh_interval ?? 60) * 1000
    setCountdown(Math.round(ms / 1000))

    timerRef.current = setInterval(() => {
      fetchStats()
      setCountdown(Math.round(ms / 1000))
    }, ms)

    countdownRef.current = setInterval(() => {
      setCountdown((c) => (c > 0 ? c - 1 : 0))
    }, 1000)

    return () => {
      clearInterval(timerRef.current)
      clearInterval(countdownRef.current)
    }
  }, [config.refresh_interval, fetchStats])

  const activeWindowKey = windowKey || '6h'
  const monitoredStats = stats.filter((stat) => {
    const enabledGroups =
      admin && configLoaded ? config.enabled_groups : serverEnabledGroups
    if (!Array.isArray(enabledGroups)) {
      return true
    }
    return enabledGroups.includes(String(stat.group || ''))
  })
  const filteredStats = monitoredStats.filter(
    (stat) =>
      !searchKeyword.trim() ||
      String(stat.group || '')
        .toLowerCase()
        .includes(searchKeyword.trim().toLowerCase())
  )
  const pageSize = 12
  const totalPages = Math.max(1, Math.ceil(filteredStats.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const pagedStats = filteredStats.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [searchKeyword, activeWindowKey])

  return (
    <div className='gm-page-shell gm-tw-page text-foreground mx-auto box-border h-full min-h-0 w-full max-w-7xl flex-1 overflow-x-hidden overflow-y-auto bg-transparent px-3 pt-2 pb-8 sm:px-4 sm:pb-16 md:px-6'>
      <div className='mb-6 flex flex-col items-stretch justify-between gap-4 sm:mb-9 sm:flex-row sm:items-end'>
        <div>
          <div className='mb-1.5 flex items-center gap-3'>
            <h1 className='text-foreground text-xl leading-tight font-extrabold sm:text-[30px]'>
              {t('分组状态监控')}
            </h1>
            <span className='bg-primary/10 text-primary inline-flex h-8 w-8 items-center justify-center rounded-xl shadow-sm'>
              <svg className='h-5 w-5' viewBox='0 0 24 24' fill='currentColor'>
                <path d='M12 2 20 5.5v6.2c0 5.2-3.1 8.5-8 10.3-4.9-1.8-8-5.1-8-10.3V5.5L12 2Zm3.7 7.2-5 5-2.2-2.2-1.5 1.5 3.7 3.7 6.5-6.5-1.5-1.5Z' />
              </svg>
            </span>
          </div>
          <p className='text-muted-foreground m-0 flex items-center gap-2 text-[13px] font-normal'>
            <span className='gm-pulse-dot' />
            {filteredStats.length > 0
              ? `${t('分组状态监控')} · ${t('共监控')} ${filteredStats.length} ${t('个分组')}`
              : t('监控说明')}
            {lastUpdated && ` · ${t('最后更新')} ${lastUpdated}`}
          </p>
        </div>

        <div className='flex w-full items-center gap-2 sm:w-auto'>
          <button
            type='button'
            className='gm-refresh-btn border-border bg-card text-foreground/80 hover:bg-muted/40 inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border px-3 text-sm font-semibold transition sm:flex-none sm:px-4'
            onClick={() => {
              fetchStats()
              setCountdown(config.refresh_interval ?? 60)
            }}
            disabled={statsLoading}
          >
            <svg
              width='14'
              height='14'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2'
              strokeLinecap='round'
              strokeLinejoin='round'
              style={{
                animation: statsLoading
                  ? 'gm-spin 0.7s linear infinite'
                  : 'none',
              }}
            >
              <polyline points='23 4 23 10 17 10' />
              <path d='M20.49 15a9 9 0 1 1-2.12-9.36L23 10' />
            </svg>
            {countdown > 0
              ? `${joinNumberText(countdown, pluralizeUnit(countdown, t('秒')))} · `
              : ''}
            {t('自动刷新')}
          </button>
          <Select
            value={activeWindowKey}
            onChange={setWindowKey}
            optionList={getWindowOptions(t)}
            style={{ width: 112, maxWidth: '35%' }}
            size='default'
          />
        </div>
      </div>

      <SummaryStrip stats={filteredStats} windowKey={activeWindowKey} t={t} />

      <div className='mb-5 flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4'>
        <div className='flex max-w-full items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0'>
          <span className='text-muted-foreground mr-1 text-sm font-bold'>
            {t('时间粒度')}:
          </span>
          {getWindowOptions(t)
            .slice()
            .reverse()
            .map((opt) => (
              <button
                key={opt.value}
                type='button'
                onClick={() => setWindowKey(opt.value)}
                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-md border px-3 text-xs font-bold transition sm:px-4 ${
                  activeWindowKey === opt.value
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted/40'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-sm ${activeWindowKey === opt.value ? 'bg-primary-foreground/90' : 'bg-muted-foreground/60'}`}
                />
                {t(opt.label)} (
                {opt.value === '1h' || opt.value === '6h' ? 60 : 24})
              </button>
            ))}
        </div>
        <div className='flex w-full items-center gap-2 sm:w-auto sm:gap-3'>
          <div className='relative min-w-0 flex-1 sm:flex-none'>
            <svg
              className='text-muted-foreground/70 pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.2'
            >
              <circle cx='11' cy='11' r='7' />
              <path d='m21 21-4.3-4.3' />
            </svg>
            <input
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder={t('搜索分组名称...')}
              className='border-border bg-card text-foreground/80 placeholder:text-muted-foreground/70 focus:border-ring focus:ring-ring/20 h-10 w-full rounded-md border pr-4 pl-11 text-sm font-medium transition outline-none focus:ring-2 sm:w-72'
            />
          </div>
          <button
            type='button'
            className='bg-primary text-primary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm'
          >
            <svg
              className='h-5 w-5'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.3'
            >
              <rect x='4' y='4' width='6' height='6' rx='1.5' />
              <rect x='14' y='4' width='6' height='6' rx='1.5' />
              <rect x='14' y='14' width='6' height='6' rx='1.5' />
              <rect x='4' y='14' width='6' height='6' rx='1.5' />
            </svg>
          </button>
          <button
            type='button'
            className='bg-card/85 text-primary hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-sm sm:flex'
          >
            <svg
              className='h-5 w-5'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.3'
              strokeLinecap='round'
            >
              <path d='M8 6h13' />
              <path d='M8 12h13' />
              <path d='M8 18h13' />
              <path d='M3 6h.01' />
              <path d='M3 12h.01' />
              <path d='M3 18h.01' />
            </svg>
          </button>
        </div>
      </div>

      {statsLoading && filteredStats.length === 0 ? (
        <div className='py-20 text-center'>
          <Spin size='large' />
        </div>
      ) : filteredStats.length === 0 ? (
        <div className='border-border/80 bg-card/80 text-muted-foreground/70 mb-10 rounded-2xl border py-20 text-center text-sm shadow-sm'>
          <svg
            width='48'
            height='48'
            viewBox='0 0 24 24'
            fill='none'
            stroke='currentColor'
            strokeWidth='1.5'
            style={{ opacity: 0.3, display: 'block', margin: '0 auto 12px' }}
          >
            <path d='M22 12h-4l-3 9L9 3l-3 9H2' />
          </svg>
          {admin
            ? t('暂无监控数据，请在下方配置要监控的分组后保存')
            : t('暂无监控数据')}
        </div>
      ) : (
        <div className='mb-10 space-y-5'>
          <div className='border-border bg-card overflow-hidden rounded-lg border shadow-sm'>
            <div className='grid lg:grid-cols-2'>
              {pagedStats.map((stat, index) => (
                <div
                  key={stat.group}
                  className={`border-border/80 border-b ${index % 2 === 0 ? 'lg:border-r' : ''}`}
                >
                  <GroupDashboardRow
                    stat={stat}
                    modelStats={modelDetail[stat.group]}
                    windowKey={activeWindowKey}
                    showModelToggle={admin || canSeeModelDetail}
                    displayGroupName={displayGroup(stat.group)}
                    cell
                  />
                </div>
              ))}
            </div>
            <div className='border-border bg-muted/40 flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3'>
              <div className='text-muted-foreground text-xs font-semibold'>
                {t('共')} {filteredStats.length} {t('个分组')}
              </div>
              <div className='flex items-center gap-2'>
                <button
                  type='button'
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className='bg-card text-muted-foreground hover:text-primary flex h-8 w-8 items-center justify-center rounded-lg shadow-sm transition disabled:cursor-not-allowed disabled:opacity-40'
                >
                  <svg
                    className='h-4 w-4'
                    viewBox='0 0 24 24'
                    fill='none'
                    stroke='currentColor'
                    strokeWidth='2.4'
                  >
                    <path d='m15 18-6-6 6-6' />
                  </svg>
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .slice(0, 5)
                  .map((page) => (
                    <button
                      key={page}
                      type='button'
                      onClick={() => setCurrentPage(page)}
                      className={`h-8 min-w-8 rounded-lg px-2 text-sm font-bold transition ${
                        page === safePage
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'bg-card text-muted-foreground hover:text-primary shadow-sm'
                      }`}
                    >
                      {page}
                    </button>
                  ))}
                <button
                  type='button'
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  className='bg-card text-muted-foreground hover:text-primary flex h-8 w-8 items-center justify-center rounded-lg shadow-sm transition disabled:cursor-not-allowed disabled:opacity-40'
                >
                  <svg
                    className='h-4 w-4'
                    viewBox='0 0 24 24'
                    fill='none'
                    stroke='currentColor'
                    strokeWidth='2.4'
                  >
                    <path d='m9 18 6-6-6-6' />
                  </svg>
                </button>
              </div>
            </div>
          </div>
          <RightInsights
            stats={filteredStats}
            windowKey={activeWindowKey}
            t={t}
          />
        </div>
      )}
      {admin && (
        <GlassSection
          title={t('监控配置')}
          icon={
            <svg
              width='16'
              height='16'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2.5'
              strokeLinecap='round'
              strokeLinejoin='round'
            >
              <path d='M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' />
              <circle cx='12' cy='12' r='3' />
            </svg>
          }
        >
          {configLoading ? (
            <div className='p-6 text-center'>
              <Spin />
            </div>
          ) : (
            <div className='flex flex-col gap-5'>
              <div>
                <div className='text-foreground mb-2 text-sm font-semibold'>
                  {t('监控分组')}
                </div>
                <Select
                  multiple
                  maxTagCount={8}
                  style={{ width: '100%', maxWidth: 560 }}
                  optionList={(Array.isArray(allGroups) ? allGroups : []).map(
                    (g) => ({ label: displayGroup(g), value: g })
                  )}
                  placeholder={t('选择要监控的分组')}
                  value={
                    Array.isArray(config.enabled_groups)
                      ? config.enabled_groups
                      : []
                  }
                  onChange={(v) =>
                    setConfig((c) => ({ ...c, enabled_groups: v }))
                  }
                />
              </div>
              <div>
                <div className='text-foreground mb-2 text-sm font-semibold'>
                  {t('刷新间隔（秒）')}
                </div>
                <div className='flex items-center gap-3'>
                  <InputNumber
                    min={10}
                    max={3600}
                    style={{ width: 140 }}
                    value={config.refresh_interval ?? 60}
                    onChange={(v) =>
                      setConfig((c) => ({ ...c, refresh_interval: v }))
                    }
                  />
                  <span className='text-muted-foreground/70 text-xs'>
                    {t('最少 10 秒')}
                  </span>
                </div>
              </div>
              <div className='flex items-center gap-3'>
                <span className='text-foreground text-sm font-semibold'>
                  {t('公开可见')}
                </span>
                <Switch
                  checked={Boolean(config.public_visible)}
                  onChange={(v) =>
                    setConfig((c) => ({ ...c, public_visible: v }))
                  }
                />
                <span className='text-muted-foreground/70 text-xs'>
                  {t('开启后普通用户也可查看')}
                </span>
              </div>
              <div className='flex items-center gap-3'>
                <span className='text-foreground text-sm font-semibold'>
                  {t('用户端模型详情')}
                </span>
                <Switch
                  checked={Boolean(config.model_detail_visible)}
                  onChange={(v) =>
                    setConfig((c) => ({ ...c, model_detail_visible: v }))
                  }
                />
                <span className='text-muted-foreground/70 text-xs'>
                  {t('开启后普通用户可展开查看模型详情')}
                </span>
              </div>
              <div>
                <div className='text-foreground mb-2 text-sm font-semibold'>
                  {t('默认时间窗口')}
                </div>
                <div className='flex items-center gap-3'>
                  <Select
                    value={config.default_window || '6h'}
                    onChange={(v) =>
                      setConfig((c) => ({ ...c, default_window: v }))
                    }
                    optionList={getWindowOptions(t)}
                    style={{ width: 140 }}
                  />
                  <span className='text-muted-foreground/70 text-xs'>
                    {t('用户打开页面时默认显示的时间范围')}
                  </span>
                </div>
              </div>
              <div>
                <button
                  type='button'
                  onClick={saveConfig}
                  disabled={saving}
                  className='bg-primary text-primary-foreground hover:bg-primary inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border-0 px-6 text-sm font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-70'
                >
                  <svg
                    width='14'
                    height='14'
                    viewBox='0 0 24 24'
                    fill='none'
                    stroke='currentColor'
                    strokeWidth='2.5'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                  >
                    <path d='M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z' />
                    <polyline points='17 21 17 13 7 13 7 21' />
                    <polyline points='7 3 7 8 15 8' />
                  </svg>
                  {saving ? t('保存中...') : t('保存配置')}
                </button>
              </div>
            </div>
          )}
        </GlassSection>
      )}

      <style>{`
        .gm-page-shell {
          min-height: 0;
          height: 100%;
          overflow-y: auto;
          overflow-x: hidden;
          scrollbar-gutter: stable;
        }
        .gm-native-spin { display: inline-block; width: 24px; height: 24px; border: 3px solid color-mix(in oklch, var(--primary) 25%, transparent); border-top-color: var(--primary); border-radius: 999px; animation: gm-spin .75s linear infinite; }
        .gm-native-spin-lg { width: 36px; height: 36px; border-width: 4px; }
        .gm-control option { background: Canvas; color: CanvasText; }
        .gm-tw-page {
          background: transparent !important;
        }

        @keyframes gm-spin {
          to { transform: rotate(360deg); }
        }

        @keyframes gm-pulse-ring {
          0%   { transform: scale(0.8); opacity: 0.5; }
          80%  { transform: scale(2);   opacity: 0;   }
          100% { transform: scale(2);   opacity: 0;   }
        }

        .gm-pulse-dot {
          display: inline-block;
          width: 6px; height: 6px;
          background: #10b981;
          border-radius: 50%;
          position: relative;
          flex-shrink: 0;
        }
        .gm-pulse-dot::after {
          content: '';
          position: absolute;
          top: -3px; left: -3px; right: -3px; bottom: -3px;
          border-radius: 50%;
          border: 1px solid #10b981;
          animation: gm-pulse-ring 2s cubic-bezier(0.215, 0.61, 0.355, 1) infinite;
        }

        .gm-card:hover {
          border-color: var(--border) !important;
          box-shadow: 0 8px 24px color-mix(in oklch, var(--foreground) 6%, transparent);
          transform: translateY(-1px);
        }

        .gm-refresh-btn {
          background: var(--card);
          border: 1px solid var(--border);
          padding: 8px 16px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 500;
          color: var(--foreground);
          cursor: pointer;
          box-shadow: 0 1px 2px color-mix(in oklch, var(--foreground) 4%, transparent);
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .gm-refresh-btn:hover:not(:disabled) {
          background: var(--muted);
          border-color: var(--border);
          box-shadow: 0 4px 12px color-mix(in oklch, var(--foreground) 6%, transparent);
          transform: translateY(-1px);
        }
        .gm-refresh-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        @keyframes gm-shine-sweep {
          0%   { left: -40%; opacity: 0; }
          10%  { opacity: 1; }
          70%  { opacity: 1; }
          100% { left: 120%; opacity: 0; }
        }

        .gm-timeline-track {
          position: relative;
          overflow: hidden;
        }
        .gm-timeline-track::after {
          content: '';
          position: absolute;
          top: 0;
          left: -40%;
          width: 30%;
          height: 100%;
          background: linear-gradient(
            90deg,
            transparent 0%,
            color-mix(in oklch, var(--foreground) 8%, transparent) 20%,
            color-mix(in oklch, var(--foreground) 18%, transparent) 50%,
            color-mix(in oklch, var(--foreground) 8%, transparent) 80%,
            transparent 100%
          );
          border-radius: inherit;
          animation: gm-shine-sweep 4s ease-in-out infinite;
          pointer-events: none;
          z-index: 1;
        }

        .gm-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 22px;
        }
        .gm-equal-bars-track::after {
          content: '';
          position: absolute;
          top: 0;
          bottom: 0;
          left: -35%;
          width: 22%;
          pointer-events: none;
          background: linear-gradient(90deg, transparent, color-mix(in oklch, var(--foreground) 18%, transparent), transparent);
          filter: blur(1px);
          animation: gm-shine-sweep 4.2s ease-in-out infinite;
        }
        @media (max-width: 768px) {
          .gm-grid {
            grid-template-columns: 1fr;
          }
          .gm-equal-bars-track {
            gap: 2px;
          }
        }
      `}</style>
    </div>
  )
}
