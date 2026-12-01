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
import { useTranslation } from 'react-i18next'
import { Cell, Pie, PieChart } from 'recharts'

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { formatCredits, formatNumber } from '@/lib/format'

import { UsageTrend, type TrendPoint } from './usage-trend'

const dashboardColors = [
  '#629df0',
  '#f58a74',
  '#40bbaa',
  '#edbb59',
  '#8b9ed1',
  '#e88cad',
  '#50b9d1',
]

// Consume the existing aggregation output, preserving top-N and Other grouping.
export function AnalyticsChart({
  spec,
  kind,
}: {
  spec: unknown
  kind:
    | 'credits-bar'
    | 'credits-area'
    | 'requests-area'
    | 'requests-pie'
    | 'requests-rank'
    | 'user-rank'
    | 'user-area'
}) {
  const { t } = useTranslation()
  const sources = (spec as { data?: { values?: Record<string, unknown>[] }[] })
    ?.data
  const values = sources?.flatMap((s) => s.values ?? []) ?? []
  const user = kind.startsWith('user')
  const dimension = user ? 'User' : 'Model'
  const metric = kind.startsWith('requests') ? 'Count' : 'rawQuota'
  const format = metric === 'Count' ? formatNumber : formatCredits
  const names = [...new Set(values.map((v) => String(v[dimension] ?? '')))]
  const totals = names.map((name, i) => ({
    name,
    value: values
      .filter((v) => v[dimension] === name)
      .reduce((n, v) => n + (Number(v[metric]) || 0), 0),
    color: dashboardColors[i % dashboardColors.length],
  }))
  if (!values.length) {
    return (
      <div className='text-muted-foreground grid min-h-48 place-items-center text-sm'>
        {t('No data available')}
      </div>
    )
  }
  if (kind.endsWith('rank')) {
    return (
      <div className='space-y-3 p-2'>
        {totals
          .sort((a, b) => b.value - a.value)
          .map((s, i) => (
            <div key={s.name} className='flex items-center gap-3'>
              <span className='text-muted-foreground w-6 shrink-0 text-xs'>
                {String(i + 1).padStart(2, '0')}
              </span>
              <div className='min-w-0 flex-1'>
                <div className='flex justify-between gap-3 text-sm'>
                  <span className='truncate'>{s.name}</span>
                  <strong className='shrink-0 tabular-nums'>
                    {format(s.value)}
                  </strong>
                </div>
                <div className='bg-muted mt-1.5 h-2 rounded-xs'>
                  <div
                    className='h-full rounded-xs'
                    style={{
                      width:
                        (s.value /
                          (Math.max(...totals.map((x) => x.value)) || 1)) *
                          100 +
                        '%',
                      background: s.color,
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
      </div>
    )
  }
  if (kind.endsWith('pie')) {
    return (
      <div className='grid gap-4 md:grid-cols-2'>
        <ChartContainer
          config={Object.fromEntries(
            totals.map((s, i) => ['m' + i, { label: s.name, color: s.color }])
          )}
          className='mx-auto aspect-auto h-64 w-full'
        >
          <PieChart>
            <ChartTooltip
              content={<ChartTooltipContent nameKey='name' hideLabel />}
            />
            <Pie
              data={totals}
              dataKey='value'
              nameKey='name'
              innerRadius={62}
              outerRadius={96}
              paddingAngle={2}
              isAnimationActive={false}
            >
              {totals.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div className='max-h-64 space-y-3 overflow-y-auto py-4'>
          {totals.map((s) => (
            <div key={s.name} className='flex items-center gap-2 text-xs'>
              <span
                className='size-2 shrink-0 rounded-xs'
                style={{ background: s.color }}
              />
              <span className='min-w-0 flex-1 truncate'>{s.name}</span>
              <strong>{format(s.value)}</strong>
            </div>
          ))}
        </div>
      </div>
    )
  }
  const points = new Map<string, TrendPoint>()
  for (const v of values) {
    const date = String(v.Time ?? '')
    const point = points.get(date) ?? { date }
    point[`m${names.indexOf(String(v[dimension] ?? ''))}`] =
      Number(v[metric]) || 0
    points.set(date, point)
  }
  const series = names.map((name, i) => ({
    key: `m${i}`,
    name,
    color: dashboardColors[i % dashboardColors.length],
  }))
  const data = [...points.values()].map(
    (p) =>
      Object.fromEntries([
        ['date', p.date],
        ...series.map((s) => [s.key, p[s.key] ?? 0]),
      ]) as TrendPoint
  )
  return (
    <UsageTrend
      data={data}
      series={series}
      type={kind.endsWith('bar') ? 'bar' : 'area'}
      height={290}
      formatValue={format}
    />
  )
}
