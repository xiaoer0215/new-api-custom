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
import { Area, Bar, CartesianGrid, ComposedChart, XAxis, YAxis } from 'recharts'

import { Button } from '@/components/ui/button'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { formatNumber } from '@/lib/format'

export type TrendSeries = { key: string; name: string; color: string }
export type TrendPoint = { date: string; [key: string]: number | string }

export function UsageTrend({
  data,
  series,
  type = 'area',
  formatValue = formatNumber,
  height = 240,
  legend = true,
  allowDecimals = true,
  fitDates = false,
  rightAxisKey,
}: {
  data: TrendPoint[]
  series: TrendSeries[]
  type?: 'bar' | 'area' | 'line'
  formatValue?: (value: number, key?: string, point?: TrendPoint) => string
  height?: number
  legend?: boolean
  allowDecimals?: boolean
  fitDates?: boolean
  rightAxisKey?: string
}) {
  const { t } = useTranslation()
  const id = useId().replaceAll(':', '')
  const [selected, setSelected] = useState('')
  const angledDates =
    data.length > 10 || data.some((point) => point.date.length > 8)
  const visible =
    selected && series.some((s) => s.key === selected)
      ? series.filter((s) => s.key === selected)
      : series
  const rightSeries = visible.find((s) => s.key === rightAxisKey)
  if (!data.length || !series.length) {
    return (
      <div className='text-muted-foreground grid min-h-48 place-items-center text-sm'>
        {t('No data available')}
      </div>
    )
  }
  return (
    <div className='min-w-0'>
      <div
        className={
          fitDates ? 'min-w-0' : '[scrollbar-width:thin] overflow-x-auto'
        }
      >
        <ChartContainer
          config={Object.fromEntries(
            series.map((s) => [s.key, { label: s.name, color: s.color }])
          )}
          className='aspect-auto w-full'
          style={{
            height,
            minWidth: fitDates
              ? 0
              : Math.max(280, data.length * (angledDates ? 45 : 34)),
          }}
        >
          <ComposedChart
            data={data}
            margin={{ left: 0, right: 18, top: 12, bottom: 0 }}
            barCategoryGap='11%'
            barGap={0}
          >
            <defs>
              {visible.map((s) => (
                <linearGradient
                  key={s.key}
                  id={id + s.key}
                  x1='0'
                  y1='0'
                  x2='0'
                  y2='1'
                >
                  <stop stopColor={s.color} stopOpacity={0.11} />
                  <stop offset='1' stopColor={s.color} stopOpacity={0.01} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid
              vertical={false}
              stroke='var(--border)'
              strokeOpacity={0.75}
              strokeDasharray='3 4'
            />
            <XAxis
              dataKey='date'
              interval={fitDates ? 'preserveStartEnd' : 0}
              minTickGap={12}
              angle={angledDates && !fitDates ? -45 : 0}
              textAnchor={angledDates && !fitDates ? 'end' : 'middle'}
              height={angledDates && !fitDates ? 76 : 32}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11 }}
            />
            <YAxis
              allowDecimals={allowDecimals}
              width={48}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11 }}
              tickFormatter={(v) => {
                if (Math.abs(v) >= 1000000) {
                  return `${(v / 1000000).toFixed(1)}M`
                }
                if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1)}K`
                return formatNumber(v)
              }}
            />
            {rightSeries && (
              <YAxis
                yAxisId='right'
                orientation='right'
                allowDecimals={false}
                domain={[0, (max: number) => Math.max(2, max + 1)]}
                width={38}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: rightSeries.color }}
                tickFormatter={(v) => formatNumber(v)}
              />
            )}
            <ChartTooltip
              content={
                <ChartTooltipContent
                  className='max-w-[85vw] min-w-40'
                  labelFormatter={(_, items) => items?.[0]?.payload?.date}
                  formatter={(v, n, item) => (
                    <div className='flex w-full items-center gap-2'>
                      <span
                        className='size-2 shrink-0 rounded-xs'
                        style={{ background: item.color }}
                      />
                      <span className='min-w-0 flex-1 truncate'>
                        {series.find((s) => s.key === item.dataKey)?.name || n}
                      </span>
                      <strong className='shrink-0 tabular-nums'>
                        {formatValue(
                          Number(v),
                          String(item.dataKey),
                          item.payload
                        )}
                      </strong>
                    </div>
                  )}
                />
              }
            />
            {visible.map((s) =>
              type === 'bar' ? (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  fill={s.color}
                  stackId='usage'
                  radius={[1, 1, 0, 0]}
                  isAnimationActive={false}
                />
              ) : (
                <Area
                  key={s.key}
                  yAxisId={s.key === rightAxisKey ? 'right' : 0}
                  dataKey={s.key}
                  type='monotone'
                  stroke={s.color}
                  strokeWidth={2}
                  fill={type === 'area' ? `url(#${id}${s.key})` : 'none'}
                  dot={data.length <= 7 ? { r: 2, fill: 'var(--card)' } : false}
                  isAnimationActive={false}
                />
              )
            )}
          </ComposedChart>
        </ChartContainer>
      </div>
      {legend && (
        <div className='mt-2 flex flex-wrap justify-center gap-1'>
          {series.map((s) => (
            <Button
              key={s.key}
              variant='ghost'
              size='xs'
              aria-pressed={!selected || s.key === selected}
              onClick={() => setSelected(selected === s.key ? '' : s.key)}
            >
              <span
                className='size-2 rounded-xs'
                style={{ background: s.color }}
              />
              {s.name}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
