import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Code2,
  KeyRound,
  Copy,
  Coins,
  Network,
  Activity,
  Boxes,
} from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { getPerfMetrics } from '@/features/performance-metrics/api'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { localizedNavigationHref } from '@/i18n/language-routing'
import { getLobeIcon } from '@/lib/lobe-icon'
import { requireServerSuccess } from '@/lib/server-error-message'

import { CodeSamplesSection } from './components/model-details-api'
import { ModelDetailsPerformance } from './components/model-details-performance'
import { availabilityHistoryHours } from './hooks/use-sketch-metrics'
import { availabilityCarryMs } from './lib/availability-bars'
import { catalogModelName, getPricingModelIcon } from './lib/catalog-model'
import type { PricingModel } from './types'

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
  const recent = recentAge < availabilityCarryMs
  let state: 'unavailable' | 'available' | 'idle' | 'degraded' | 'healthy' =
    'healthy'
  if (model.available === false) state = 'unavailable'
  else if (!showAvailabilityBars) state = 'available'
  else if (!recent) state = 'idle'
  else if ((latestPoint?.success_rate ?? 100) < 95) state = 'degraded'
  const liveStatus = {
    unavailable: t('Unavailable'),
    available: t('Operational', { context: 'catalog' }),
    idle: t('No recent usage'),
    degraded: t('Degraded performance recently'),
    healthy: t('Running normally'),
  }[state]
  const badgeColor = {
    unavailable: 'bg-(--status-error)/10 text-destructive',
    available: 'bg-(--status-good)/10 text-success',
    healthy: 'bg-(--status-good)/10 text-success',
    degraded: 'bg-(--status-caution)/15 text-warning',
    idle: 'bg-muted text-muted-foreground',
  }[state]
  const statusBadge = (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${badgeColor}`}
    >
      <i className='size-1.5 rounded-full bg-current' aria-hidden />
      {liveStatus}
    </span>
  )
  const detailTiers = priceTiers(active ?? 'all')
  const activeRatio = active
    ? (model.group_ratio?.[active] ?? ratio[active] ?? 1)
    : 1
  const relativePrice =
    activeRatio === 1
      ? '0%'
      : `${activeRatio < 1 ? '−' : '+'}${Math.abs((1 - activeRatio) * 100).toFixed(0)}%`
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
    <article className='min-w-0 [&_section>h2]:flex [&_section>h2]:items-center [&_section>h2]:gap-2 [&_section>h2]:text-base [&_section>h2]:font-semibold'>
      <nav
        aria-label={t('Model Price')}
        className='flex min-w-0 items-center gap-2 text-[13px]'
      >
        <button
          type='button'
          onClick={back}
          className='bg-card text-muted-foreground hover:border-primary/30 hover:text-primary inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 font-medium transition-colors'
        >
          <ArrowLeft className='size-3.5 rtl:rotate-180' aria-hidden />
          {t('Model Price')}
        </button>
        <ChevronRight
          className='text-muted-foreground/60 size-3.5 shrink-0 rtl:rotate-180'
          aria-hidden
        />
        <span aria-current='page' className='truncate font-medium'>
          {catalogModelName(model.model_name)}
        </span>
      </nav>
      <header className='mt-5 flex items-start gap-3.5 sm:items-center'>
        <span className='catalog-brand bg-card grid size-12 shrink-0 place-items-center rounded-md border'>
          {getLobeIcon(getPricingModelIcon(model), 22)}
        </span>
        <div className='min-w-0'>
          <h1 className='text-[22px] leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-[26px]'>
            {catalogModelName(model.model_name)} API
          </h1>
          <div className='mt-1 flex flex-wrap items-center gap-2'>
            <code className='text-muted-foreground max-w-full truncate text-[13px]'>
              {model.model_name}
            </code>
            <button
              type='button'
              aria-label={t('Copy model name')}
              className='text-muted-foreground hover:bg-muted hover:text-primary grid size-6 place-items-center rounded-md'
              onClick={() => void copyToClipboard(model.model_name)}
            >
              <Copy size={13} />
            </button>
            {statusBadge}
          </div>
        </div>
      </header>
      <div className='mt-3 max-w-3xl'>
        <p className='text-muted-foreground text-sm leading-6'>
          {model.description || billingMode}
        </p>
      </div>
      <div className='mt-6 grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]'>
        <div className='min-w-0 space-y-6'>
          <section>
            <div className='mb-3 flex flex-wrap items-baseline justify-between gap-2'>
              <h2 className='inline-flex items-center gap-2 font-semibold'>
                <Coins aria-hidden className='text-primary size-4' /> API{' '}
                {t('Pricing')}
              </h2>
              <small className='text-muted-foreground text-xs'>
                {unit} · {active && name(active)} ×{activeRatio.toFixed(2)}
              </small>
            </div>
            <div className='border-border bg-card overflow-x-auto rounded-lg border'>
              <table className='w-full text-left [&_td_span]:inline-flex [&_td_span]:flex-col-reverse [&_td_span]:items-start'>
                <thead>
                  <tr>
                    {detailTiers.length > 1 && (
                      <th
                        key='input-length-tier'
                        className='border-border bg-muted/50 text-muted-foreground border-b px-3 py-3 text-left text-xs font-medium'
                      >
                        {t('Tier')}
                      </th>
                    )}
                    {labels.map((l) => (
                      <th
                        key={l}
                        className='border-border bg-muted/50 text-muted-foreground border-b px-3 py-3 text-left text-xs font-medium'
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
                        className='border-border border-b last:border-0'
                      >
                        <th className='text-foreground px-3 py-3 text-left text-sm font-medium'>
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
                    <tr className='border-border border-b last:border-0'>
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
              <Network aria-hidden className='text-primary size-4' />
              {t('Groups')}
            </h2>
            <div className='border-border bg-card overflow-x-auto rounded-lg border'>
              <table className='w-full text-left'>
                <thead>
                  <tr>
                    <th className='border-border bg-muted/50 text-muted-foreground border-b px-3 py-3 text-left text-xs font-medium'>
                      {t('Group')}
                    </th>
                    <th className='border-border bg-muted/50 text-muted-foreground border-b px-3 py-3 text-left text-xs font-medium'>
                      {t('Ratio')}
                    </th>
                    <th className='border-border bg-muted/50 text-muted-foreground border-b px-3 py-3 text-left text-xs font-medium'>
                      {t('Actions')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {related.map((k) => (
                    <tr
                      key={k}
                      className={`border-border border-b last:border-0 ${k === active ? 'bg-primary/5' : ''}`}
                    >
                      <td className='px-3 py-3 text-sm'>
                        {name(k)}
                        {name(k) !== k && (
                          <code className='text-muted-foreground block text-[11px]'>
                            {k}
                          </code>
                        )}
                      </td>
                      <td className='px-3 py-3 text-sm tabular-nums'>
                        ×{(model.group_ratio?.[k] ?? ratio[k] ?? 1).toFixed(2)}
                      </td>
                      <td className='px-3 py-3'>
                        <button
                          type='button'
                          disabled={k === active}
                          className='bg-card text-foreground hover:border-primary/40 hover:text-primary disabled:text-primary inline-flex min-h-7 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-medium disabled:border-transparent disabled:bg-transparent'
                          onClick={() => setGroup(k)}
                        >
                          {k === active && (
                            <Check className='size-3.5' aria-hidden />
                          )}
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
                <Activity aria-hidden className='text-primary size-4' />
                {t('Live status')}
                <small className='text-muted-foreground text-xs font-normal'>
                  {t('Last 7 days')}
                </small>
              </h2>
              <div className='bg-card overflow-hidden rounded-lg'>
                <ModelDetailsPerformance
                  showAvailabilityBars={showAvailabilityBars}
                  model={model}
                  group={active}
                  weeklyGroup={weeklyGroup}
                  weeklyLoading={ranking.isLoading}
                  weeklyEnd={ranking.data?.data.window_end}
                  weeklyError={ranking.isError}
                  onRetry={() => void ranking.refetch()}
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
                <Boxes aria-hidden className='text-primary size-4' />
                {t('Model series')}
              </h2>
              <ul className='border-border bg-card rounded-lg border py-1'>
                {siblings.map((m) => (
                  <li key={m.model_name}>
                    <button
                      type='button'
                      className='hover:bg-muted/50 flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium'
                      onClick={() => open(m.model_name)}
                    >
                      <span className='catalog-brand grid size-6 place-items-center rounded border'>
                        {getLobeIcon(getPricingModelIcon(m), 16)}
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
        <aside className='min-w-0 space-y-3 lg:sticky lg:top-20'>
          <div className='border-border bg-card overflow-hidden rounded-lg border'>
            <h2 className='bg-muted/50 border-b px-4 py-3 text-sm font-semibold'>
              {t('Model information')}
            </h2>
            <dl className='divide-border divide-y text-[13px]'>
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
                  className='flex items-start justify-between gap-3 px-4 py-2.5'
                >
                  <dt className='text-muted-foreground shrink-0'>{label}</dt>
                  <dd
                    className={`min-w-0 text-right font-medium ${label === t('Model ID') ? 'font-mono text-[12px] break-all' : ''} ${label === t('Compared to official') && activeRatio < 1 ? 'text-success font-mono font-semibold' : ''}`}
                  >
                    {label === t('Status') ? statusBadge : value}
                  </dd>
                </div>
              ))}
              <div className='px-4 py-2.5'>
                <dt className='text-muted-foreground'>
                  {t('Supported endpoint formats')}
                </dt>
                <dd className='mt-1.5 flex flex-wrap gap-1'>
                  {(model.supported_endpoint_types ?? []).map((endpoint) => (
                    <code
                      key={endpoint}
                      className='border-border bg-muted/50 text-foreground rounded-md border px-1.5 py-0.5 font-mono text-[11px]'
                    >
                      {endpoint}
                    </code>
                  ))}
                </dd>
              </div>
            </dl>
            <a
              href={localizedNavigationHref('/keys')}
              className='bg-primary text-primary-foreground hover:bg-primary/90 mx-4 my-3.5 flex min-h-9 items-center justify-center gap-2 rounded-md px-3 text-[13px] font-medium transition-colors'
            >
              <KeyRound className='size-4' aria-hidden /> {t('Create API Key')}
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
            <Code2 className='size-4' aria-hidden /> {t('Code samples')}
          </Button>
        </aside>
      </div>
    </article>
  )
}
