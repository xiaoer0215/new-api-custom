import { Check } from 'lucide-react'
import { Fragment, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Card } from '@/components/ui/card'

import { Segments } from './controls'
import { useMarginFormat } from './format'
import { costSource, series, type Report } from './ledger'
import type { ChangeSearch, MarginSearch } from './search'

type ChartProps = {
  data: Report
  search: MarginSearch
  change: ChangeSearch
}

const lineColors = ['#3770ed', '#e18a25', '#8956e6']
const sources = ['bill', 'delta', 'estimate', 'batch', 'unknown'] as const
const sourceColors = ['#3468eb', '#149a85', '#e19a23', '#8254e9', '#96a6bd']
const splitColors = ['var(--purple-bar)', '#387ce6']

function trendPoints(data: Report) {
  const bins = series(data)
  const metrics = [0, 1, 2].filter((index) =>
    bins.some((bin) => bin.hasCalls && bin.amounts[index] !== null)
  )
  const peak = Math.max(
    0,
    ...bins.flatMap((bin) => metrics.map((index) => bin.amounts[index] ?? 0))
  )
  // Keep the four steps readable for both micro-dollar API calls and large totals.
  const scale = peak > 0 ? 10 ** Math.floor(Math.log10(peak / 4)) : 1
  const step = ([1, 2, 2.5, 5].find((v) => v * scale * 4 >= peak) ?? 10) * scale
  const points = bins.map((bin, index) => ({
    ...bin,
    x: (index * 600) / (bins.length - 1),
    y: metrics.map((index) => {
      const amount = bin.amounts[index]
      return amount === null ? null : 120 - (amount / step) * 30
    }),
  }))

  // Each reconciled run gets its own line and fill. Never bridge missing costs.
  const paths = metrics.map((index, metric) => {
    const color = lineColors[index]
    let line = ''
    let fill = ''
    let start = 0
    for (const [i, point] of points.entries()) {
      if (point.y[metric] === null) continue
      const previous = points[i - 1]
      if (!previous || previous.y[metric] === null) {
        start = point.x
        const move = `M${point.x} ${point.y[metric]}`
        line += move
        fill += move
      } else {
        const mid = (point.x + previous.x) / 2
        const curve = `C${mid} ${previous.y[metric]} ${mid} ${point.y[metric]} ${point.x} ${point.y[metric]}`
        line += curve
        fill += curve
      }
      if (!points[i + 1] || points[i + 1].y[metric] === null) {
        fill += `L${point.x} 120L${start} 120Z`
      }
    }
    return { color, line, fill }
  })
  return { points, paths, step, metrics }
}

