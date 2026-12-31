import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  Activity,
  ArrowRight,
  CircleAlert,
  RadioTower,
  Server,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { formatMonitorBalance } from '@/features/channel-monitor/monitor-balance'
import { getDashboardPerfMetricsSummary } from '@/features/performance-metrics/api'
import { toIntlLocale } from '@/i18n/languages'

import { AttentionList } from './operations-health'
import { getMonitor } from './upstream-data'
import { useOperationsHealth } from './use-operations-health'

const operationalPages = [
  {
    to: '/admin/upstream-monitor',
    title: 'Upstream monitor',
    description:
      'Review channel availability, response times, and recent failures.',
    icon: Activity,
  },
  {
    to: '/admin/account-ops',
    title: 'Account operations',
    description: 'Configure notification channels and balance alerts.',
    icon: Server,
  },
  {
    to: '/admin/channel-operations',
    title: 'Operations center',
    description: 'Open the channel inventory and configuration workspace.',
    icon: RadioTower,
  },
] as const

export function OperationsOverview() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const channelQuery = useOperationsHealth()
  const balances = useQuery({
    queryKey: ['operations-overview', 'balances'],
    queryFn: () => getMonitor(true),
    refetchInterval: 30000,
  })
  const readings =
    balances.data?.accounts.flatMap(
      ({ id, name, kind, amount, unlimited, unit }) =>
        kind && amount != null && !unlimited ? [{ id, name, amount, unit }] : []
    ) ?? []

  const performanceQuery = useQuery({
    queryKey: ['operations-overview', 'performance'],
    queryFn: () => getDashboardPerfMetricsSummary(24),
    refetchInterval: 30_000,
  })
  const summary = channelQuery.data?.data?.summary
  const models = performanceQuery.data?.data?.models ?? []
  const requestCount = models.reduce(
    (total, model) => total + (model.request_count ?? 0),
    0
  )

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {t('Operations overview')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'Live operations data from existing channel monitoring and request performance records.'
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>
        <Button
          variant='outline'
          size='sm'
          render={<Link to='/admin/account-ops' search={{ section: 'alerts' }} />}
        >
          {t('Alert center')}
        </Button>
        <Button
          variant='outline'
          size='sm'
          render={<Link to='/admin/account-ops' search={{ section: 'automation' }} />}
        >
          {t('Operations automation')}
        </Button>
        <Button
          variant='outline'
          size='sm'
          render={<Link to='/admin/account-ops' />}
        >
          {t('Account operations')}
        </Button>
        <Button
          variant='outline'
          size='sm'
          disabled={
            channelQuery.isFetching ||
            performanceQuery.isFetching ||
            balances.isFetching
          }
          onClick={() =>
            void Promise.all([
              channelQuery.refetch(),
              performanceQuery.refetch(),
              balances.refetch(),
            ])
          }
        >
          {t('Refresh')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='space-y-5'>
          <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
            <MetricCard
              title={t('Enabled channels')}
              value={summary?.enabled_count}
              icon={RadioTower}
              loading={channelQuery.isPending}
            />
            <MetricCard
              title={t('24-hour success rate')}
              value={
                summary?.total_count
                  ? `${summary.success_rate.toFixed(1)}%`
                  : undefined
              }
              icon={Activity}
              loading={channelQuery.isPending}
            />
            <MetricCard
              title={t('Channels needing attention')}
              value={
                summary
                  ? channelQuery.data?.data?.failed_channels?.length
                  : undefined
              }
              icon={CircleAlert}
              loading={channelQuery.isPending}
            />
            <MetricCard
              title={t('Requests in the selected period')}
              value={
                !performanceQuery.data?.data
                  ? undefined
                  : requestCount.toLocaleString(locale)
              }
              icon={Server}
              loading={performanceQuery.isPending}
            />
          </div>

          {(channelQuery.isError || performanceQuery.isError) && (
            <Card className='border-destructive/40'>
              <CardContent className='text-muted-foreground pt-4 text-sm'>
                {t(
                  'Some operations data could not be loaded. Check the relevant monitoring permissions and try again.'
                )}
              </CardContent>
            </Card>
          )}

          <section className='bg-card space-y-3 rounded-lg border p-4'>
            <h3 className='text-sm font-semibold'>{t('Balance')}</h3>
            <div className='grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-3'>
              {readings.map(({ id, name, amount, unit }) => {
                const fullAmount = formatMonitorBalance(
                  amount,
                  unit,
                  locale,
                  false
                )
                return (
                  <div
                    key={id}
                    className='bg-muted/40 flex min-w-0 items-center justify-between gap-3 rounded-md px-3 py-2'
                  >
                    <span
                      className='text-muted-foreground truncate'
                      title={name}
                    >
                      {name}
                    </span>
                    <span
                      className={`shrink-0 font-medium tabular-nums ${amount <= 0 ? 'text-destructive' : ''}`}
                      title={fullAmount}
                    >
                      {formatMonitorBalance(amount, unit, locale)}
                    </span>
                  </div>
                )
              })}
              {!readings.length && balances.isPending && t('Loading...')}
              {!readings.length && balances.isError && t('Failed to load')}
              {!readings.length && balances.isSuccess && t('No data yet')}
            </div>
          </section>
          <AttentionList
            rows={channelQuery.data?.data?.failed_channels ?? []}
            loading={channelQuery.isPending}
            failed={channelQuery.isError}
            limit={5}
          />
          <section className='space-y-3'>
            <div className='flex items-center justify-between gap-2'>
              <h3 className='text-base font-semibold'>
                {t('Operations workspaces')}
              </h3>
              <Badge variant='outline'>
                {t('Auto-refresh every 30 seconds')}
              </Badge>
            </div>
            <div className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'>
              {operationalPages.map((page) => {
                const Icon = page.icon
                return (
                  <Card key={page.to} className='justify-between'>
                    <CardHeader>
                      <div className='flex items-center gap-2'>
                        <Icon
                          className='bg-primary/8 text-primary size-9 shrink-0 rounded-lg p-2'
                          aria-hidden='true'
                        />
                        <CardTitle>{t(page.title)}</CardTitle>
                      </div>
                      <CardDescription>{t(page.description)}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button
                        variant='outline'
                        size='sm'
                        render={<Link to={page.to} />}
                      >
                        {t('Open workspace')}
                        <ArrowRight data-icon='inline-end' />
                      </Button>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </section>
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

function MetricCard(props: {
  title: string
  value?: string | number
  icon: LucideIcon
  loading: boolean
}) {
  const Icon = props.icon
  return (
    <Card>
      <CardHeader className='pb-2'>
        <div className='flex items-center justify-between gap-2'>
          <CardDescription>{props.title}</CardDescription>
          <Icon
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        </div>
        <CardTitle className='text-2xl tabular-nums'>
          {props.loading ? '…' : (props.value ?? '—')}
        </CardTitle>
      </CardHeader>
    </Card>
  )
}
