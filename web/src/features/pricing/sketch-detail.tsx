import { useQuery } from '@tanstack/react-query'
import { Copy, Coins, Network, Activity, Boxes } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { getPerfMetrics } from '@/features/performance-metrics/api'
import type { PerfModelSummary } from '@/features/performance-metrics/types'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { getLobeIcon } from '@/lib/lobe-icon'
import { requireServerSuccess } from '@/lib/server-error-message'

import { CodeSamplesSection } from './components/model-details-api'
import { ModelDetailsPerformance } from './components/model-details-performance'
import { availabilityHistoryHours } from './hooks/use-sketch-metrics'
import { buildAvailabilityBars, catalogBarCount } from './lib/availability-bars'
import type { PricingModel } from './types'

export function Availability({
  metric,
  showBars,
}: {
  metric?: PerfModelSummary
  showBars: boolean
}) {
  const { t } = useTranslation()
  const bars = buildAvailabilityBars(
    metric?.recent_success_series ?? [],
    Date.now(),
    catalogBarCount
  )
  return (
    <span className='inline-flex items-center gap-2 font-mono text-[12.5px] text-[#626d7b]'>
      {showBars && (
        <svg
          width='87'
          height='14'
          viewBox='0 0 87 14'
          shapeRendering='crispEdges'
          className='block shrink-0'
          aria-hidden
        >
          {bars.map((bar, i) => {
            const color =
              bar.successRate == null
                ? 'fill-slate-300 dark:fill-slate-600'
                : bar.successRate >= 95
                  ? 'fill-emerald-500'
                  : bar.successRate >= 80
                    ? 'fill-amber-500'
                    : 'fill-red-500'
            return (
              <rect
                key={bar.ts}
                x={i * 4}
                y={0}
                width={3}
                height={14}
                className={color}
              >
                <title>
                  {bar.successRate == null
                    ? t('No requests')
                    : bar.successRate.toFixed(2) + '%'}
                </title>
              </rect>
            )
          })}
        </svg>
      )}
      {metric &&
      Number.isFinite(metric.success_rate) &&
      metric.request_count !== 0
        ? `${metric.success_rate.toFixed(2)}%`
        : t('No data')}
    </span>
  )
}