function Trend({ data }: { data: Report }) {
  const { t } = useTranslation()
  const { locale, money, date, metricLabels } = useMarginFormat()
  const gradient = useId()
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const [focused, setFocused] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  const { points, paths, step, metrics } = useMemo(
    () => trendPoints(data),
    [data]
  )
  const labels = metrics.map((index) => metricLabels[index])
  const hourly = data.span.days === 1
  const dates = points.map((point, index) =>
    hourly ? `${String(index * 2).padStart(2, '0')}:00` : date(point.at)
  )
  const last = points.length - 1
  const ticks = hourly
    ? [0, 3, 6, 9, last]
    : Array.from({ length: 6 }, (_, i) => Math.round((i * last) / 5))
  const axis = new Intl.NumberFormat(locale, {
    maximumSignificantDigits: 3,
    notation: step >= 1000 ? 'compact' : 'standard',
  })
  const amounts = [4, 3, 2, 1, 0].map((k) => `$${axis.format(k * step)}`)
  const pending = t('Pending reconciliation')
  function pointValues(point: (typeof points)[number]) {
    return metrics.flatMap((metric) => {
      const amount = point.amounts[metric]
      if (amount === null) return []
      return [{ label: metricLabels[metric], value: money(amount) }]
    })
  }
  return (
    <Card className='min-w-0 gap-0 py-0'>
      <div className='flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-5'>
        <h2 className='font-semibold'>{t('Spend and cost trends')}</h2>
        <div className='quiet flex flex-wrap items-center gap-x-[13px] gap-y-1 text-xs'>
          {labels.map((label, i) => (
            <span className='flex items-center gap-1.5' key={label}>
              <i
                className='h-0.5 w-4 rounded-sm'
                style={{ background: paths[i].color }}
              />
              {label}
            </span>
          ))}
          {points.some((point) => point.pending) && (
            <span className='text-[var(--gold)]'>{pending}</span>
          )}
        </div>
      </div>
      {data.entries.length === 0 ? (
        <div className='quiet flex min-h-[160px] flex-1 items-center justify-center px-4 text-sm'>
          {t('No records in this period.')}
        </div>
      ) : (
        <div
          className='relative isolate mt-5 mr-6 mb-4 h-[125px] text-[11px] min-[720px]:h-[145px] min-[1061px]:h-[150px]'
          style={{
            marginLeft: `max(56px, ${Math.max(...amounts.map((v) => v.length)) + 3}ch)`,
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setActive(null)
          }}
        >
          {amounts.map((amount, i) => (
            <div
              key={amount}
              className='quiet pointer-events-none absolute w-full border-t border-dashed'
              style={{ top: `${i * 20}%` }}
            >
              <span className='absolute top-0 right-full mr-2 -translate-y-1/2 whitespace-nowrap'>
                {amount}
              </span>
            </div>
          ))}
          <svg
            aria-hidden
            viewBox='0 0 600 150'
            preserveAspectRatio='none'
            className='pointer-events-none absolute inset-0 size-full overflow-visible'
          >
            <defs>
              <linearGradient id={gradient} x1='0' x2='0' y1='0' y2='1'>
                <stop stopColor={lineColors[0]} stopOpacity='.16' />
                <stop offset='1' stopColor={lineColors[0]} stopOpacity='.01' />
              </linearGradient>
            </defs>
            <path d={paths[0].fill} fill={`url(#${gradient})`} />
            {paths.map(({ line, color }) => (
              <path
                key={color}
                d={line}
                fill='none'
                vectorEffect='non-scaling-stroke'
                stroke={color}
                strokeWidth='2.4'
              />
            ))}
          </svg>
          {points.map((point, i) => {
            const left = `${point.x / 6}%`
            const values = pointValues(point)
            const summary = values.map(
              ({ label, value }) => `${label} ${value}`
            )
            if (point.pending) summary.push(pending)
            return (
              <Fragment key={point.at}>
                {(last <= 6 || ticks.includes(i)) && (
                  <span
                    className={`quiet absolute bottom-0 -translate-x-1/2 whitespace-nowrap ${last === 6 && i % 2 ? 'hidden sm:inline' : ''}`}
                    style={{ left }}
                  >
                    {dates[i]}
                  </span>
                )}
                {paths.map(({ color }, k) => {
                  const y = point.y[k]
                  if (y === null) return null
                  const isolated =
                    points[i - 1]?.y[k] == null && points[i + 1]?.y[k] == null
                  if (last !== 6 && active !== i && !isolated) return null
                  return (
                    <i
                      key={color}
                      className='bg-card pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2'
                      style={{
                        left,
                        top: `${y / 1.5}%`,
                        borderColor: color,
                      }}
                    />
                  )
                })}
                <button
                  type='button'
                  ref={(node) => {
                    buttons.current[i] = node
                  }}
                  tabIndex={focused === i ? 0 : -1}
                  aria-label={`${dates[i]} ${summary.join(' ')}`}
                  aria-keyshortcuts='ArrowLeft ArrowRight Home End Escape'
                  className='absolute top-0 h-4/5 border-x border-dashed border-transparent hover:border-[var(--blue)] hover:bg-blue-500/5 focus-visible:border-[var(--blue)] focus-visible:bg-blue-500/10 focus-visible:outline-none'
                  style={{
                    left: `${Math.max(0, ((i - 0.5) / last) * 100)}%`,
                    width: `${(i === 0 || i === last ? 50 : 100) / last}%`,
                  }}
                  onPointerEnter={(event) => {
                    if (event.pointerType === 'mouse') setActive(i)
                  }}
                  onClick={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  onFocus={() => {
                    setActive(i)
                    setFocused(i)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      setActive(null)
                      return
                    }
                    const shortcuts: Record<string, number> = {
                      ArrowLeft: i - 1,
                      ArrowRight: i + 1,
                      Home: 0,
                      End: last,
                    }
                    const destination = shortcuts[event.key]
                    if (destination === undefined) return
                    event.preventDefault()
                    buttons.current[destination]?.focus()
                  }}
                />
              </Fragment>
            )
          })}
          {active !== null && points[active] && (
            <div
              role='tooltip'
              className='bg-card pointer-events-none absolute top-1 z-10 max-w-full min-w-32 rounded-md border p-2.5 text-xs shadow-md'
              style={active < points.length / 2 ? { right: 0 } : { left: 0 }}
            >
              <b>{dates[active]}</b>
              {pointValues(points[active]).map(({ label, value }) => (
                <div
                  key={label}
                  className='flex flex-wrap justify-between gap-x-2'
                >
                  <span>{label}</span>
                  <span className='wrap-anywhere'>{value}</span>
                </div>
              ))}
              {points[active].pending && (
                <div className='text-[var(--gold)]'>{pending}</div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function Breakdown({ data, search, change }: ChartProps) {
  const { t } = useTranslation()
  const { money, percent, locale } = useMarginFormat()
  const bySource = search.pane === 'source'
  const { counts, split } = useMemo(() => {
    const counts = { bill: 0, delta: 0, estimate: 0, batch: 0, unknown: 0 }
    for (const row of data.entries) counts[costSource(row)]++
    const split = { first: 0, repeat: 0 }
    if (data.summary.commission === null) return { counts, split }
    for (const row of data.ready.length ? data.ready : data.entries) {
      for (const portion of row.portions) {
        if (portion.kind !== 'direct') split[portion.kind] += portion.commission
      }
    }
    return { counts, split }
  }, [data])
  const sourceNames = [
    t('Itemized bill'),
    t('Usage delta'),
    t('Price estimate'),
    t('Batch cost'),
    t('Pending reconciliation'),
  ]
  const splitNames = [t('Initial allocation'), t('Repeat allocation')]
  const values = bySource
    ? sources.map((source) => counts[source])
    : [split.first, split.repeat]
  const colors = bySource ? sourceColors : splitColors
  const total = values.reduce((a, b) => a + b, 0)
  return (
    <Card className='min-w-0 gap-0 py-0'>
      <div className='flex h-full min-w-0 flex-col px-4 py-3 sm:px-5'>
        <div className='flex flex-wrap items-center justify-between gap-1 [&_.pills]:max-w-full [&_.pills]:flex-wrap'>
          <Segments
            label={t('Cost breakdown')}
            options={[t('Affiliate breakdown'), t('Upstream sources')]}
            index={Number(bySource)}
            change={(index) =>
              change({
                pane: index ? 'source' : 'split',
                source: undefined,
                page: undefined,
              })
            }
          />
          <span className='quiet text-xs'>
            {bySource ? t('By request count') : 'USD'}
          </span>
        </div>
        <div className='flex flex-1 flex-col justify-center'>
          <div
            aria-hidden
            className='bg-muted mt-4 mb-2 flex h-[9px] gap-0.5 overflow-hidden rounded-[3px]'
          >
            {values.map(
              (amount, i) =>
                amount > 0 && (
                  <span
                    key={colors[i]}
                    style={{ flex: amount / total, background: colors[i] }}
                  />
                )
            )}
          </div>
          {bySource ? (
            <div className='mt-2 flex flex-1 flex-col justify-around gap-1'>
              {sources.map((source, i) => (
                <button
                  type='button'
                  key={source}
                  aria-pressed={search.source === source}
                  aria-label={`${sourceNames[i]} ${counts[source].toLocaleString(locale)} ${percent(total ? values[i] / total : null)}`}
                  title={t('Filter details by source')}
                  onClick={() =>
                    change({
                      source: search.source === source ? undefined : source,
                      loss: undefined,
                      affiliate: undefined,
                      page: undefined,
                    })
                  }
                  className='hover:bg-muted aria-pressed:bg-muted flex min-h-7 items-center gap-2.5 rounded-sm px-0.5 text-left text-[13px]'
                >
                  <i
                    className='size-2.5 shrink-0 rounded-[3px]'
                    style={{ background: colors[i] }}
                  />
                  {sourceNames[i]}
                  {search.source === source && (
                    <Check aria-hidden className='size-3.5 shrink-0' />
                  )}
                  <b className='ml-auto font-semibold'>
                    {counts[source].toLocaleString(locale)}
                  </b>
                  <span className='quiet min-w-14 text-right'>
                    {percent(total ? values[i] / total : null)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <>
              {values.map((amount, i) => (
                <div
                  key={splitNames[i]}
                  className='grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 text-[13px]'
                >
                  <span className='flex items-center gap-2'>
                    <i
                      className='size-2.5 shrink-0 rounded-[3px]'
                      style={{ background: colors[i] }}
                    />
                    {splitNames[i]}
                  </span>
                  <b className='text-right font-semibold wrap-anywhere'>
                    {money(data.summary.commission === null ? null : amount)}
                  </b>
                  <span className='quiet min-w-12 text-right'>
                    {percent(total ? amount / total : null)}
                  </span>
                </div>
              ))}
              <div className='mt-2 flex items-center justify-between gap-2 border-t pt-3'>
                <span className='text-[13px]'>
                  {t('Reconciled total cost')}
                </span>
                <b className='text-right text-base wrap-anywhere'>
                  {money(data.summary.combined)}
                </b>
              </div>
            </>
          )}
        </div>
      </div>
    </Card>
  )
}

export function MarginCharts(props: ChartProps) {
  return (
    <div className='@container'>
      <div className='grid min-w-0 gap-3 @min-[670px]:grid-cols-[minmax(0,1.38fr)_minmax(272px,1fr)] @min-[820px]:grid-cols-[minmax(0,1.9fr)_minmax(310px,1fr)] @min-[820px]:gap-4'>
        <Trend key={props.data.span.start} data={props.data} />
        <Breakdown {...props} />
      </div>
    </div>
  )
}
