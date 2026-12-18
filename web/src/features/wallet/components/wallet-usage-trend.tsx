import { useQuery } from '@tanstack/react-query'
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
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatCredits } from '@/lib/format'
import { formatUsageTick, usageChartScale } from '@/lib/usage-chart-scale'

export function WalletUsageTrend() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const gradientId = `wallet-usage-${useId().replaceAll(':', '')}`
  const [end] = useState(() => Math.floor(Date.now() / 1000))
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(end * 1000)
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() - 6 + index)
    return date
  })
  const start = Math.floor(days[0].getTime() / 1000)
  const query = useQuery({
    queryKey: ['wallet', 'usage-trend', start, end],
    queryFn: async () => {
      const response = await getUserQuotaDates(
        { start_timestamp: start, end_timestamp: end },
        false
      )
      if (!response.success) throw new Error('Usage data unavailable')
      const values = Array<number>(7).fill(0)
      for (const item of response.data ?? []) {
        if (item.created_at < start || item.created_at > end) continue
        const date = new Date(item.created_at * 1000)
        const index = days.findIndex(
          (day) => day.toDateString() === date.toDateString()
        )
        const quota = Number(item.quota)
        if (index >= 0 && Number.isFinite(quota)) {
          values[index] += Math.max(0, quota)
        }
      }
      return values
    },
    staleTime: 60000,
  })
  const values = query.data ?? []
  const dateFormatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  const data = values.map((quota, index) => ({
    day: index,
    date: dateFormatter.format(days[index]),
    isToday: index === 6,
    quota,
  }))
  const creditsLabel = t('Credits')
  const scale = usageChartScale(Math.max(0, ...values), true)
  let totalLabel = `${formatCredits(values.reduce((sum, value) => sum + value, 0))} ${creditsLabel}`
  if (query.isPending) totalLabel = t('Loading...')
  if (query.isError) totalLabel = t('Unavailable')
  return (
    <div className='wallet-usage-trend'>
      <div className='wallet-usage-trend-head'>
        <span className='inline-flex items-center gap-2'>
          <span
            aria-hidden
            className='size-2 shrink-0 rounded-full'
            style={{ backgroundColor: 'var(--chart-1)' }}
          />
          {t('Last 7 days usage')}
        </span>
        <strong>{totalLabel}</strong>
      </div>
      {query.isSuccess && (
        <>
          <ChartContainer
            className='wallet-usage-chart mt-2 aspect-auto h-[116px] w-full tabular-nums'
            config={{
              quota: {
                label: creditsLabel,
                color: 'var(--chart-1)',
              },
            }}
          >
            <AreaChart
              accessibilityLayer
              aria-label={t('Last 7 days usage')}
              data={data}
              margin={{ top: 9, right: 14, bottom: 1, left: 0 }}
            >
              <defs>
                <linearGradient id={gradientId} x1='0' y1='0' x2='0' y2='1'>
                  <stop
                    offset='0%'
                    stopColor='var(--color-quota)'
                    stopOpacity={0.25}
                  />
                  <stop
                    offset='100%'
                    stopColor='var(--color-quota)'
                    stopOpacity={0.02}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke='var(--wallet-border, var(--border))'
                strokeDasharray='3 4'
              />
              <YAxis
                domain={[0, scale.max]}
                ticks={scale.ticks}
                tickFormatter={formatUsageTick}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                interval={0}
                tickSize={0}
                width={
                  Math.max(
                    ...scale.ticks.map((n) => formatUsageTick(n).length)
                  ) *
                    8 +
                  14
                }
              />
              <XAxis
                dataKey='day'
                ticks={[0, 2, 4, 6]}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                height={24}
                interval={0}
                tickFormatter={(day: number) =>
                  day === 6
                    ? t('Today')
                    : new Intl.DateTimeFormat(locale, {
                        month: '2-digit',
                        day: '2-digit',
                      }).format(days[day])
                }
              />
              <ChartTooltip
                cursor={{
                  stroke: 'var(--color-quota)',
                  strokeDasharray: '3 3',
                }}
                content={
                  <ChartTooltipContent
                    labelFormatter={(_label, payload) =>
                      payload[0]?.payload.date
                    }
                    formatter={(value) => (
                      <strong className='text-foreground font-mono tabular-nums'>
                        {formatCredits(Number(value))} {creditsLabel}
                      </strong>
                    )}
                  />
                }
              />
              <Area
                dataKey='quota'
                type='monotone'
                stroke='var(--color-quota)'
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                dot={false}
                activeDot={{ r: 4, stroke: 'none', fill: 'var(--color-quota)' }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ChartContainer>
          <ul className='sr-only' aria-label={t('Last 7 days usage')}>
            {data.map((item) => (
              <li key={item.day}>
                {item.isToday ? t('Today') : item.date}:{' '}
                {formatCredits(item.quota)} {creditsLabel}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
