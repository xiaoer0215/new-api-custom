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
import {
  PriceActivitySheet,
  usePriceActivity,
  type PriceChange,
} from './components/price-activity-sheet'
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
import { usePricingData } from './hooks/use-pricing-data'
import { useSketchMetrics } from './hooks/use-sketch-metrics'
import { catalogActivityRank } from './lib/availability-bars'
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
import { SketchDetail, catalogModelName } from './sketch-detail'
import type { PricingModel, TokenUnit } from './types'

function getRatioBadgeClass(ratio: number) {
  if (ratio < 1) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
  }
  if (ratio > 1) {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
  }
  return 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
}

function getSidebarRatioBadgeClass(ratio: number, selected: boolean) {
  if (selected) return 'border-emerald-200 bg-emerald-50 text-emerald-800'
  return getRatioBadgeClass(ratio)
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
  const currentHour = Math.floor(Date.now() / 3_600_000) * 3_600_000
  const activityRanks = useMemo(
    () =>
      new Map(
        Array.from(metrics, ([name, metric]) => [
          name,
          catalogActivityRank(metric.recent_success_series ?? [], currentHour),
        ])
      ),
    [metrics, currentHour]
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
  const fieldLabels = [
    t('Input'),
    t('Output'),
    t('Cache read'),
    t('Cache write'),
  ]
  const renderPricePair = (
    m: PricingModel,
    field: (typeof priceFields)[number],
    key = group,
    forceOfficialPrice = false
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
      <span className='inline-flex max-w-full flex-wrap items-baseline justify-end gap-x-1 font-mono tabular-nums'>
        {showOfficialPrice && (ratio !== 1 || forceOfficialPrice) && (
          <s className='text-xs text-[#8c96a5]'>{`$${format(value)}`}</s>
        )}
        <b
          className={`whitespace-nowrap ${ratio < 1 ? 'text-[#d0342c]' : 'text-[#0f172a]'}`}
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
      | 'availability',
    forceOfficialPrice = false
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
          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-sans text-[13px] leading-5 font-semibold tabular-nums ${getRatioBadgeClass(ratio)}`}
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
    return renderPricePair(model, field, group, forceOfficialPrice)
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
          fields.map((field) =>
            renderPricePair(selectedModel, field, key, true)
          )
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
                      <s className='text-[#8c96a5]'>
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
                        tierRatio < 1 ? 'text-[#d0342c]' : 'text-[#0f172a]'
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
            renderPricePair(model, field, group, true)
          )
        }
        labels={requestOnly ? [t('Price per request')] : fieldLabels}
        billingMode={
          requestOnly
            ? t('Per Request')
            : tokenOnly
              ? t('Per Token')
              : t('Usage-based billing')
        }
        unit={
          requestOnly
            ? `USD / ${t('Request')}`
            : tokenOnly
              ? `USD / 1${tokenUnit} tokens`
              : 'USD'
        }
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
      <div className='pricing-sketch-page min-h-screen font-sans text-slate-900 dark:text-slate-100'>
        <main
          className={`mx-auto w-full px-4 pt-16 pb-20 sm:px-6 ${selectedModelName ? 'max-w-[1140px]' : 'max-w-[1440px]'}`}
        >
          {selectedModelName ? (
            detailContent
          ) : (
            <>
              <header className='mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
                <div>
                  <div className='flex items-center justify-between gap-3'>
                    <h1 className='text-[26px] font-extrabold tracking-[-0.03em] text-[#0f172a] sm:text-[30px]'>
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
                  <p className='mt-1 max-w-3xl text-sm leading-6 text-slate-600'>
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
                  <label className='hidden h-8 items-center gap-2 rounded-[0.4rem] border border-[#e1e5eb] bg-white px-2.5 text-xs sm:inline-flex'>
                    <input
                      type='checkbox'
                      checked={showOfficialPrice}
                      onChange={(event) =>
                        setShowOfficialPrice(event.target.checked)
                      }
                      className='accent-zinc-900'
                    />
                    {t('Show official crossed-out price')}
                  </label>
                </div>
              </header>

              <div className='mt-5 grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-5'>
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
                <aside className='sticky top-20 hidden self-start rounded-xl border border-slate-200 bg-white p-3 shadow-sm lg:block'>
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
                          className={`flex h-10 items-center gap-2 rounded-md px-2.5 text-left text-[14px] font-medium transition-colors ${selected ? 'bg-rose-50 text-rose-800 ring-1 ring-rose-200 ring-inset dark:bg-rose-950/40 dark:text-rose-200 dark:ring-rose-800' : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'}`}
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
                                className={`rounded border px-1.5 py-0.5 font-sans text-[11px] leading-4 font-semibold ${getSidebarRatioBadgeClass(item.ratio, selected)}`}
                              >
                                {getDiscountLabel(item.ratio, t)}
                              </span>
                            )}
                          <span className='font-mono text-[11px] text-[#8c96a5]'>
                            {count}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </aside>

                <section className='min-w-0 overflow-visible rounded-[0.4rem] border border-[#e1e5eb] bg-white shadow-[0_1px_2px_rgba(22,32,51,0.03)]'>
                  <div className='flex min-w-0 flex-col gap-3 border-b border-[#e1e5eb] bg-white p-3.5 xl:flex-row xl:flex-nowrap xl:items-center xl:justify-between'>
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
                      <div className='relative min-w-0 flex-[1_1_9rem] sm:w-64 sm:flex-none'>
                        <Search className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[#8c96a5]' />
                        <input
                          ref={searchRef}
                          value={search}
                          onChange={(event) => setSearch(event.target.value)}
                          placeholder={t('Search models...')}
                          className='h-8.5 w-full rounded-[0.4rem] border border-[#e1e5eb] bg-[#fafbfc] pr-7 pl-8 text-xs outline-none focus:border-[#18181b] focus:bg-white'
                        />
                        <kbd className='pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-sm border border-[#e1e5eb] bg-white px-1.5 font-mono text-[10px] text-[#8c96a5]'>
                          /
                        </kbd>
                      </div>
                      <select
                        aria-label={t('Endpoints')}
                        value={endpointType}
                        onChange={(event) =>
                          setEndpointType(event.target.value)
                        }
                        className='h-8.5 w-full rounded-[0.4rem] border border-[#e1e5eb] bg-[#fafbfc] px-2.5 font-mono text-xs sm:w-auto'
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
                    <div className='grid grid-cols-1 gap-3.5 bg-[#fafbfc] p-4 sm:grid-cols-2 xl:grid-cols-3'>
                      {pageModels.map((model) => (
                        <article
                          key={model.id}
                          className='group relative isolate flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300 hover:shadow-md'
                        >
                          <button
                            type='button'
                            aria-label={model.model_name}
                            onClick={() => openModel(model.model_name)}
                            className='focus-visible:outline-ring absolute inset-0 z-10 cursor-pointer rounded-[inherit] focus-visible:outline-2'
                          />
                          <div className='flex items-start justify-between gap-2'>
                            <div className='flex min-w-0 items-center gap-2.5 text-left'>
                              <span className='catalog-brand grid size-9 shrink-0 place-items-center rounded-[0.35rem] border border-[#edf0f3] bg-[#fafbfc]'>
                                {getLobeIcon(
                                  model.icon || model.vendor_icon || '',
                                  24
                                )}
                              </span>
                              <span className='min-w-0'>
                                <span className='flex min-w-0 items-center gap-1.5'>
                                  <strong className='truncate text-[15px] text-[#09090b]'>
                                    {catalogModelName(model.model_name)}
                                  </strong>
                                  {recentModelDates.has(model.model_name) && (
                                    <span className='relative z-20 shrink-0 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] leading-4 font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'>
                                      {t('New')}
                                    </span>
                                  )}
                                </span>
                                <small className='block truncate font-mono text-[#626d7b]'>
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
                              className='relative z-20 ml-auto grid size-7 shrink-0 place-items-center rounded-[0.3rem] border border-[#e6e9f0] text-[#64748b] hover:bg-[#f8fafc]'
                            >
                              <Copy size={14} />
                            </button>
                            <span className='contents [&>span]:relative [&>span]:z-20'>
                              {renderCatalogCell(model, 'discount')}
                            </span>
                          </div>
                          <p className='mt-2.5 line-clamp-2 text-[12.5px] leading-5 text-[#626d7b]'>
                            {model.description ||
                              t('No description available.')}
                          </p>
                          <div className='mt-4 space-y-3 border-t border-dashed border-[#e1e5eb] pt-3'>
                            <div className='grid grid-cols-3 gap-2 [&_span]:flex-col [&_span]:items-start'>
                              {(['input', 'output', 'cache'] as const).map(
                                (field, index) => (
                                  <div
                                    key={field}
                                    className={index === 0 ? 'text-left' : ''}
                                  >
                                    <div className='text-[11px] text-[#626d7b]'>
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
                              <div className='flex flex-wrap items-center justify-between gap-1 text-xs text-[#626d7b]'>
                                <span>{t('Availability (last 24h)')}</span>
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
                        className={`w-full table-fixed border-collapse text-sm ${showAvailabilityBars ? 'min-w-[740px]' : 'min-w-[620px]'}`}
                      >
                        <colgroup>
                          <col className='w-[34%]' />
                          <col className='w-[10.5%]' />
                          <col className='w-[10.5%]' />
                          <col className='w-[10.5%]' />
                          <col className='w-[10.5%]' />
                          <col className='w-[8%]' />
                          {showAvailabilityBars && <col className='w-[16%]' />}
                        </colgroup>
                        <thead className='border-b border-[#e1e5eb] bg-[#fafbfc] text-xs font-semibold text-[#626d7b]'>
                          <tr>
                            <th className='h-10 pr-3 pl-5 text-left text-[#252c36] lg:w-[30%]'>
                              {t('Model')}{' '}
                              <span className='ml-2 rounded-[0.25rem] border border-[#e1e5eb] bg-white px-1.5 py-0.5 font-mono text-[11px] font-normal text-[#626d7b]'>
                                USD / {tokenUnit === 'M' ? '1M' : '1K'} tokens
                              </span>
                            </th>
                            {fieldLabels.map((label, index) => (
                              <th
                                key={priceFields[index]}
                                className='h-10 px-3 text-right'
                              >
                                <button
                                  type='button'
                                  className='inline-flex items-center gap-1 hover:text-[#09090b]'
                                  onClick={() => {
                                    const field = (
                                      [
                                        'input',
                                        'output',
                                        'input',
                                        'input',
                                      ] as const
                                    )[index]
                                    setSortDirection(
                                      sortBy === field &&
                                        sortDirection === 'asc'
                                        ? 'desc'
                                        : 'asc'
                                    )
                                    setSortBy(field)
                                  }}
                                >
                                  {index < 2 && (
                                    <span className='text-[11px] text-[#8c96a5]'>
                                      ↕
                                    </span>
                                  )}
                                  {label}
                                </button>
                              </th>
                            ))}
                            <th className='h-10 px-3 text-right'>
                              {t('Compared to official')}
                            </th>
                            {showAvailabilityBars && (
                              <th className='h-10 pr-5 pl-6 text-left whitespace-nowrap'>
                                {t('24-hour availability')}
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className='divide-border divide-y'>
                          {pageModels.map((m) => (
                            <tr
                              key={m.model_name}
                              className='group hover:bg-slate-50 dark:hover:bg-slate-800'
                            >
                              <td className='py-2.5 pr-3 pl-4'>
                                <div className='flex min-w-0 items-center gap-2.5'>
                                  <span className='catalog-brand grid size-7 shrink-0 place-items-center rounded-md border border-slate-200 bg-white shadow-sm'>
                                    {getLobeIcon(
                                      m.icon || m.vendor_icon || '',
                                      18
                                    )}
                                  </span>
                                  <div className='min-w-0 flex-1'>
                                    <div className='flex min-w-0 items-center gap-1.5'>
                                      <button
                                        type='button'
                                        title={m.model_name}
                                        className='min-w-0 truncate text-left text-[14px] leading-5 font-semibold text-slate-900 hover:text-rose-700 hover:underline'
                                        onClick={() => openModel(m.model_name)}
                                      >
                                        {m.model_name}
                                      </button>
                                      {recentModelDates.has(m.model_name) && (
                                        <span className='shrink-0 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] leading-4 font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'>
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
                                        className='grid size-5 shrink-0 place-items-center rounded-[0.25rem] text-[#8c96a5] opacity-0 group-hover:opacity-100 hover:bg-[#f0f2f5] focus-visible:opacity-100'
                                      >
                                        <Copy size={13} />
                                      </button>
                                    </div>
                                    <div className='mt-0.5 flex min-w-0 items-center gap-1.5'>
                                      <code className='truncate font-mono text-[11px] leading-4 text-[#626d7b]'>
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
                                    className={`px-1.5 py-2 align-middle whitespace-nowrap ${field === 'availability' ? 'pl-3 text-left' : 'text-right'}`}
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

                  <div className='flex flex-wrap items-center justify-between gap-2 border-t border-[#e1e5eb] bg-[#f8f9fb] px-4 py-2.5 text-[11.5px] text-[#626d7b]'>
                    <div className='flex flex-wrap items-center gap-3'>
                      <span>
                        {t('Showing')}{' '}
                        <strong className='font-mono text-[#09090b]'>
                          {displayModels.length === 0 ? 0 : startIndex + 1}
                        </strong>{' '}
                        –{' '}
                        <strong className='font-mono text-[#09090b]'>
                          {endIndex}
                        </strong>{' '}
                        / {displayModels.length} {t('Models')} · {t('Group')}:{' '}
                        <strong className='text-[#09090b]'>{groupName}</strong>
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
                          className='h-7 rounded-[0.3rem] border border-[#e1e5eb] bg-white px-1.5 text-xs text-[#252c36]'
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
                        className='h-8 rounded-[0.3rem] border border-[#e1e5eb] bg-white px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-40'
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
                        className='h-8 rounded-[0.3rem] border border-[#e1e5eb] bg-white px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-40'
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
