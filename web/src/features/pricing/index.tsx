import { Circle, Megaphone, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout/components/public-layout'
import { PageTransition } from '@/components/page-transition'
import { api } from '@/lib/api'

import {
  LoadingSkeleton,
  EmptyState,
  PricingTable,
  PricingSidebar,
  PricingToolbar,
  ModelCardGrid,
  ModelDetailsDrawer,
} from './components'
/*
Copyright (C) 2023-2026 QuantumNous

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
import { PriceActivitySheet } from './components/price-activity-sheet'
import { EXCLUDED_GROUPS, VIEW_MODES } from './constants'
import { useFilters } from './hooks/use-filters'
import { usePriceActivity } from './hooks/use-price-activity'
import { usePricingData } from './hooks/use-pricing-data'

export function Pricing() {
  const { t } = useTranslation()
  const [showAvailableModels, setShowAvailableModels] = useState(true)
  const [selectedModelName, setSelectedModelName] = useState<string | null>(
    null
  )
  const [historyOpen, setHistoryOpen] = useState(false)

  const [priceHistory, setPriceHistory] = useState<
    Array<{
      at: string
      kind: string
      name: string
      field: string
      previous: unknown
      current: unknown
    }>
  >([])
  const activity = usePriceActivity(priceHistory)
  const { historyRows } = activity

  const latestDayRows = useMemo(() => {
    if (historyRows.length === 0) return []
    const localDateKey = (date: Date) =>
      `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
    const latestDayKey = localDateKey(new Date(historyRows[0].item.at))
    return historyRows.filter(
      (row) => localDateKey(new Date(row.item.at)) === latestDayKey
    )
  }, [historyRows])

  const announcementItems = useMemo(() => {
    type AnnouncementState = 'new' | 'increased' | 'decreased'
    type AnnouncementItem = {
      key: string
      state: AnnouncementState
      text: string
    }
    type AnnouncementBucket = {
      kind: string
      name: string
      rows: typeof historyRows
      firstIndex: number
    }

    const hasValue = (value: unknown) =>
      value !== undefined && value !== null && value !== ''
    const getState = (
      previous: unknown,
      current: unknown
    ): AnnouncementState => {
      if (!hasValue(previous)) return 'new'
      const previousNumber = Number(previous)
      const currentNumber = Number(current)
      if (!Number.isFinite(previousNumber) || !Number.isFinite(currentNumber)) {
        return 'new'
      }
      if (currentNumber > previousNumber) return 'increased'
      if (currentNumber < previousNumber) return 'decreased'
      return 'new'
    }
    const formatValue = (value: unknown) => {
      if (!hasValue(value)) return '--'
      const number = Number(value)
      if (!Number.isFinite(number)) return String(value)
      return String(Math.round((number + Number.EPSILON) * 10000) / 10000)
    }
    const formatPrice = (value: unknown, unit = '/ 1M') => {
      if (!hasValue(value)) return '--'
      return `$${formatValue(value)}${unit ? ` ${unit}` : ''}`
    }
    const priceUnit = (field: string) => {
      if (field === 'Per request') return '/ Request'
      if (field === 'Image') return ''
      return '/ 1M'
    }
    const formatDate = (value: string) => {
      const date = new Date(value)
      const pad = (part: number) => String(part).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    }

    const buckets = new Map<string, AnnouncementBucket>()
    for (const [index, row] of latestDayRows.entries()) {
      const isGroup = row.item.kind === 'group'
      const isModelPrice =
        row.item.kind === 'model' &&
        [
          'Model',
          'Per request',
          'Input',
          'Output',
          'Cache',
          'Cache write',
          'Cache Write (1h)',
          'Image',
          'Audio input',
          'Audio output',
        ].includes(row.field)
      if (!isGroup && !isModelPrice) continue
      const key = `${row.item.at}|${row.item.kind}|${row.item.name}`
      const bucket = buckets.get(key)
      if (bucket) {
        bucket.rows.push(row)
      } else {
        buckets.set(key, {
          kind: row.item.kind,
          name: row.item.name,
          rows: [row],
          firstIndex: index,
        })
      }
    }

    const items: AnnouncementItem[] = []
    const sortedBuckets = [...buckets.values()].sort(
      (left, right) => left.firstIndex - right.firstIndex
    )
    for (const bucket of sortedBuckets) {
      const date = formatDate(bucket.rows[0].item.at)
      if (bucket.kind === 'group') {
        const row = bucket.rows[0]
        const state = getState(row.previous, row.current)
        const text =
          state === 'new'
            ? t('{{name}} group ratio is {{current}} ({{date}})', {
                name: bucket.name,
                current: formatValue(row.current),
                date,
              })
            : t(
                '{{name}} group ratio changed from {{previous}} to {{current}} ({{date}})',
                {
                  name: bucket.name,
                  previous: formatValue(row.previous),
                  current: formatValue(row.current),
                  date,
                }
              )
        items.push({
          key: `${bucket.rows[0].item.at}-${bucket.name}-group`,
          state,
          text,
        })
        continue
      }

      const modelCreated = bucket.rows.some((row) => row.field === 'Model')
      const newRows = bucket.rows.filter(
        (row) => getState(row.previous, row.current) === 'new'
      )
      if (modelCreated || newRows.length > 0) {
        const weightedFields = [
          ['Per request', 'Per request', '/ Request'] as const,
          ['Input', 'Input', '/ 1M'] as const,
          ['Output', 'Output', '/ 1M'] as const,
          ['Cache', 'Cache hit', '/ 1M'] as const,
          ['Cache write', 'Cache write', '/ 1M'] as const,
          ['Cache Write (1h)', 'Cache Write (1h)', '/ 1M'] as const,
          ['Image', 'Image', ''] as const,
          ['Audio input', 'Audio input', '/ 1M'] as const,
          ['Audio output', 'Audio output', '/ 1M'] as const,
        ]
        const priceParts = weightedFields.flatMap(
          ([fieldName, label, unit]) => {
            const row = bucket.rows.find((item) => item.field === fieldName)
            return row ? [`${t(label)} ${formatPrice(row.current, unit)}`] : []
          }
        )
        if (priceParts.length === 0) {
          continue
        }
        items.push({
          key: `${bucket.rows[0].item.at}-${bucket.name}-model-new`,
          state: 'new',
          text: t('New {{name}} model: {{pricing}} ({{date}})', {
            name: bucket.name,
            pricing: priceParts.join(', '),
            date,
          }),
        })
        continue
      }

      for (const row of bucket.rows) {
        if (
          row.field !== 'Input' &&
          row.field !== 'Output' &&
          row.field !== 'Per request' &&
          row.field !== 'Cache' &&
          row.field !== 'Cache write' &&
          row.field !== 'Cache Write (1h)' &&
          row.field !== 'Image' &&
          row.field !== 'Audio input' &&
          row.field !== 'Audio output'
        ) {
          continue
        }
        const state = getState(row.previous, row.current)
        const field = t(row.field === 'Cache' ? 'Cache hit' : row.field)
        const text =
          state === 'new'
            ? t('New {{name}} model: {{field}} is {{current}} ({{date}})', {
                name: bucket.name,
                field,
                current: formatPrice(row.current, priceUnit(row.field)),
                date,
              })
            : t(
                '{{name}} model {{field}} changed from {{previous}} to {{current}} ({{date}})',
                {
                  name: bucket.name,
                  field,
                  previous: formatPrice(row.previous, priceUnit(row.field)),
                  current: formatPrice(row.current, priceUnit(row.field)),
                  date,
                }
              )
        items.push({
          key: `${row.item.at}-${bucket.name}-${row.field}`,
          state,
          text,
        })
      }
    }
    return items
  }, [latestDayRows, t])

  const announcementSegmentRef = useRef<HTMLDivElement>(null)
  const [announcementMarqueeDuration, setAnnouncementMarqueeDuration] =
    useState(64)

  // The track contains two copies and moves one full copy per animation cycle.
  // Derive duration from the rendered pixel width so adding long or short model
  // announcements never changes the visual speed of the ticker.
  useEffect(() => {
    if (announcementItems.length === 0) {
      setAnnouncementMarqueeDuration(64)
      return
    }
    const segment = announcementSegmentRef.current
    if (!segment) return
    const updateDuration = () => {
      const width = segment.getBoundingClientRect().width || segment.scrollWidth
      if (width > 0) {
        setAnnouncementMarqueeDuration(Math.max(64, width / 32))
      }
    }
    updateDuration()
    const observer = new ResizeObserver(updateDuration)
    observer.observe(segment)
    return () => observer.disconnect()
  }, [announcementItems.length])

  const announcementMarqueeStyle = {
    '--price-activity-duration': `${announcementMarqueeDuration}s`,
  } as CSSProperties

  useEffect(() => {
    const loadHistory = () => {
      void api
        .get('/api/pricing/history', { params: { _ts: Date.now() } })
        .then((response) => {
          if (response.data?.success) setPriceHistory(response.data.data || [])
        })
    }
    loadHistory()
    const timer = window.setInterval(loadHistory, 60000)
    return () => window.clearInterval(timer)
  }, [])

  const openHistory = () => setHistoryOpen(true)
  const closeHistory = () => setHistoryOpen(false)

  const {
    models,
    vendors,
    groupRatio,
    groupDisplayNames,
    usableGroup,
    endpointMap,
    autoGroups,
    modelOrder,
    isLoading,
    priceRate,
    usdExchangeRate,
  } = usePricingData()

  const modelsByAvailability = useMemo(
    () =>
      (models || []).filter((model) => model.available === showAvailableModels),
    [models, showAvailableModels]
  )
  const availableModelCount = useMemo(
    () => (models || []).filter((model) => model.available).length,
    [models]
  )

  const {
    searchInput,
    sortBy,
    vendorFilter,
    groupFilter,
    quotaTypeFilter,
    endpointTypeFilter,
    tagFilter,
    tokenUnit,
    viewMode,
    showRechargePrice,
    setSearchInput,
    setSortBy,
    setVendorFilter,
    setGroupFilter,
    setQuotaTypeFilter,
    setEndpointTypeFilter,
    setTagFilter,
    setTokenUnit,
    setViewMode,
    setShowRechargePrice,
    filteredModels,
    hasActiveFilters,
    activeFilterCount,
    availableTags,
    clearFilters,
    clearSearch,
  } = useFilters(modelsByAvailability, modelOrder)

  const handleModelClick = useCallback((modelName: string) => {
    setSelectedModelName(modelName)
  }, [])

  const selectedModel = useMemo(
    () =>
      selectedModelName
        ? (models || []).find(
            (model) => model.model_name === selectedModelName
          ) || null
        : null,
    [models, selectedModelName]
  )

  const availableGroups = useMemo(
    () =>
      Object.keys(usableGroup || {}).filter(
        (g) => !EXCLUDED_GROUPS.includes(g)
      ),
    [usableGroup]
  )

  const handleClearAll = useCallback(() => {
    clearFilters()
    clearSearch()
  }, [clearFilters, clearSearch])

  const renderPricingContent = () => {
    if (filteredModels.length === 0) {
      return (
        <EmptyState
          searchQuery={searchInput}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleClearAll}
        />
      )
    }

    if (viewMode === VIEW_MODES.CARD) {
      return (
        <ModelCardGrid
          models={filteredModels}
          onModelClick={handleModelClick}
          priceRate={priceRate}
          usdExchangeRate={usdExchangeRate}
          tokenUnit={tokenUnit}
          showRechargePrice={showRechargePrice}
          selectedGroup={groupFilter}
          groupDisplayNames={groupDisplayNames}
        />
      )
    }

    return (
      <PricingTable
        models={filteredModels}
        priceRate={priceRate}
        usdExchangeRate={usdExchangeRate}
        tokenUnit={tokenUnit}
        showRechargePrice={showRechargePrice}
        selectedGroup={groupFilter}
        groupDisplayNames={groupDisplayNames}
        onModelClick={handleModelClick}
      />
    )
  }

  if (isLoading) {
    return (
      <PublicLayout
        showMainContainer={false}
        headerProps={{ showLanguageSwitcher: true }}
      >
        <div className='mx-auto w-full max-w-[1440px] px-4 pt-8 pb-10 sm:px-8 sm:pt-10'>
          <LoadingSkeleton viewMode={viewMode} />
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout
      showMainContainer={false}
      headerProps={{ showLanguageSwitcher: true }}
    >
      <div className='pricing-page relative'>
        <PageTransition className='relative mx-auto w-full max-w-[1440px] px-4 pt-8 pb-12 sm:px-8 sm:pt-10'>
          <header className='pricing-intro mb-5 flex flex-col gap-2 border-b pb-5 sm:mb-6 sm:flex-row sm:items-end sm:justify-between'>
            <div className='min-w-0'>
              <h1 className='text-2xl leading-tight font-bold tracking-tight sm:text-[30px]'>
                {t('Model Price')}
              </h1>
              <p className='text-muted-foreground mt-1 text-sm'>
                {t('This site currently has {{count}} models enabled', {
                  count: availableModelCount,
                })}
              </p>
              <p className='text-muted-foreground mt-2 max-w-3xl text-sm leading-relaxed'>
                {t(
                  'Discover curated AI models, compare pricing and capabilities, and choose the right model for every scenario.'
                )}
              </p>
            </div>
          </header>

          {announcementItems.length ? (
            <div className='mb-5 flex min-h-10 items-center overflow-hidden rounded-[5px] border border-amber-300 bg-amber-50 text-amber-950 sm:mb-8 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100'>
              <span className='flex h-10 w-11 shrink-0 items-center justify-center border-r border-amber-300 dark:border-amber-700'>
                <Megaphone className='size-4' aria-hidden='true' />
                <span className='sr-only'>{t('Price activity')}</span>
              </span>
              <div className='min-w-0 flex-1 overflow-hidden'>
                <div
                  className='price-activity-marquee px-4 py-2 text-sm font-medium'
                  style={announcementMarqueeStyle}
                >
                  <div className='price-activity-marquee-track'>
                    {[0, 1].map((copy) => (
                      <div
                        key={copy}
                        aria-hidden={copy === 1}
                        className='price-activity-marquee-segment'
                        ref={copy === 0 ? announcementSegmentRef : undefined}
                      >
                        {announcementItems.map((item) => {
                          let DirectionIcon = Plus
                          let directionClassName =
                            'text-sky-600 dark:text-sky-400'
                          if (item.state === 'increased') {
                            DirectionIcon = TrendingUp
                            directionClassName =
                              'text-red-600 dark:text-red-400'
                          } else if (item.state === 'decreased') {
                            DirectionIcon = TrendingDown
                            directionClassName =
                              'text-emerald-600 dark:text-emerald-400'
                          }
                          return (
                            <span
                              key={`${copy}-${item.key}`}
                              className='flex shrink-0 items-center gap-2 whitespace-nowrap'
                            >
                              <DirectionIcon
                                className={`size-3.5 ${directionClassName}`}
                                aria-hidden='true'
                              />
                              <span>{item.text}</span>
                              <Circle
                                className='size-1.5 fill-current text-amber-700/60 dark:text-amber-200/60'
                                aria-hidden='true'
                              />
                            </span>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <div className='mb-5 flex justify-end'>
            <button
              type='button'
              className='text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline'
              onClick={openHistory}
            >
              {t('Price activity')}
            </button>
          </div>
          {historyOpen && (
            <PriceActivitySheet activity={activity} onClose={closeHistory} />
          )}

          <div className='grid min-w-0 items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-5'>
            <PricingSidebar
              quotaTypeFilter={quotaTypeFilter}
              endpointTypeFilter={endpointTypeFilter}
              vendorFilter={vendorFilter}
              groupFilter={groupFilter}
              tagFilter={tagFilter}
              onQuotaTypeChange={setQuotaTypeFilter}
              onEndpointTypeChange={setEndpointTypeFilter}
              onVendorChange={setVendorFilter}
              onGroupChange={setGroupFilter}
              onTagChange={setTagFilter}
              vendors={vendors || []}
              groups={availableGroups}
              groupRatios={groupRatio}
              groupDisplayNames={groupDisplayNames}
              tags={availableTags}
              models={modelsByAvailability}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
              className='hover-scrollbar sticky top-20 hidden max-h-[calc(100dvh-6rem)] self-start overflow-y-auto lg:block'
              seriesOnly
            />

            <main className='min-w-0 space-y-4'>
              <PricingToolbar
                searchValue={searchInput}
                onSearchChange={setSearchInput}
                onSearchClear={clearSearch}
                filteredCount={filteredModels.length}
                totalCount={modelsByAvailability.length}
                showAvailableModels={showAvailableModels}
                onAvailabilityChange={setShowAvailableModels}
                sortBy={sortBy}
                onSortChange={setSortBy}
                tokenUnit={tokenUnit}
                onTokenUnitChange={setTokenUnit}
                showRechargePrice={showRechargePrice}
                onRechargePriceChange={setShowRechargePrice}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                quotaTypeFilter={quotaTypeFilter}
                endpointTypeFilter={endpointTypeFilter}
                vendorFilter={vendorFilter}
                groupFilter={groupFilter}
                tagFilter={tagFilter}
                onQuotaTypeChange={setQuotaTypeFilter}
                onEndpointTypeChange={setEndpointTypeFilter}
                onVendorChange={setVendorFilter}
                onGroupChange={setGroupFilter}
                onTagChange={setTagFilter}
                vendors={vendors || []}
                groups={availableGroups}
                groupRatios={groupRatio}
                groupDisplayNames={groupDisplayNames}
                tags={availableTags}
                models={modelsByAvailability}
                hasActiveFilters={hasActiveFilters}
                activeFilterCount={activeFilterCount}
                onClearFilters={clearFilters}
              />

              {renderPricingContent()}
            </main>
          </div>

          {selectedModel && (
            <ModelDetailsDrawer
              open={Boolean(selectedModel)}
              onOpenChange={(open) => {
                if (!open) setSelectedModelName(null)
              }}
              model={selectedModel}
              groupRatio={groupRatio || {}}
              usableGroup={usableGroup || {}}
              endpointMap={
                (endpointMap as Record<
                  string,
                  { path?: string; method?: string }
                >) || {}
              }
              autoGroups={autoGroups || []}
              groupDisplayNames={groupDisplayNames}
              priceRate={priceRate ?? 1}
              usdExchangeRate={usdExchangeRate ?? 1}
              tokenUnit={tokenUnit}
              showRechargePrice={showRechargePrice}
            />
          )}
        </PageTransition>
      </div>
    </PublicLayout>
  )
}
