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
import { Link } from '@tanstack/react-router'
import { Activity, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Area, CartesianGrid, ComposedChart, XAxis, YAxis } from 'recharts'

import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useOverviewUsage } from '@/features/dashboard/hooks/use-overview-data'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import {
  getCurrencyDisplay,
  formatBillingCurrencyFromQuota,
} from '@/lib/currency'
import { formatCredits, formatNumber } from '@/lib/format'
import type { AuthUser } from '@/stores/auth-store'

import { UsageTrend } from '../ui/usage-trend'

export function SummaryCards({ user }: { user: AuthUser | null }) {
  const { t, i18n } = useTranslation()
  useStatus()
  const [days, setDays] = useState('7')
  const [metric, setMetric] = useState('all')
  const query = useOverviewUsage(user?.id, Number(days))
  const data = useMemo(() => {
    if (!query.data) return []
    const { start, rows } = query.data
    const points = Array.from({ length: Number(days) }, (_, i) => {
      const d = new Date(start * 1000)
      d.setDate(d.getDate() + i)
      return {
        date: d.toLocaleDateString(toIntlLocale(i18n.language), {
          month: '2-digit',
          day: '2-digit',
        }),
        timestamp: d.getTime() / 1000,
        credits: 0,
        requests: 0,
        tokens: 0,
      }
    })
    for (const row of rows) {
      const day = new Date(row.created_at * 1000)
      day.setHours(0, 0, 0, 0)
      const point = points.find((p) => p.timestamp === day.getTime() / 1000)
      if (point) {
        point.credits += Number(row.quota) || 0
        point.requests += Number(row.count) || 0
        point.tokens += Number(row.token_used) || 0
      }
    }
    return points
  }, [query.data, days, i18n.language])
  const totals = data.reduce(
    (s, p) => ({
      credits: s.credits + p.credits,
      requests: s.requests + p.requests,
      tokens: s.tokens + p.tokens,
    }),
    { credits: 0, requests: 0, tokens: 0 }
  )
  const recent = (query.data?.rows ?? [])
    .filter((r) => r.created_at >= (query.data?.end ?? 0) - 86400)
    .reduce((n, r) => n + (Number(r.quota) || 0), 0)
  const series = [
    { key: 'credits', name: 'Credits', color: '#287df0' },
    { key: 'requests', name: t('Requests'), color: '#0caa9a' },
    { key: 'tokens', name: t('Token usage'), color: '#ec8252' },
  ]
  const remain = Number(user?.quota) || 0
  const usd = (v: number) =>
    `$${(v / getCurrencyDisplay().config.quotaPerUnit).toLocaleString(
      toIntlLocale(i18n.language),
      {
        maximumFractionDigits:
          v > 0 && v / getCurrencyDisplay().config.quotaPerUnit < 0.01 ? 6 : 2,
      }
    )}`
  const money = (v: number) => `≈ ${formatBillingCurrencyFromQuota(v)}`
  const loading = query.isLoading
  let runway = t('No recent usage')
  if (recent > 0) {
    runway = t('About {{days}} days', {
      days: Math.min(999, Math.floor(remain / recent)),
    })
  }
  if (query.isError || loading) runway = '—'
  const number = (v: number, kind = 'credits') =>
    kind === 'requests' ? formatNumber(v) : formatCredits(v)
  return (
    <div className='grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_340px]'>
      <Card className='order-2 min-w-0 gap-4 rounded-md shadow-none sm:order-1'>
        <CardHeader className='flex flex-wrap items-start justify-between gap-3'>
          <div>
            <CardTitle
              role='heading'
              aria-level={3}
              className='flex items-center gap-2 text-base'
            >
              <Activity className='text-muted-foreground size-4' />
              {t('Usage at a glance')}
            </CardTitle>
            <p className='text-muted-foreground mt-1 text-xs'>
              {t('Your Credits, requests and token usage.')}
            </p>
          </div>
          <Tabs value={days} onValueChange={setDays}>
            <TabsList aria-label={t('Time range')}>
              <TabsTrigger value='7'>{t('Last 7 days')}</TabsTrigger>
              <TabsTrigger value='30'>{t('Last 30 days')}</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className='min-w-0'>
          <div className='grid grid-cols-3 gap-2 sm:gap-4'>
            {[
              ['Credits', totals.credits, 'credits'],
              [t('Requests'), totals.requests, 'requests'],
              [t('Token usage'), totals.tokens, 'tokens'],
            ].map(([label, v, k]) => (
              <div
                key={label}
                className='min-w-0 not-first:border-l not-first:pl-3'
              >
                <div className='text-muted-foreground text-xs'>{label}</div>
                {loading ? (
                  <Skeleton className='mt-2 h-6 w-16' />
                ) : (
                  <div className='mt-2 text-lg font-semibold tabular-nums sm:text-2xl'>
                    {query.isError ? '—' : number(Number(v), String(k))}
                  </div>
                )}
                {k === 'credits' && !query.isError && !loading && (
                  <p className='mt-1 text-xs text-blue-600 dark:text-blue-300'>
                    {money(Number(v))}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className='mt-6 flex flex-wrap items-center justify-between gap-2'>
            <div className='flex flex-wrap items-baseline gap-2'>
              <strong className='text-sm'>{t('Usage trend')}</strong>
              <span className='text-muted-foreground text-[11px]'>
                {metric === 'all'
                  ? t('Left: Credits / Tokens · Right: requests')
                  : series.find((s) => s.key === metric)?.name}
              </span>
            </div>
            <div
              role='group'
              aria-label={t('Trend metric')}
              className='grid w-full grid-cols-2 gap-1 sm:flex sm:w-auto'
            >
              {[
                { key: 'all', name: t('All'), color: '#64748b' },
                ...series,
              ].map((s) => (
                <Button
                  key={s.key}
                  size='xs'
                  variant='outline'
                  aria-pressed={metric === s.key}
                  style={{
                    borderColor: metric === s.key ? s.color : undefined,
                  }}
                  className='bg-card aria-pressed:bg-muted rounded-sm'
                  onClick={() => setMetric(s.key)}
                >
                  <span
                    className='size-2 rounded-xs'
                    style={{ background: s.color }}
                  />
                  {s.name}
                </Button>
              ))}
            </div>
          </div>
          {query.isError ? (
            <div className='grid h-52 place-items-center text-sm'>
              <Button variant='outline' onClick={() => query.refetch()}>
                {t('Failed to load usage. Retry')}
              </Button>
            </div>
          ) : (
            <UsageTrend
              data={data}
              series={series.filter(
                (s) => metric === 'all' || metric === s.key
              )}
              legend={false}
              fitDates
              rightAxisKey={metric === 'all' ? 'requests' : undefined}
              height={230}
              allowDecimals={false}
              formatValue={(v, key) =>
                `${number(v, key)} ${key === 'tokens' ? 'Tokens' : (series.find((s) => s.key === key)?.name ?? '')}`
              }
            />
          )}
          <dl className='bg-muted mt-3 grid grid-cols-1 divide-y rounded-sm px-3 sm:grid-cols-4 sm:divide-x sm:divide-y-0 sm:px-0'>
            {[
              [
                t('Daily average'),
                query.isError || loading
                  ? '—'
                  : formatCredits(totals.credits / Number(days)),
              ],
              [
                t('Last 24h usage'),
                query.isError || loading ? '—' : formatCredits(recent),
              ],
              [
                t('Total consumed'),
                formatCredits(Number(user?.used_quota) || 0),
              ],
              [
                t('Total requests'),
                formatNumber(Number(user?.request_count) || 0),
              ],
            ].map(([l, v]) => (
              <div
                key={l}
                className='flex items-baseline justify-between gap-3 py-2.5 sm:block sm:px-3'
              >
                <dt className='text-muted-foreground text-xs'>{l}</dt>
                <dd className='shrink-0 text-sm font-semibold tabular-nums sm:mt-1'>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card className='order-1 gap-3 rounded-md shadow-none sm:order-2'>
        <CardHeader>
          <CardTitle className='flex items-center gap-2 text-sm'>
            <Wallet className='size-4 text-[#df735d]' />
            {t('Available Credits')}
          </CardTitle>
        </CardHeader>
        <CardContent className='flex min-w-0 grow flex-col'>
          <div className='text-4xl font-semibold tracking-tight tabular-nums'>
            {formatCredits(remain)}
          </div>
          <p className='mt-2 text-xs text-blue-600 dark:text-blue-300'>
            {money(remain)}
          </p>
          <div className='mt-3 flex justify-between gap-3 text-sm'>
            <span className='text-muted-foreground'>{t('Runway')}</span>
            <strong>{runway}</strong>
          </div>
          <div className='my-3 grid grid-cols-2 gap-4 border-y py-3'>
            {[
              [t('Last 24h usage'), recent],
              [t('Total consumed'), Number(user?.used_quota) || 0],
            ].map(([l, v]) => (
              <div key={l}>
                <div className='text-muted-foreground text-xs'>{l}</div>
                <strong className='mt-1 block text-sm tabular-nums'>
                  {(query.isError || loading) && l === t('Last 24h usage')
                    ? '—'
                    : formatCredits(Number(v))}
                </strong>
                <span className='text-muted-foreground text-xs'>
                  {(query.isError || loading) && l === t('Last 24h usage')
                    ? '—'
                    : money(Number(v))}
                </span>
              </div>
            ))}
          </div>
          <div className='text-muted-foreground flex justify-between text-xs'>
            <span>{t('Recent usage · Estimated USD')}</span>
            <span>{t('Last 7 days')}</span>
          </div>
          <div className='relative my-3 min-h-28 flex-1'>
            {query.isError || loading ? (
              <div className='text-muted-foreground grid h-full place-items-center text-xs'>
                {t(loading ? 'Loading' : 'Failed to load')}
              </div>
            ) : (
              <ChartContainer
                config={{ credits: { label: 'Credits', color: '#ed8068' } }}
                className='absolute inset-0 aspect-auto h-full w-full'
              >
                <ComposedChart
                  data={data.slice(-7)}
                  margin={{ left: 0, right: 12, top: 10, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id='dashboard-wallet-fill'
                      x1='0'
                      y1='0'
                      x2='0'
                      y2='1'
                    >
                      <stop stopColor='#ed8068' stopOpacity={0.18} />
                      <stop offset='1' stopColor='#ed8068' stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke='var(--border)' strokeOpacity={0.7} />
                  <XAxis
                    dataKey='date'
                    interval={0}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 9 }}
                    height={20}
                  />
                  <YAxis
                    width={62}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 10 }}
                    tickCount={4}
                    tickFormatter={usd}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        formatter={(v) => (
                          <strong>
                            {formatCredits(Number(v))} Credits ·{' '}
                            {money(Number(v))}
                          </strong>
                        )}
                      />
                    }
                  />
                  <Area
                    dataKey='credits'
                    type='monotone'
                    stroke='#ed8068'
                    strokeWidth={1.8}
                    fill='url(#dashboard-wallet-fill)'
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ChartContainer>
            )}
          </div>
          <Button
            className='w-full rounded-sm bg-blue-600 text-white hover:bg-blue-700'
            render={<Link to='/wallet' />}
          >
            {t('Wallet')}
          </Button>
          <p className='text-muted-foreground mt-2 text-center text-[11px]'>
            {t('Estimate based on recent usage.')}
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
