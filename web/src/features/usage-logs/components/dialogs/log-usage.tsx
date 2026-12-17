/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { TFunction } from 'i18next'
import { ReceiptText } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Label } from '@/components/ui/label'
import { BILLING_PRICING_VARS } from '@/features/pricing/lib/billing-expr'
import { compileBillingExpression } from '@/features/pricing/lib/billing-expression/parser'
import {
  getCachePriceLabels,
  getCachePricingMode,
} from '@/features/pricing/lib/cache-pricing'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'

import type { UsageLog } from '../../data/schema'
import { getUsageBillingPathLabel } from '../../lib/billing-path'
import {
  decodeBillingExprB64,
  getRecordedCacheMode,
  getTieredBillingSummary,
  hasAnyCacheTokens,
} from '../../lib/format'
import { isPerCallBilling } from '../../lib/utils'
import type { LogOtherData } from '../../types'
import { DetailRow } from './log-detail-layout'

type PriceRow = { field?: string; label: string; value: string }
type TokenRow = { field: string; label: string; count: number }

function formatRatio(ratio: number | undefined): string {
  if (ratio == null) return '-'
  return ratio.toFixed(4)
}

function billingRows(
  t: TFunction,
  props: {
    log: UsageLog
    other: LogOtherData
    isAdmin: boolean
  }
) {
  const { log, other, isAdmin } = props
  const isPerCall = isPerCallBilling(other.model_price)
  const isClaude = other.claude === true
  // OpenAI 12-hour cache writes have their own price, listed like Claude's.
  const hasCacheWrite12h = (other.cache_creation_tokens_12h || 0) > 0
  const isTieredExpr = other.billing_mode === 'tiered_expr'
  const tieredSummary = getTieredBillingSummary(other, log.model_name)

  const rows: PriceRow[] = []
  const priceOpts = { digitsLarge: 4, digitsSmall: 6, abbreviate: false }
  const fmtPrice = (usd: number) => formatBillingCurrencyFromUSD(usd, priceOpts)
  const baseInputUSD = other.model_ratio != null ? other.model_ratio * 2.0 : 0

  if (isTieredExpr) {
    rows.push({
      label: t('Billing Mode'),
      value: t('Dynamic Pricing'),
    })
    if (tieredSummary) {
      if (tieredSummary.tier.label) {
        rows.push({
          label: t('Matched Tier'),
          value: tieredSummary.tier.label,
        })
      }
      for (const entry of tieredSummary.priceEntries) {
        rows.push({
          label: t(entry.shortLabel),
          field: entry.field,
          value: `${fmtPrice(entry.price)}/${entry.unit ? t(entry.unit) : 'M'}`,
        })
      }
    } else {
      rows.push({
        label: t('Matched Tier'),
        value: other.matched_tier || t('No matching results'),
      })
    }
  } else if (isPerCall) {
    rows.push({ label: t('Billing Mode'), value: t('Per-call') })
    if (other.model_price != null) {
      rows.push({
        label: t('Model Price'),
        value: fmtPrice(other.model_price),
      })
    }
  } else {
    rows.push({ label: t('Billing Mode'), value: t('Per-token') })
    if (other.model_ratio != null) {
      rows.push({
        label: t('Input'),
        field: 'inputPrice',
        value: `${fmtPrice(baseInputUSD)}/M`,
      })
    }
    if (other.completion_ratio != null && other.model_ratio != null) {
      rows.push({
        label: t('Output'),
        field: 'outputPrice',
        value: `${fmtPrice(baseInputUSD * other.completion_ratio)}/M`,
      })
    }
  }

  const userGR = other.user_group_ratio
  const isUserGR = userGR != null && Number.isFinite(userGR) && userGR !== -1
  const effectiveGR = isUserGR ? userGR : other.group_ratio
  if (effectiveGR != null && Number.isFinite(effectiveGR)) {
    rows.push({
      label: isUserGR ? t('User Exclusive Ratio') : t('Group Ratio'),
      value: `${formatRatio(effectiveGR)}x`,
    })
  }

  if (
    !isTieredExpr &&
    (isClaude || hasCacheWrite12h) &&
    hasAnyCacheTokens(other)
  ) {
    if (other.cache_ratio != null && other.cache_ratio !== 1) {
      rows.push({
        label: t('Cache Read'),
        field: 'cacheReadPrice',
        value: `${fmtPrice(baseInputUSD * other.cache_ratio)}/M`,
      })
    }
    if (
      other.cache_creation_ratio != null &&
      other.cache_creation_ratio !== 1
    ) {
      rows.push({
        field: 'cacheCreatePrice',
        label: hasCacheWrite12h ? t('Cache Write (30m)') : t('Cache Write'),
        value: `${fmtPrice(baseInputUSD * other.cache_creation_ratio)}/M`,
      })
    }
    if (
      other.cache_creation_ratio_5m != null &&
      other.cache_creation_ratio_5m !== 0
    ) {
      rows.push({
        label: t('Cache Write (5m)'),
        field: 'cacheCreate5mPrice',
        value: `${fmtPrice(baseInputUSD * other.cache_creation_ratio_5m)}/M`,
      })
    }
    if (
      other.cache_creation_ratio_1h != null &&
      other.cache_creation_ratio_1h !== 0
    ) {
      rows.push({
        label: t('Cache Write (1h)'),
        field: 'cacheCreate1hPrice',
        value: `${fmtPrice(baseInputUSD * other.cache_creation_ratio_1h)}/M`,
      })
    }
    if (
      other.cache_creation_ratio_12h != null &&
      other.cache_creation_ratio_12h !== 0
    ) {
      rows.push({
        label: t('Cache Write (12h)'),
        field: 'cacheCreate12hPrice',
        value: `${fmtPrice(baseInputUSD * other.cache_creation_ratio_12h)}/M`,
      })
    }
  }

  if (!isTieredExpr) {
    if (other.audio_ratio != null && other.audio_ratio !== 1) {
      rows.push({
        label: t('Audio input'),
        value: `${fmtPrice(baseInputUSD * other.audio_ratio)}/M`,
      })
    }

    if (
      other.audio_completion_ratio != null &&
      other.audio_completion_ratio !== 1
    ) {
      rows.push({
        label: t('Audio output'),
        value: `${fmtPrice(baseInputUSD * other.audio_completion_ratio)}/M`,
      })
    }

    if (other.image_ratio != null && other.image_ratio !== 1) {
      rows.push({
        label: t('Image input'),
        value: `${fmtPrice(baseInputUSD * other.image_ratio)}/M`,
      })
    }
  }

  if (other.web_search && other.web_search_call_count) {
    rows.push({
      label: t('Web Search'),
      value: `${other.web_search_call_count}x${other.web_search_price ? ` (${fmtPrice(other.web_search_price)})` : ''}`,
    })
  }

  if (other.file_search && other.file_search_call_count) {
    rows.push({
      label: t('File Search'),
      value: `${other.file_search_call_count}x${other.file_search_price ? ` (${fmtPrice(other.file_search_price)})` : ''}`,
    })
  }

  if (other.image_generation_call && other.image_generation_call_price) {
    rows.push({
      label: t('Image Generation'),
      value: fmtPrice(other.image_generation_call_price),
    })
  }

  if (other.audio_input_seperate_price && other.audio_input_price) {
    rows.push({
      label: t('Audio Input Price'),
      value: fmtPrice(other.audio_input_price),
    })
  }

  if (isAdmin && other.admin_info) {
    rows.push({
      label: t('Billing Path'),
      value: getUsageBillingPathLabel(t, other.admin_info),
    })
  }

  const usageFacts =
    other.usage_facts != null &&
    typeof other.usage_facts === 'object' &&
    !Array.isArray(other.usage_facts)
      ? Object.entries(other.usage_facts)
      : []

  return { rows, usageFacts }
}

