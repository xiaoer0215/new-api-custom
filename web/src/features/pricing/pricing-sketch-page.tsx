import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { Copy, Layers, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout/components/public-layout'

import './sketch.css'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { getGroupDisplayName } from '@/lib/group-display'
import { getLobeIcon } from '@/lib/lobe-icon'

import { EmptyState, LoadingSkeleton } from './components'
import { Availability } from './components/availability'
import { PriceActivitySheet } from './components/price-activity-sheet'
import { PricingSketchFooter } from './components/pricing-sketch-footer'
import {
  ENDPOINT_TYPES,
  EXCLUDED_GROUPS,
  FILTER_ALL,
  QUOTA_TYPES,
  SORT_OPTIONS,
  VIEW_MODES,
  type ViewMode,
} from './constants'
import { usePriceActivity, type PriceChange } from './hooks/use-price-activity'
import { usePricingData } from './hooks/use-pricing-data'
import { useSketchMetrics } from './hooks/use-sketch-metrics'
import { catalogActivityRank } from './lib/availability-bars'
import { catalogModelName, getPricingModelIcon } from './lib/catalog-model'
import {
  getDynamicPriceEntries,
  getDynamicPricingSummary,
  getDynamicPricingTiers,
  type DynamicPricingTier,
} from './lib/dynamic-price'
import { filterAndSortModels } from './lib/filters'
import { getDisplayGroupRatio, isTokenBasedModel } from './lib/model-helpers'
import { getRecentModelNames } from './lib/model-history'
import { paginate } from './lib/pagination'
import { calculateTokenPrice } from './lib/price'
import { formatPricingAmount } from './lib/price-display'
import { GroupPicker, Segments } from './sketch-chrome'
import { SketchDetail } from './sketch-detail'
import type { PricingModel, TokenUnit } from './types'

function getRatioBadgeClass(ratio: number) {
  if (ratio < 1) {
    return 'border-(--status-good)/20 bg-(--status-good)/10 text-success'
  }
  if (ratio > 1) {
    return 'border-(--status-slow)/20 bg-(--status-slow)/10 text-warning'
  }
  return 'border-border bg-muted/60 text-muted-foreground'
}

export function PricingSketchPage({
  official = false,
  modelId,
  closeActivity,
}: { official?: boolean; modelId?: string; closeActivity?: () => void } = {}) {
  const { copyToClipboard } = useCopyToClipboard()
  const navigate = useNavigate()
  const params = useSearch({ strict: false })
  const { t, i18n } = useTranslation()
  const searchRef = useRef<HTMLInputElement>(null)
  const [hashModelName, setSelectedModelName] = useState<string | null>(null)
  const selectedModelName = official ? modelId : hashModelName
  const [search, setSearch] = useState(String(params.search ?? ''))
  const [sortBy, setSortBy] = useState<string>(params.sort ?? SORT_OPTIONS.NAME)
  const [vendor, setVendor] = useState(
    typeof params.vendor === 'string' ? params.vendor : FILTER_ALL
  )
  const [chosenGroup, setGroup] = useState(
    typeof params.group === 'string' ? params.group : FILTER_ALL
  )
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  const [quotaType, setQuotaType] = useState<string>(
    params.quotaType ?? QUOTA_TYPES.ALL
  )
  const [endpointType, setEndpointType] = useState<string>(
    params.endpointType ?? ENDPOINT_TYPES.ALL
  )
  const [tag, setTag] = useState<string>(params.tag ?? FILTER_ALL)
  const [tokenUnit, setTokenUnit] = useState<TokenUnit>(params.tokenUnit ?? 'M')
  const [typeFilter, setTypeFilter] = useState('all')
  const [layout, setLayout] = useState<ViewMode>(
    () =>
      params.view ??
      (typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 639px)').matches
        ? VIEW_MODES.CARD
        : VIEW_MODES.TABLE)
  )
  const [showOfficialPrice, setShowOfficialPrice] = useState(true)

  const {
    models,
    showAvailabilityBars,
    groupRatio,
    groupDisplayNames,
    usableGroup,
    endpointMap,
    isLoading,
    error,
    refetch,
  } = usePricingData()
  const { data: history } = useQuery({
    queryKey: ['pricing-sketch-model-history'],
    queryFn: async () => {
      const response = await api.get<{
        success?: boolean
        data?: PriceChange[]
      }>('/api/pricing/history')
      return response.data?.success ? (response.data.data ?? []) : []
    },
    staleTime: 60_000,
  })

  const modelLabel = useCallback(
    (model: PricingModel) => model.vendor_name || t('Other'),
    [t]
  )
  const visibleModels = useMemo(
    () => models.filter((m) => m.available !== false),
    [models]
  )
  const pricingHistory = useMemo(() => {
    const names = new Set(visibleModels.map((model) => model.model_name))
    return (history ?? []).filter(
      (entry) => entry.kind !== 'model' || names.has(entry.name)
    )
  }, [history, visibleModels])
  const activity = usePriceActivity(pricingHistory)
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 639px)')
    const sync = () =>
      setLayout(mobile.matches ? VIEW_MODES.CARD : VIEW_MODES.TABLE)
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !(
          e.target instanceof HTMLElement &&
          (e.target.isContentEditable ||
            /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))
        )
      ) {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    mobile.addEventListener('change', sync)
    window.addEventListener('keydown', shortcut)
    return () => {
      mobile.removeEventListener('change', sync)
      window.removeEventListener('keydown', shortcut)
    }
  }, [])
  const groups = useMemo(
    () =>
      Object.keys(usableGroup).filter(
        (item) => !EXCLUDED_GROUPS.includes(item)
      ),
    [usableGroup]
  )
  const group =
    chosenGroup === FILTER_ALL || groups.includes(chosenGroup)
      ? chosenGroup
      : FILTER_ALL
  const metrics = useSketchMetrics(
    group === FILTER_ALL ? undefined : group,
    showAvailabilityBars
  )
  const recentModelDates = useMemo(
    () => getRecentModelNames(pricingHistory),
    [pricingHistory]
  )
  const hourEnd = (Math.floor(Date.now() / 3_600_000) + 1) * 3_600_000 - 1
  const activityRanks = useMemo(
    () =>
      new Map(
        Array.from(metrics, ([name, metric]) => [
          name,
          catalogActivityRank(metric.recent_success_series ?? [], hourEnd),
        ])
      ),
    [metrics, hourEnd]
  )
  const filteredModels = useMemo(() => {
    const sorted = filterAndSortModels(visibleModels, {
      search,
      vendor: FILTER_ALL,
      group,
      quotaType,
      endpointType,
      tag,
      sortBy,
    })
    if (sortBy === 'input' || sortBy === 'output' || sortBy === 'discount') {
      const direction = sortDirection === 'asc' ? 1 : -1
      sorted.sort((a, b) => {
        const ratio = groupRatio[group] ?? 1
        const valueA =
          sortBy === 'discount'
            ? ratio
            : (sortBy === 'output'
                ? a.model_ratio * a.completion_ratio
                : a.model_ratio) * ratio
        const valueB =
          sortBy === 'discount'
            ? ratio
            : (sortBy === 'output'
                ? b.model_ratio * b.completion_ratio
                : b.model_ratio) * ratio
        return (valueA - valueB) * direction
      })
    }
    const addedModels = new Map<string, { at: number; order: number }>()
    pricingHistory.forEach((entry, order) => {
      if (
        entry.kind !== 'model' ||
        entry.field !== 'Model' ||
        !recentModelDates.has(entry.name)
      ) {
        return
      }
      const at = Date.parse(entry.at)
      if (Number.isFinite(at) && !addedModels.has(entry.name)) {
        addedModels.set(entry.name, { at, order })
      }
    })
    sorted.sort((a, b) => {
      const aAdded = addedModels.get(a.model_name)
      const bAdded = addedModels.get(b.model_name)
      if (!aAdded && !bAdded) {
        return (
          (activityRanks.get(b.model_name) ?? 0) -
          (activityRanks.get(a.model_name) ?? 0)
        )
      }
      if (!aAdded) return 1
      if (!bAdded) return -1
      return bAdded.at - aAdded.at || aAdded.order - bAdded.order
    })
    return sorted
  }, [
    visibleModels,
    search,
    quotaType,
    endpointType,
    tag,
    sortBy,
    sortDirection,
    groupRatio,
    group,
    pricingHistory,
    recentModelDates,
    activityRanks,
  ])
  const seriesModels = useMemo(() => {
    if (vendor === FILTER_ALL) return filteredModels
    return filteredModels.filter((model) => modelLabel(model) === vendor)
  }, [filteredModels, vendor, modelLabel])
  const displayModels = useMemo(() => {
    if (typeFilter === 'all') return seriesModels
    if (typeFilter === 'LLM') {
      return seriesModels.filter((model) => model.quota_type === 0)
    }
    const modality = typeFilter === 'image' ? /image|图像/i : /video|视频/i
    return seriesModels.filter(
      (model) =>
        modality.test(model.tags || '') || modality.test(model.model_name)
    )
  }, [seriesModels, typeFilter])
  const {
    currentPage,
    totalPages,
    startIndex,
    endIndex,
    pageItems: pageModels,
  } = paginate(displayModels, page, pageSize)
  useEffect(
    () => setPage(1),
    [search, vendor, group, quotaType, endpointType, tag, typeFilter]
  )
  const selectedModel = useMemo(
    () =>
      visibleModels.find((model) => model.model_name === selectedModelName) ??
      null,
    [visibleModels, selectedModelName]
  )
  useEffect(() => {
    if (official) return
    const syncModelFromHash = () => {
      const raw = window.location.hash.replace(/^#\/?/, '')
      let modelName = raw
      try {
        modelName = decodeURIComponent(raw)
      } catch {
        /* Show the unknown-model state for malformed links. */
      }
      setSelectedModelName(modelName || null)
      window.scrollTo({ top: 0 })
    }
    syncModelFromHash()
    window.addEventListener('hashchange', syncModelFromHash)
    return () => window.removeEventListener('hashchange', syncModelFromHash)
  }, [official])
  const catalogSearch = {
    search: search || undefined,
    sort: sortBy === SORT_OPTIONS.NAME ? undefined : sortBy,
    vendor: vendor === FILTER_ALL ? undefined : vendor,
    group: chosenGroup === FILTER_ALL ? undefined : chosenGroup,
    quotaType: quotaType === QUOTA_TYPES.ALL ? undefined : quotaType,
    endpointType:
      endpointType === ENDPOINT_TYPES.ALL ? undefined : endpointType,
    tag: tag === FILTER_ALL ? undefined : tag,
    tokenUnit,
    view: layout,
  }
  const openModel = (modelName: string) => {
    if (official) {
      void navigate({
        to: '/pricing/$modelId',
        params: { modelId: modelName },
        search: catalogSearch,
      })
      return
    }
    window.location.hash = `/${encodeURIComponent(modelName)}`
  }
  const closeModel = () => {
    if (official) {
      void navigate({ to: '/pricing', search: catalogSearch })
      return
    }
    window.history.pushState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`
    )
    setSelectedModelName(null)
    window.scrollTo({ top: 0 })
  }
  const hasActiveFilters = Boolean(
    search ||
    vendor !== FILTER_ALL ||
    quotaType !== QUOTA_TYPES.ALL ||
    endpointType !== ENDPOINT_TYPES.ALL ||
    tag !== FILTER_ALL
  )
  const clearFilters = () => {
    setSearch('')
    setVendor(FILTER_ALL)
    setGroup(FILTER_ALL)
    setQuotaType(QUOTA_TYPES.ALL)
    setEndpointType(ENDPOINT_TYPES.ALL)
    setTag(FILTER_ALL)
    setSortBy(SORT_OPTIONS.NAME)
  }
  const groupName =
    group === FILTER_ALL
      ? t('All Groups')
      : getGroupDisplayName(group, groupDisplayNames[group], i18n.language)
  const recentActivity = useMemo(() => {
    const events = new Map<
      string,
      { at: string; kind: string; name: string; field: string }
    >()
    for (const entry of pricingHistory) {
      if (entry.kind !== 'model' && entry.kind !== 'group') continue
      const key = `${entry.kind}:${entry.name}:${entry.at}`
      const current = events.get(key)
      if (!current || entry.field === 'Model') {
        events.set(key, entry)
      }
    }
    return [...events.values()]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, 3)
  }, [pricingHistory])

  const groupedVendors = useMemo(() => {
    const map = new Map<
      string,
      { icon: string; count: number; ratio: number }
    >()
    for (const model of visibleModels) {
      const name = modelLabel(model)
      const current = map.get(name) || {
        icon: model.vendor_icon || model.icon || '',
        count: 0,
        ratio: Infinity,
      }
      current.count += 1
      const ratios = (model.enable_groups || [])
        .map((key) => model.group_ratio?.[key])
        .filter(
          (value): value is number =>
            typeof value === 'number' && Number.isFinite(value)
        )
      if (
        model.enable_groups?.includes(group) &&
        Number.isFinite(groupRatio[group])
      ) {
        current.ratio = groupRatio[group]
      } else if (ratios.length && !Number.isFinite(current.ratio)) {
        current.ratio = Math.min(...ratios)
      }
      map.set(name, current)
    }
    return Array.from(map, ([name, info]) => ({ name, value: name, ...info }))
  }, [visibleModels, modelLabel, group, groupRatio])

  const amountLocale = toIntlLocale(i18n.language)
  const priceFields = ['input', 'output', 'cache', 'create_cache'] as const
  const sortOrder = sortDirection === 'asc' ? 'ascending' : 'descending'
  const sortArrow = sortDirection === 'asc' ? '↑' : '↓'
  const fieldLabels = [
    t('Input'),
    t('Output'),
    t('Cache read'),
    t('Cache write'),
  ]
  const renderPricePair = (
    m: PricingModel,
    field: (typeof priceFields)[number],
    key = group
  ) => {
    const ratio =
      key === FILTER_ALL
        ? getDisplayGroupRatio(m)
        : (m.group_ratio?.[key] ?? groupRatio[key])
    if (
      (key !== FILTER_ALL && !m.enable_groups?.includes(key)) ||
      !Number.isFinite(ratio)
    ) {
      return '—'
    }
    let perToken = isTokenBasedModel(m)
    let base: number | undefined
    let upper: number | undefined
    if (m.billing_mode === 'tiered_expr' || m.billing_plugin_variants?.length) {
      const summary = getDynamicPricingSummary(m, {
        tokenUnit,
        usageSchema: m.billing_usage_schema,
      })
      const entry =
        summary?.entries.find(
          (e) =>
            e.field ===
            {
              input: 'inputPrice',
              output: 'outputPrice',
              cache: 'cacheReadPrice',
              create_cache: 'cacheCreatePrice',
            }[field]
        ) ??
        (field === 'input'
          ? summary?.entries.find((e) => e.unit === 'request')
          : undefined)
      if (!entry) return '—'
      perToken = entry.unit === 'token'
      const divisor = perToken && tokenUnit === 'K' ? 1000 : 1
      base = (entry.minValue ?? entry.value) / divisor
      upper = (entry.maxValue ?? entry.value) / divisor
    } else if (perToken) {
      base = calculateTokenPrice(m, field, 1) / (tokenUnit === 'K' ? 1000 : 1)
    } else if (field === 'input') base = m.model_price
    if (base == null || !Number.isFinite(base)) return '—'
    const value = base
    const format = (amount: number) =>
      formatPricingAmount(
        amount,
        amountLocale,
        perToken && tokenUnit === 'K',
        !perToken
      )
    return (
      <span className='inline-flex max-w-full flex-wrap items-baseline justify-end gap-x-1 text-[13px] leading-5 tabular-nums'>
        {showOfficialPrice && ratio !== 1 && (
          <s className='text-muted-foreground text-xs'>{`$${format(value)}`}</s>
        )}
        <b
          className={`font-semibold whitespace-nowrap ${ratio < 1 ? 'text-success' : 'text-foreground'}`}
        >
          {`$${format(value * ratio)}`}
          {upper != null && upper !== base && (
            <> – {`$${format(upper * ratio)}`}</>
          )}
          {!perToken && <small className='font-normal'>/{t('Request')}</small>}
        </b>
      </span>
    )
  }
  const renderCatalogCell = (
    model: PricingModel,
    field:
      | 'input'
      | 'output'
      | 'cache'
      | 'create_cache'
      | 'discount'
      | 'availability'
  ) => {
    if (field === 'discount') {
      if (group !== FILTER_ALL && !model.enable_groups.includes(group)) {
        return '—'
      }
      const ratio =
        group === FILTER_ALL
          ? getDisplayGroupRatio(model)
          : (model.group_ratio?.[group] ?? groupRatio[group] ?? 1)
      const discountLabel = getDiscountLabel(ratio, t)
      if (!discountLabel) return null
      return (
        <span
          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-sans text-xs leading-5 font-medium tabular-nums ${getRatioBadgeClass(ratio)}`}
        >
          {discountLabel}
        </span>
      )
    }
    if (field === 'availability') {
      return (
        <Availability
          showBars={showAvailabilityBars}
          metric={metrics.get(model.model_name)}
        />
      )
    }
    return renderPricePair(model, field, group)
  }
  let detailContent
  if (selectedModel) {
    const summary = getDynamicPricingSummary(selectedModel, {
      tokenUnit,
      usageSchema: selectedModel.billing_usage_schema,
    })
    const units = new Set(summary?.entries.map((entry) => entry.unit))
    const requestOnly = units.size
      ? units.size === 1 && units.has('request')
      : !summary && selectedModel.quota_type === 1
    const tokenOnly = units.size
      ? units.size === 1 && units.has('token')
      : !summary && isTokenBasedModel(selectedModel)
    const fields = requestOnly ? (['input'] as const) : priceFields
    let billingMode = t('Usage-based billing')
    let unit = 'USD'
    if (requestOnly) {
      billingMode = t('Per Request')
      unit = `USD / ${t('Request')}`
    } else if (tokenOnly) {
      billingMode = t('Per Token')
      unit = `USD / 1${tokenUnit} tokens`
    }
    detailContent = (
      <SketchDetail
        showAvailabilityBars={showAvailabilityBars}
        model={selectedModel}
        models={visibleModels}
        group={group}
        groups={groups}
        ratio={groupRatio}
        name={(key) =>
          getGroupDisplayName(key, groupDisplayNames[key], i18n.language)
        }
        setGroup={setGroup}
        prices={(key) =>
          fields.map((field) => renderPricePair(selectedModel, field, key))
        }
        priceTiers={(key) => {
          const tiers = getDynamicPricingTiers(selectedModel)
          if (tiers.length < 2 || (!tokenOnly && !requestOnly)) return []
          const tierRatio =
            key === FILTER_ALL
              ? getDisplayGroupRatio(selectedModel)
              : (selectedModel.group_ratio?.[key] ?? groupRatio[key] ?? 1)
          return tiers.map((tier, index) => {
            const entries = getDynamicPriceEntries(tier, {
              tokenUnit,
              usageSchema: selectedModel.billing_usage_schema,
            })
            return {
              label: getTierLabel(tier, tiers[index - 1], t),
              prices: fields.map((field) => {
                const entry = entries.find((item) =>
                  requestOnly
                    ? item.unit === 'request'
                    : item.field ===
                      {
                        input: 'inputPrice',
                        output: 'outputPrice',
                        cache: 'cacheReadPrice',
                        create_cache: 'cacheCreatePrice',
                      }[field]
                )
                if (!entry || !Number.isFinite(tierRatio)) return '—'
                const divisor =
                  entry.unit === 'token' && tokenUnit === 'K' ? 1000 : 1
                const official = entry.value / divisor
                return (
                  <span
                    key={field}
                    className='inline-flex items-baseline gap-1.5 font-mono text-xs whitespace-nowrap tabular-nums'
                  >
                    {showOfficialPrice && tierRatio !== 1 && (
                      <s className='text-muted-foreground'>
                        $
                        {formatPricingAmount(
                          official,
                          amountLocale,
                          tokenOnly,
                          requestOnly
                        )}
                      </s>
                    )}
                    <b
                      className={
                        tierRatio < 1 ? 'text-success' : 'text-foreground'
                      }
                    >
                      $
                      {formatPricingAmount(
                        official * tierRatio,
                        amountLocale,
                        tokenOnly,
                        requestOnly
                      )}
                    </b>
                  </span>
                )
              }),
            }
          })
        }}
        siblingPrices={(model) =>
          (['input', 'output'] as const).map((field) =>
            renderPricePair(model, field, group)
          )
        }
        labels={requestOnly ? [t('Price per request')] : fieldLabels}
        billingMode={billingMode}
        unit={unit}
        back={closeModel}
        open={openModel}
        endpointMap={endpointMap}
      />
    )
  } else if (selectedModelName) {
    let message = t('Model not found')
    if (isLoading) message = t('Loading...')
    if (error) message = t('Failed to load data')
    detailContent = (
      <div>
        {message}{' '}
        <button type='button' onClick={closeModel}>
          {t('Back')}
        </button>
      </div>
    )
  }
  const vendorOptions = [
    {
      name: t('All models'),
      value: FILTER_ALL,
      count: visibleModels.length,
      icon: '',
    },
    ...groupedVendors,
  ]
  const selectedVendor =
    vendorOptions.find((item) => item.value === vendor) ?? vendorOptions[0]

  return (
    <PublicLayout
      showMainContainer={false}
      headerProps={{ showLanguageSwitcher: true }}
    >
      <div className='pricing-sketch-page text-foreground min-h-screen font-sans'>
        <main
          className={`mx-auto w-full px-4 pt-[4.5rem] pb-8 sm:px-6 sm:pt-20 ${selectedModelName ? 'max-w-[1200px]' : 'max-w-[1440px]'}`}
        >
          {selectedModelName ? (
            detailContent
          ) : (
            <>
              <header className='mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
                <div>
                  <div className='flex items-center justify-between gap-3'>
                    <h1 className='text-2xl font-semibold tracking-tight sm:text-[26px]'>
                      {t('Model Price')}
                    </h1>
                    <div className='sm:hidden'>
                      <Segments
                        label={t('Token unit')}
                        value={tokenUnit}
                        items={[
                          ['M', '/ 1M'],
                          ['K', '/ 1K'],
                        ]}
                        change={(v) => setTokenUnit(v === 'K' ? 'K' : 'M')}
                      />
                    </div>
                  </div>
                  <p className='text-muted-foreground mt-1 max-w-3xl text-sm leading-6'>
                    {t(
                      'Pricing by actual token usage; official list price shown with discounted price.'
                    )}
                  </p>
                </div>
                <div className='flex flex-wrap items-center gap-2 sm:justify-end'>
                  <div className='hidden sm:block'>
                    <Segments
                      label={t('Token unit')}
                      value={tokenUnit}
                      items={[
                        ['M', '/ 1M'],
                        ['K', '/ 1K'],
                      ]}
                      change={(v) => setTokenUnit(v === 'K' ? 'K' : 'M')}
                    />
                  </div>
                  <label className='border-border bg-card inline-flex h-9 items-center gap-2 rounded-md border px-2.5 text-xs'>
                    <input
                      type='checkbox'
                      checked={showOfficialPrice}
                      onChange={(event) =>
                        setShowOfficialPrice(event.target.checked)
                      }
                      className='accent-primary'
                    />
                    {t('Show official crossed-out price')}
                  </label>
                </div>
              </header>

              <div className='mt-5 grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[236px_minmax(0,1fr)] lg:gap-5'>
                <div className='border-border bg-card text-card-foreground flex min-w-0 items-center gap-3 rounded-xl border p-3 lg:hidden'>
                  <span className='shrink-0 text-sm font-medium'>
                    {t('Model series')}
                  </span>
                  <Select
                    value={vendor}
                    onValueChange={(value) => setVendor(value ?? FILTER_ALL)}
                  >
                    <SelectTrigger
                      aria-label={t('Model series')}
                      className='min-w-0 flex-1'
                    >
                      <SelectValue>
                        {selectedVendor.icon ? (
                          getLobeIcon(selectedVendor.icon, 16)
                        ) : (
                          <Layers aria-hidden size={16} />
                        )}
                        <span className='truncate'>
                          {selectedVendor.name} ({selectedVendor.count})
                        </span>
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      {vendorOptions.map((item) => (
                        <SelectItem
                          key={item.value}
                          value={item.value}
                          label={item.name}
                        >
                          {item.icon ? (
                            getLobeIcon(item.icon, 16)
                          ) : (
                            <Layers aria-hidden size={16} />
                          )}
                          <span className='min-w-0 truncate'>
                            {item.name} ({item.count})
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <aside className='border-border bg-card sticky top-20 hidden max-h-[calc(100dvh-6rem)] self-start overflow-y-auto rounded-xl border p-3 lg:block'>
                  <div className='flex flex-col gap-1'>
                    {[
                      {
                        name: t('All models'),
                        value: FILTER_ALL,
                        icon: '',
                        count: visibleModels.length,
                        ratio: 1,
                      },
                      ...groupedVendors,
                    ].map((item) => {
                      const count = item.count
                      if (count === 0 && item.value !== FILTER_ALL) return null
                      const selected = vendor === item.value
                      return (
                        <button
                          key={item.value}
                          type='button'
                          onClick={() => setVendor(item.value)}
                          aria-pressed={selected}
                          className={`flex h-10 items-center gap-1.5 rounded-md px-2 text-left text-[13px] font-medium transition-colors ${selected ? 'bg-primary/8 text-primary' : 'text-foreground hover:bg-muted/60'}`}
                        >
                          <span className='grid size-5 shrink-0 place-items-center'>
                            {item.icon ? (
                              getLobeIcon(item.icon, 17)
                            ) : (
                              <span className='text-[10px]'>
                                <Layers size={15} />
                              </span>
                            )}
                          </span>
                          <span className='min-w-0 flex-1 truncate'>
                            {item.name}
                          </span>
                          {item.value !== FILTER_ALL &&
                            item.ratio !== 1 &&
                            item.ratio < 1 &&
                            Number.isFinite(item.ratio) && (
                              <span
                                className={`rounded border px-1.5 py-0.5 font-sans text-[11px] leading-4 font-medium ${getRatioBadgeClass(item.ratio)}`}
                              >
                                {getDiscountLabel(item.ratio, t)}
                              </span>
                            )}
                          <span className='text-muted-foreground font-mono text-[11px]'>
                            {count}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </aside>

                <section className='border-border bg-card min-w-0 overflow-hidden rounded-lg border'>
                  <div className='border-border bg-card flex min-w-0 flex-col gap-3 border-b p-3.5 xl:flex-row xl:flex-wrap xl:items-center xl:justify-between'>
                    <div className='flex min-w-0 flex-wrap items-center gap-2.5'>
                      <GroupPicker
                        groups={groups.map((key) => ({
                          key,
                          name: getGroupDisplayName(
                            key,
                            groupDisplayNames[key],
                            i18n.language
                          ),
                          ratio: groupRatio[key] ?? 1,
                        }))}
                        group={group}
                        selectGroup={setGroup}
                      />
                      <div className='relative min-w-0 flex-[1_1_10rem] sm:w-52 sm:flex-auto'>
                        <Search className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2' />
                        <input
                          ref={searchRef}
                          value={search}
                          onChange={(event) => setSearch(event.target.value)}
                          placeholder={t('Search models...')}
                          aria-label={t('Search models...')}
                          className='border-border bg-card focus:border-primary/60 focus:bg-card focus:ring-ring/15 h-9 w-full rounded-md border pr-7 pl-8 text-[13px] outline-none focus:ring-2'
                        />
                        <kbd className='border-border bg-card text-muted-foreground pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-sm border px-1.5 font-mono text-[10px]'>
                          /
                        </kbd>
                      </div>
                      <select
                        aria-label={t('Endpoints')}
                        value={endpointType}
                        onChange={(event) =>
                          setEndpointType(event.target.value)
                        }
                        className='border-border bg-card h-9 w-full max-w-full rounded-md border px-2.5 text-[13px] sm:w-auto'
                      >
                        <option value={ENDPOINT_TYPES.ALL}>
                          {t('Endpoints')}
                        </option>
                        {[
                          ...new Set(
                            visibleModels.flatMap(
                              (model) => model.supported_endpoint_types || []
                            )
                          ),
                        ].map((value) => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className='flex flex-wrap items-center gap-2'>
                      <Segments
                        label={t('Type')}
                        value={typeFilter}
                        change={setTypeFilter}
                        items={[
                          ['all', t('All')],
                          ['LLM', 'LLM'],
                          ['image', t('Image')],
                          ['video', t('Video')],
                        ]}
                      />
                      <Segments
                        label={t('View')}
                        value={layout}
                        change={(v) => setLayout(v as ViewMode)}
                        items={[
                          [VIEW_MODES.TABLE, t('List view')],
                          [VIEW_MODES.CARD, t('Card view')],
                        ]}
                      />
                    </div>
                  </div>

                  {error && (
                    <div role='alert' className='p-8 text-center text-sm'>
                      {t('Failed to load data')} ·{' '}
                      <button
                        type='button'
                        className='underline'
                        onClick={() => void refetch()}
                      >
                        {t('Retry')}
                      </button>
                    </div>
                  )}
                  {isLoading && <LoadingSkeleton viewMode={layout} />}
                  {!isLoading && !error && displayModels.length === 0 && (
                    <EmptyState
                      searchQuery={search}
                      hasActiveFilters={hasActiveFilters}
                      onClearFilters={clearFilters}
                    />
                  )}
                  {displayModels.length > 0 && layout === VIEW_MODES.CARD && (
                    <div className='bg-muted/50 grid grid-cols-1 gap-3.5 p-4 sm:grid-cols-2 xl:grid-cols-3'>
                      {pageModels.map((model) => (
                        <article
                          key={model.id}
                          className='group border-border bg-card hover:border-primary/40 relative isolate flex min-w-0 flex-col justify-between rounded-xl border p-4 transition-colors'
                        >
                          <button
                            type='button'
                            aria-label={model.model_name}
                            onClick={() => openModel(model.model_name)}
                            className='focus-visible:outline-ring absolute inset-0 z-10 cursor-pointer rounded-[inherit] focus-visible:outline-2'
                          />
                          <div className='flex items-start justify-between gap-2'>
                            <div className='flex min-w-0 items-center gap-2.5 text-left'>
                              <span className='catalog-brand border-border bg-muted/50 grid size-9 shrink-0 place-items-center rounded-md border'>
                                {getLobeIcon(getPricingModelIcon(model), 24)}
                              </span>
                              <span className='min-w-0'>
                                <span className='flex min-w-0 items-center gap-1.5'>
                                  <strong className='text-foreground truncate text-sm font-semibold'>
                                    {catalogModelName(model.model_name)}
                                  </strong>
                                  {recentModelDates.has(model.model_name) && (
                                    <span className='border-primary/20 bg-primary/8 text-primary relative z-20 shrink-0 rounded border px-1.5 py-0.5 text-[11px] leading-4 font-semibold'>
                                      {t('New')}
                                    </span>
                                  )}
                                </span>
                                <small className='text-muted-foreground block truncate font-mono'>
                                  {model.model_name}
                                </small>
                              </span>
                            </div>
                            <button
                              type='button'
                              aria-label={t('Copy model name')}
                              title={t('Copy model name')}
                              onClick={() =>
                                void copyToClipboard(model.model_name)
                              }
                              className='border-border text-muted-foreground hover:bg-muted/50 relative z-20 ml-auto grid size-7 shrink-0 place-items-center rounded-md border'
                            >
                              <Copy size={14} />
                            </button>
                            <span className='contents [&>span]:relative [&>span]:z-20'>
                              {renderCatalogCell(model, 'discount')}
                            </span>
                          </div>
                          <p className='text-muted-foreground mt-2.5 line-clamp-2 text-[12.5px] leading-5'>
                            {model.description ||
                              t('No description available.')}
                          </p>
                          <div className='border-border mt-4 space-y-3 border-t border-dashed pt-3'>
                            <div className='grid grid-cols-3 gap-2 [&_span]:flex-col [&_span]:items-start'>
                              {(['input', 'output', 'cache'] as const).map(
                                (field, index) => (
                                  <div
                                    key={field}
                                    className={index === 0 ? 'text-left' : ''}
                                  >
                                    <div className='text-muted-foreground text-[11px]'>
                                      {fieldLabels[index]}
                                    </div>
                                    <div className='mt-0.5'>
                                      {renderPricePair(model, field)}
                                    </div>
                                  </div>
                                )
                              )}
                            </div>
                            {showAvailabilityBars && (
                              <div className='text-muted-foreground grid min-w-0 grid-cols-[minmax(0,max-content)_minmax(7.5rem,1fr)] items-center justify-items-start gap-2 text-xs'>
                                <span className='min-w-0 text-balance'>
                                  {t('Availability (last 24h)')}
                                </span>
                                <Availability
                                  showBars={showAvailabilityBars}
                                  metric={metrics.get(model.model_name)}
                                />
                              </div>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                  {displayModels.length > 0 && layout === VIEW_MODES.TABLE && (
                    <div className='w-full overflow-x-auto'>
                      <table
                        className={`w-full table-fixed border-collapse text-sm ${showAvailabilityBars ? 'min-w-[884px]' : 'min-w-[740px]'}`}
                      >
                        <colgroup>
                          <col className='w-[28%]' />
                          <col className='w-[11%]' />
                          <col className='w-[11%]' />
                          <col className='w-[11%]' />
                          <col className='w-[11%]' />
                          <col className='w-[11%]' />
                          {showAvailabilityBars && <col className='w-[17%]' />}
                        </colgroup>
                        <thead className='border-border bg-muted/50 text-muted-foreground border-b text-xs font-semibold'>
                          <tr>
                            <th className='text-muted-foreground h-10 pr-2 pl-4 text-left'>
                              {t('Model')}{' '}
                              <span className='border-border bg-card text-muted-foreground ml-2 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-normal'>
                                USD / {tokenUnit === 'M' ? '1M' : '1K'} tokens
                              </span>
                            </th>
                            {fieldLabels.map((label, index) => (
                              <th
                                key={priceFields[index]}
                                aria-sort={
                                  sortBy === priceFields[index]
                                    ? sortOrder
                                    : undefined
                                }
                                className='min-h-10 px-2 py-2 text-right'
                              >
                                {index < 2 ? (
                                  <button
                                    type='button'
                                    className='hover:text-foreground inline-flex items-center gap-1'
                                    onClick={() => {
                                      const field = priceFields[index]
                                      setSortDirection(
                                        sortBy === field &&
                                          sortDirection === 'asc'
                                          ? 'desc'
                                          : 'asc'
                                      )
                                      setSortBy(field)
                                    }}
                                  >
                                    <span
                                      aria-hidden='true'
                                      className='text-muted-foreground text-[11px]'
                                    >
                                      {sortBy === priceFields[index]
                                        ? sortArrow
                                        : '↕'}
                                    </span>
                                    {label}
                                  </button>
                                ) : (
                                  label
                                )}
                              </th>
                            ))}
                            <th className='min-h-10 px-2 py-2 text-right'>
                              {t('Compared to official')}
                            </th>
                            {showAvailabilityBars && (
                              <th className='h-10 pr-4 pl-3 text-left'>
                                {t('24-hour availability')}
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className='divide-border divide-y'>
                          {pageModels.map((m) => (
                            <tr
                              key={m.model_name}
                              className='group transition-colors'
                            >
                              <td className='py-2.5 pr-3 pl-4'>
                                <div className='flex min-w-0 items-center gap-2.5'>
                                  <span className='catalog-brand border-border bg-card grid size-7 shrink-0 place-items-center rounded-md border'>
                                    {getLobeIcon(getPricingModelIcon(m), 18)}
                                  </span>
                                  <div className='min-w-0 flex-1'>
                                    <div className='flex min-w-0 items-center gap-1.5'>
                                      <button
                                        type='button'
                                        title={m.model_name}
                                        className='text-foreground hover:text-primary min-w-0 truncate text-left text-sm leading-5 font-medium hover:underline'
                                        onClick={() => openModel(m.model_name)}
                                      >
                                        {m.model_name}
                                      </button>
                                      {recentModelDates.has(m.model_name) && (
                                        <span className='border-primary/20 bg-primary/8 text-primary shrink-0 rounded border px-1.5 py-0.5 text-[11px] leading-4 font-semibold'>
                                          {t('New')}
                                        </span>
                                      )}
                                      <button
                                        type='button'
                                        aria-label={t('Copy model name')}
                                        title={t('Copy model name')}
                                        onClick={() =>
                                          void copyToClipboard(m.model_name)
                                        }
                                        className='text-muted-foreground hover:bg-muted grid size-5 shrink-0 place-items-center rounded-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'
                                      >
                                        <Copy size={13} />
                                      </button>
                                    </div>
                                    <div className='mt-0.5 flex min-w-0 items-center gap-1.5'>
                                      <code className='text-muted-foreground truncate font-mono text-[11px] leading-4'>
                                        {m.model_name}
                                      </code>
                                      {getDynamicPricingTiers(m).length > 1 && (
                                        <button
                                          type='button'
                                          className='text-muted-foreground hover:text-foreground shrink-0 text-[11px] font-medium underline decoration-dashed underline-offset-2'
                                          onClick={() =>
                                            openModel(m.model_name)
                                          }
                                        >
                                          {t('Tiered rates')}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              {(
                                [
                                  'input',
                                  'output',
                                  'cache',
                                  'create_cache',
                                  'discount',
                                  'availability',
                                ] as const
                              )
                                .filter(
                                  (field) =>
                                    field !== 'availability' ||
                                    showAvailabilityBars
                                )
                                .map((field) => (
                                  <td
                                    key={field}
                                    className={`px-2 py-2 align-middle ${field === 'availability' ? 'pr-4 pl-3 text-left' : 'text-right'}`}
                                  >
                                    {renderCatalogCell(m, field)}
                                  </td>
                                ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className='border-border bg-muted/50 text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[11.5px]'>
                    <div className='flex flex-wrap items-center gap-3'>
                      <span>
                        {t('Showing')}{' '}
                        <strong className='text-foreground font-mono'>
                          {displayModels.length === 0 ? 0 : startIndex + 1}
                        </strong>{' '}
                        –{' '}
                        <strong className='text-foreground font-mono'>
                          {endIndex}
                        </strong>{' '}
                        / {displayModels.length} {t('Models')} · {t('Group')}:{' '}
                        <strong className='text-foreground'>{groupName}</strong>
                      </span>
                      <label className='inline-flex items-center gap-1.5 whitespace-nowrap'>
                        {t('Rows per page')}
                        <select
                          aria-label={t('Rows per page')}
                          value={pageSize}
                          onChange={(event) => {
                            setPageSize(Number(event.target.value))
                            setPage(1)
                          }}
                          className='border-border bg-card text-foreground h-7 rounded-md border px-1.5 text-xs'
                        >
                          {[20, 40, 50, 100].map((size) => (
                            <option key={size} value={size}>
                              {size}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <nav
                      aria-label={t('Models')}
                      className='flex items-center gap-2'
                    >
                      <button
                        type='button'
                        className='border-border bg-card h-8 rounded-md border px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-40'
                        disabled={currentPage <= 1}
                        onClick={() =>
                          setPage((value) => Math.max(1, value - 1))
                        }
                      >
                        {t('Previous page')}
                      </button>
                      <span className='min-w-16 text-center font-mono text-xs'>
                        {t('Page {{current}} of {{total}}', {
                          current: currentPage,
                          total: totalPages,
                        })}
                      </span>
                      <button
                        type='button'
                        className='border-border bg-card h-8 rounded-md border px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-40'
                        disabled={currentPage >= totalPages}
                        onClick={() =>
                          setPage((value) => Math.min(totalPages, value + 1))
                        }
                      >
                        {t('Next page')}
                      </button>
                    </nav>
                  </div>
                </section>
              </div>
            </>
          )}
        </main>
        <PricingSketchFooter activity={recentActivity} />
        {closeActivity && (
          <PriceActivitySheet activity={activity} onClose={closeActivity} />
        )}
      </div>
    </PublicLayout>
  )
}

function getDiscountLabel(ratio: number, t: TFunction): string | null {
  if (ratio === 1) return t('List price')
  if (ratio < 1) {
    return t('{{percent}}% off', {
      percent: Math.round((1 - ratio) * 100),
      lng: 'en',
    })
  }
  return null
}

function getTierLabel(
  tier: DynamicPricingTier,
  previousTier: DynamicPricingTier | undefined,
  t: TFunction
): string {
  if (tier.conditionText) {
    const expression = tier.conditionText.trim()
    if (/(?:weekday|hour)\(/.test(expression)) {
      if (expression.startsWith('!')) return t('Outside scheduled periods')
      const timezone = expression.match(/(?:weekday|hour)\("([^"]+)"\)/)?.[1]
      const windows = [
        ...expression.matchAll(
          /hour\("[^"]+"\)\s*>=\s*(\d+)\s*&&\s*hour\("[^"]+"\)\s*<\s*(\d+)/g
        ),
      ].map(
        (match) =>
          `${match[1].padStart(2, '0')}:00–${match[2].padStart(2, '0')}:00`
      )
      if (windows.length > 0 && timezone) {
        return t('Weekdays: {{hours}} ({{timezone}})', {
          hours: windows.join(', '),
          timezone,
        })
      }
      return tier.label
    }
    return tier.conditionText
  }
  if ('unitPrices' in tier) return tier.label
  if (tier.conditions.length === 0) {
    if (
      previousTier &&
      !('unitPrices' in previousTier) &&
      previousTier.conditions.length === 1
    ) {
      const previousCondition = previousTier.conditions[0]
      const inverseOperator = {
        '<': '≥',
        '<=': '>',
        '>': '≤',
        '>=': '<',
      }[previousCondition.op]
      const threshold =
        previousCondition.var === 'len' &&
        previousCondition.value >= 1000 &&
        previousCondition.value % 1000 === 0
          ? `${previousCondition.value / 1000}K`
          : previousCondition.value.toLocaleString()
      return previousCondition.var === 'len'
        ? `${inverseOperator} ${threshold}`
        : `${previousCondition.var} ${inverseOperator} ${threshold}`
    }
    return tier.label
  }

  return tier.conditions
    .map((condition) => {
      const operator = condition.op.replace('<=', '≤').replace('>=', '≥')
      const threshold =
        condition.var === 'len' &&
        condition.value >= 1000 &&
        condition.value % 1000 === 0
          ? `${condition.value / 1000}K`
          : condition.value.toLocaleString()
      return condition.var === 'len'
        ? `${operator} ${threshold}`
        : `${condition.var} ${operator} ${threshold}`
    })
    .join(' · ')
}