type Props = {
  showAvailabilityBars: boolean
  model: PricingModel
  models: PricingModel[]
  group: string
  groups: string[]
  ratio: Record<string, number>
  name: (key: string) => string
  setGroup: (key: string) => void
  prices: (key: string) => ReactNode[]
  priceTiers: (key: string) => { label: string; prices: ReactNode[] }[]
  siblingPrices: (model: PricingModel) => ReactNode[]
  labels: string[]
  billingMode: string
  unit: string
  back: () => void
  open: (name: string) => void
  endpointMap: Record<string, unknown>
}
export function SketchDetail({
  showAvailabilityBars,
  model,
  models,
  group,
  groups,
  ratio,
  name,
  setGroup,
  prices,
  priceTiers,
  siblingPrices,
  labels,
  billingMode,
  unit,
  back,
  open,
  endpointMap,
}: Props) {
  const { t } = useTranslation()
  const samplesRef = useRef<HTMLDivElement>(null)
  const { copyToClipboard } = useCopyToClipboard()
  const related = groups
    .filter((k) => model.enable_groups.includes(k))
    .sort((a, b) => (ratio[a] ?? 1) - (ratio[b] ?? 1))
  const hasExplicitGroup = related.includes(group)
  const ranking = useQuery({
    queryKey: [
      'pricing-group-ranking',
      model.model_name,
      availabilityHistoryHours,
    ],
    queryFn: async () =>
      requireServerSuccess(
        await getPerfMetrics(model.model_name, availabilityHistoryHours)
      ),
    enabled: showAvailabilityBars && related.length > 0,
    staleTime: 60_000,
    refetchInterval: 60_000,
  })
  const rankedGroups = showAvailabilityBars
    ? ranking.data?.data.groups
    : undefined
  const rates = new Map(rankedGroups?.map((g) => [g.group, g.success_rate]))
  const active = hasExplicitGroup
    ? group
    : related.reduce<string | undefined>(
        (best, key) =>
          best === undefined || (rates.get(key) ?? -1) > (rates.get(best) ?? -1)
            ? key
            : best,
        undefined
      )
  const weeklyGroup = rankedGroups?.find((entry) => entry.group === active)
  const latestPoint = weeklyGroup?.series.at(-1)
  const recentAge = latestPoint
    ? Math.max(0, Date.now() - latestPoint.ts * 1000)
    : Number.POSITIVE_INFINITY
  let liveStatus = t('No recent usage')
  if (model.available === false) liveStatus = t('Unavailable')
  else if (recentAge < 48 * 60 * 60 * 1000) {
    liveStatus =
      (latestPoint?.success_rate ?? 100) < 95
        ? t('Degraded performance recently')
        : t('Running normally')
  }
  let statusDotClass = 'bg-slate-400'
  if (model.available === false) statusDotClass = 'bg-red-500'
  else if (recentAge < 48 * 60 * 60 * 1000) {
    statusDotClass =
      (latestPoint?.success_rate ?? 100) < 95
        ? 'bg-amber-500'
        : 'bg-emerald-500'
  }
  if (!showAvailabilityBars && model.available !== false) {
    liveStatus = t('Operational', { context: 'catalog' })
    statusDotClass = 'bg-emerald-500'
  }
  const statusBadge = (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${statusDotClass === 'bg-emerald-500' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : statusDotClass === 'bg-amber-500' ? 'border-amber-200 bg-amber-50 text-amber-800' : statusDotClass === 'bg-red-500' ? 'border-red-200 bg-red-50 text-red-800' : 'border-slate-200 bg-slate-50 text-slate-600'}`}
    >
      <i
        className={`size-1.5 rounded-full ${statusDotClass} ${recentAge < 48 * 3600000 ? 'motion-safe:animate-pulse' : ''}`}
      />
      {liveStatus}
    </span>
  )
  const detailTiers = priceTiers(active ?? 'all')
  const activeRatio = active
    ? (model.group_ratio?.[active] ?? ratio[active] ?? 1)
    : 1
  const relativePrice = `${activeRatio < 1 ? '−' : '+'}${Math.abs((1 - activeRatio) * 100).toFixed(0)}%`
  let modelType = t('LLM')
  if (model.quota_type !== 0) {
    modelType = model.quota_type === 1 ? t('Per Request') : t('Type')
  }
  const siblings = models.filter(
    (m) =>
      m.vendor_id &&
      m.vendor_id === model.vendor_id &&
      m.model_name !== model.model_name
  )
  return (
    <article className='[&_section>h2]:after:bg-border min-w-0 [&_section>h2]:flex [&_section>h2]:items-center [&_section>h2]:gap-2 [&_section>h2]:font-bold [&_section>h2]:after:h-px [&_section>h2]:after:flex-1'>
      <nav className='flex gap-2 text-[13px] font-semibold text-slate-800 dark:text-slate-200'>
        <button type='button' onClick={back}>
          {t('Model Price')}
        </button>{' '}
        / {catalogModelName(model.model_name)}
      </nav>
      <header className='mt-5 flex items-start gap-3.5'>
        <span className='catalog-brand grid size-11 shrink-0 place-items-center rounded-[0.4rem] border bg-white'>
          {getLobeIcon(model.icon || model.vendor_icon || '', 22)}
        </span>
        <div className='min-w-0'>
          <h1 className='text-[26px] leading-tight font-bold tracking-tight [overflow-wrap:anywhere] sm:text-[32px]'>
            {catalogModelName(model.model_name)} API
          </h1>
          <div className='mt-1 flex flex-wrap items-center gap-2'>
            <code className='text-[13px] text-[#626d7b]'>
              {model.model_name}
            </code>
            <button
              type='button'
              aria-label={t('Copy model name')}
              onClick={() => void copyToClipboard(model.model_name)}
            >
              <Copy size={13} />
            </button>
            {statusBadge}
          </div>
        </div>
      </header>
      <div className='mt-5 max-w-3xl'>
        <p className='text-muted-foreground text-[14.5px] leading-7'>
          {model.description || billingMode}
        </p>
      </div>
      <div className='mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]'>
        <div className='min-w-0 space-y-8'>
          <section>
            <div className='mb-3 flex flex-wrap items-baseline justify-between gap-2'>
              <h2 className='inline-flex items-center gap-2 font-bold'>
                <Coins aria-hidden className='size-4 text-rose-500' /> API{' '}
                {t('Pricing')}
              </h2>
              <span className='bg-border h-px flex-1 self-center' />
              <small>
                {unit} · {active && name(active)} ×{activeRatio.toFixed(2)}
              </small>
            </div>
            <div className='overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm'>
              <table className='w-full text-left [&_td_span]:inline-flex [&_td_span]:flex-col-reverse [&_td_span]:items-start'>
                <thead>
                  <tr>
                    {detailTiers.length > 1 && (
                      <th
                        key='input-length-tier'
                        className='border-b border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-semibold text-slate-600'
                      >
                        {t('Tier')}
                      </th>
                    )}
                    {labels.map((l) => (
                      <th
                        key={l}
                        className='border-b border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-semibold text-slate-600'
                      >
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {detailTiers.length > 1 ? (
                    detailTiers.map((tier) => (
                      <tr
                        key={tier.label}
                        className='border-b border-slate-100 last:border-0'
                      >
                        <th className='px-3 py-3 text-left text-sm font-medium text-slate-800'>
                          {tier.label}
                        </th>
                        {tier.prices.map((value, index) => (
                          <td key={labels[index]} className='px-3 py-3 text-sm'>
                            {value}
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : (
                    <tr className='border-b border-slate-100 last:border-0'>
                      {prices(active ?? 'all').map((value, index) => (
                        <td key={labels[index]} className='px-3 py-3 text-sm'>
                          {value}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
          <section>
            <h2 className='mb-3'>
              <Network aria-hidden className='size-4 text-blue-500' />
              {t('Groups')}
            </h2>
            <div className='overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm'>
              <table className='w-full text-left'>
                <thead>
                  <tr>
                    <th className='border-b border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-semibold text-slate-600'>
                      {t('Group')}
                    </th>
                    <th className='border-b border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-semibold text-slate-600'>
                      {t('Ratio')}
                    </th>
                    <th className='border-b border-slate-200 bg-slate-50 px-3 py-3 text-left text-xs font-semibold text-slate-600'>
                      {t('Actions')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {related.map((k) => (
                    <tr
                      key={k}
                      className={`border-b border-slate-100 last:border-0 ${k === active ? 'bg-rose-50/70 dark:bg-rose-950/30' : ''}`}
                    >
                      <td className='px-3 py-3 text-sm'>
                        {name(k)}
                        <code className='block text-[10px] text-[#778078]'>
                          {k}
                        </code>
                      </td>
                      <td className='px-3 py-3 font-mono text-sm'>
                        ×{(ratio[k] ?? 1).toFixed(2)}
                      </td>
                      <td className='px-3 py-3'>
                        <button
                          type='button'
                          disabled={k === active}
                          className='rounded-[0.3rem] border bg-white px-2 py-1 text-xs'
                          onClick={() => setGroup(k)}
                        >
                          {k === active
                            ? t('Current group')
                            : t('Switch group')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          {showAvailabilityBars && (
            <section>
              <h2 className='mb-3'>
                <Activity aria-hidden className='size-4 text-emerald-500' />
                {t('Live status')}{' '}
                <small className='ml-auto text-xs font-normal text-slate-500'>
                  {t('Last 7 days')}
                </small>
              </h2>
              <div className='overflow-hidden rounded-xl bg-white shadow-sm'>
                <ModelDetailsPerformance
                  showAvailabilityBars={showAvailabilityBars}
                  model={model}
                  group={active}
                  weeklyGroup={weeklyGroup}
                  weeklyLoading={ranking.isLoading}
                  variant='compact'
                />
              </div>
            </section>
          )}
          <div ref={samplesRef} tabIndex={-1} className='scroll-mt-24'>
            <CodeSamplesSection
              catalog
              model={model}
              endpointMap={
                endpointMap as Record<
                  string,
                  { path?: string; method?: string }
                >
              }
            />
          </div>
          {siblings.length > 0 && (
            <section>
              <h2 className='mb-3'>
                <Boxes aria-hidden className='size-4 text-amber-500' />
                {t('Model series')}
              </h2>
              <ul className='rounded-xl border border-slate-200 bg-white py-1 shadow-sm'>
                {siblings.map((m) => (
                  <li key={m.model_name}>
                    <button
                      type='button'
                      className='flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold hover:bg-[#fafbfc]'
                      onClick={() => open(m.model_name)}
                    >
                      <span className='catalog-brand grid size-6 place-items-center rounded border'>
                        {getLobeIcon(m.icon || m.vendor_icon || '', 16)}
                      </span>
                      <span className='min-w-0 flex-1 truncate'>
                        {catalogModelName(m.model_name)}
                      </span>
                      <span className='ml-auto flex shrink-0 gap-3 text-xs font-normal'>
                        <span>
                          {t('Input')}: {siblingPrices(m)[0]}
                        </span>
                        <span>
                          {t('Output')}: {siblingPrices(m)[1]}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className='space-y-4 lg:sticky lg:top-18'>
          <div className='overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm'>
            <h2 className='border-b bg-[#f8f9fb] px-3.5 py-2 text-[12.5px] font-bold text-[#09090b]'>
              {t('Model information')}
            </h2>
            <dl className='divide-border divide-y text-[12.5px]'>
              {[
                [t('Model ID'), model.model_name],
                [t('Vendor'), model.vendor_name || '—'],
                [t('Type'), modelType],
                [t('Billing Mode'), billingMode],
                [t('Compared to official'), relativePrice],
                [t('Status'), liveStatus],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className='flex items-start justify-between gap-3 px-3.5 py-2'
                >
                  <dt className='shrink-0 text-[#626d7b]'>{label}</dt>
                  <dd
                    className={`min-w-0 text-right font-medium ${label === t('Model ID') ? 'font-mono text-[12px] break-all' : ''} ${label === t('Compared to official') && activeRatio < 1 ? 'font-mono font-semibold text-[#d0342c]' : ''}`}
                  >
                    {label === t('Status') ? statusBadge : value}
                  </dd>
                </div>
              ))}
              <div className='px-3.5 py-2'>
                <dt className='text-[#626d7b]'>
                  {t('Supported endpoint formats')}
                </dt>
                <dd className='mt-1.5 flex flex-wrap gap-1'>
                  {(model.supported_endpoint_types ?? []).map((endpoint) => (
                    <code
                      key={endpoint}
                      className='rounded-[0.3rem] border border-[#e1e5eb] bg-[#fafbfc] px-1.5 py-0.5 font-mono text-[11px] text-[#252c36]'
                    >
                      {endpoint}
                    </code>
                  ))}
                </dd>
              </div>
            </dl>
            <a
              href='/keys'
              className='m-3.5 inline-flex h-8 w-[calc(100%-1.75rem)] items-center justify-center rounded-[0.4rem] bg-[#18181b] px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white'
            >
              {t('Create API Key')}
            </a>
          </div>
          <Button
            variant='outline'
            className='w-full'
            onClick={() => {
              samplesRef.current?.focus({ preventScroll: true })
              samplesRef.current?.scrollIntoView({ block: 'start' })
            }}
          >
            {t('Code samples')}
          </Button>
        </aside>
      </div>
    </article>
  )
}

export function catalogModelName(id: string) {
  return id.replace(
    /^claude-(opus|haiku|sonnet)-(\d+)-(\d+)(?=-|$)/i,
    (_, family: string, major: string, minor: string) =>
      `Claude ${family[0].toUpperCase()}${family.slice(1)} ${major}.${minor}`
  )
}