function tokenRows(
  t: TFunction,
  log: UsageLog,
  other: LogOtherData
): TokenRow[] {
  const rows: TokenRow[] = []
  const read = other.cache_tokens ?? 0
  const writes = other.cache_creation_tokens ?? 0
  const write5m = other.cache_creation_tokens_5m ?? 0
  const write1h = other.cache_creation_tokens_1h ?? 0
  const write12h = other.cache_creation_tokens_12h ?? 0
  if (log.prompt_tokens || log.completion_tokens || hasAnyCacheTokens(other)) {
    rows.push(
      {
        field: 'inputPrice',
        label: t('Input Tokens'),
        count: log.prompt_tokens || 0,
      },
      {
        field: 'outputPrice',
        label: t('Output Tokens'),
        count: log.completion_tokens || 0,
      }
    )
  }
  if (read > 0) {
    rows.push({ field: 'cacheReadPrice', label: t('Cache Read'), count: read })
  }
  if (other.image_cache_tokens != null) {
    rows.push({
      field: 'imageCachePrice',
      label: t('Image Cache'),
      count: other.image_cache_tokens,
    })
  }
  // OpenAI's aggregate includes 12-hour writes, Claude may report separate TTL counters.
  if (write12h > 0) {
    const write30m = Math.max(0, writes - write12h)
    if (write30m > 0) {
      rows.push({
        field: 'cacheCreatePrice',
        label: t('Cache Write (30m)'),
        count: write30m,
      })
    }
    rows.push({
      field: 'cacheCreate12hPrice',
      label: t('Cache Write (12h)'),
      count: write12h,
    })
  } else if (writes > 0 && !write5m && !write1h) {
    rows.push({
      field: 'cacheCreatePrice',
      label: t('Cache Write'),
      count: writes,
    })
  }
  if (write5m > 0) {
    rows.push({
      field:
        other.billing_mode === 'tiered_expr' ||
        other.cache_creation_ratio_5m == null
          ? 'cacheCreatePrice'
          : 'cacheCreate5mPrice',
      label: t('Cache Write (5m)'),
      count: write5m,
    })
  }
  if (write1h > 0) {
    rows.push({
      field: 'cacheCreate1hPrice',
      label: t('Cache Write (1h)'),
      count: write1h,
    })
  }
  if (other.image && other.image_output) {
    rows.push({
      field: 'imageOutputPrice',
      label: t('Image Tokens'),
      count: other.image_output,
    })
  }
  return rows
}

export function LogUsage(props: {
  log: UsageLog
  other: LogOtherData
  isAdmin: boolean
  showBilling: boolean
}) {
  const { t } = useTranslation()
  const { log, other } = props
  const { rows, usageFacts } = props.showBilling
    ? billingRows(t, props)
    : { rows: [], usageFacts: [] }
  const tokens = tokenRows(t, log, other)
  if (!tokens.length && !rows.length && !other.billing_tokens) return null
  const prices = new Map(rows.filter((r) => r.field).map((r) => [r.field, r]))
  const attributes = rows.filter(
    (row) => !row.field || !tokens.some((item) => item.field === row.field)
  )
  const compiled = compileBillingExpression(
    decodeBillingExprB64(other.expr_b64)
  )
  const cacheMode =
    getRecordedCacheMode(other) ??
    getCachePricingMode(
      compiled.status === 'ready' ? compiled.variables : [],
      log.model_name
    )

  return (
    <section className='grid min-w-0 gap-3.5 border-t px-4 pt-4 pb-4 sm:px-6'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h3 className='flex items-center gap-2 font-semibold'>
          <ReceiptText className='text-primary size-4' aria-hidden />
          {props.showBilling ? t('Usage and billing') : t('Token Breakdown')}
        </h3>
        {tokens.some((item) => prices.has(item.field)) && (
          <span className='text-muted-foreground text-xs'>
            {t('Unit prices per million tokens')}
          </span>
        )}
      </div>
      {!!tokens.length && (
        <dl className='bg-border grid min-w-0 grid-cols-2 gap-px overflow-hidden rounded-md border sm:grid-cols-[repeat(auto-fit,minmax(145px,1fr))]'>
          {tokens.map((item) => {
            const price = prices.get(item.field)
            const label =
              item.field === 'cacheCreatePrice' && price
                ? price.label
                : item.label
            return (
              <div
                key={item.field}
                className='bg-muted flex min-w-0 flex-wrap content-start items-baseline gap-x-2 gap-y-1 px-3 py-2.5 sm:px-4'
              >
                <dt className='text-muted-foreground basis-full text-xs leading-5 [overflow-wrap:anywhere]'>
                  {label}
                </dt>
                <dd className='min-w-0 text-base font-semibold [overflow-wrap:anywhere] tabular-nums sm:text-lg'>
                  {item.count.toLocaleString()}
                </dd>
                {price && (
                  <dd className='text-muted-foreground min-w-0 text-xs [overflow-wrap:anywhere] tabular-nums'>
                    {price.value}
                  </dd>
                )}
              </div>
            )
          })}
        </dl>
      )}
      {!!attributes.length && (
        <dl className='flex min-w-0 flex-wrap gap-x-6 gap-y-2 text-[13px]'>
          {attributes.map((row) => (
            <div
              key={row.field || row.label}
              className='flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1'
            >
              <dt className='text-muted-foreground'>{row.label}</dt>
              <dd className='min-w-0 font-medium [overflow-wrap:anywhere] tabular-nums'>
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {usageFacts.length > 0 && (
        <div className='grid min-w-0 gap-2 sm:grid-cols-2'>
          <Label className='col-span-full text-xs font-semibold'>
            {t('Usage parameters')}
          </Label>
          {usageFacts.map(([key, value]) => (
            <DetailRow key={key} label={key} value={String(value)} mono />
          ))}
        </div>
      )}
      {other.billing_tokens && (
        <div
          role='group'
          aria-label={t('Billable token breakdown')}
          className='grid grid-cols-1 gap-2 sm:grid-cols-2'
        >
          <Label className='col-span-full text-xs font-semibold'>
            {t('Billable token breakdown')}
          </Label>
          {BILLING_PRICING_VARS.map((variable) => {
            const count = other.billing_tokens?.[variable.key]
            if (count === undefined || !Number.isFinite(count)) return null
            return (
              <DetailRow
                key={variable.key}
                label={t(getCachePriceLabels(variable, cacheMode).shortLabel)}
                value={count.toLocaleString()}
                mono
              />
            )
          })}
        </div>
      )}
    </section>
  )
}
