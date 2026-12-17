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
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Activity, ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  getDashboardPerfMetricsSummary,
  getSelfPerformanceSummary,
} from '@/features/performance-metrics/api'
import {
  formatLatency,
  formatThroughput,
  formatUptimePct,
  getSuccessRateDotClass,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import { ROLE } from '@/lib/roles'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { RequestHistory } from './request-history'

export function PerformanceHealthPanel() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const admin = Number(user?.role) >= ROLE.ADMIN
  const query = useQuery({
    queryKey: [
      'dashboard',
      'performance',
      user?.id,
      admin ? 'platform' : 'self',
    ],
    queryFn: async () =>
      requireServerSuccess(
        await (admin
          ? getDashboardPerfMetricsSummary(24)
          : getSelfPerformanceSummary())
      ),
    enabled: !!user,
    staleTime: 30000,
    refetchInterval: 60000,
    retry: false,
  })
  const models = query.data?.data.models ?? []
  const summary = query.data?.data.summary
  const disabled = query.data?.data.enabled === false
  return (
    <section className='bg-card flex min-w-0 flex-col rounded-md border p-4 sm:p-5 lg:h-[490px] lg:overflow-y-auto'>
      <div className='flex items-start justify-between gap-2'>
        <div>
          <h3 className='flex items-center gap-2 text-base font-semibold'>
            <Activity className='text-muted-foreground size-4' />
            {t(
              admin ? 'Platform request performance' : 'My request performance'
            )}
          </h3>
          <p className='text-muted-foreground mt-1 text-xs'>
            {t(
              admin
                ? 'Last 24 hours · Platform summary'
                : 'Last 24 hours · Your account only'
            )}
          </p>
        </div>
        <Badge variant='secondary' className='shrink-0 rounded-sm'>
          {t(admin ? 'Platform data' : 'Personal data')}
        </Badge>
      </div>
      {query.isError && (
        <div role='alert' className='py-6 text-center text-sm'>
          <p>{t('Failed to load performance metrics')}</p>
          <Button
            size='sm'
            variant='outline'
            className='mt-3'
            onClick={() => query.refetch()}
          >
            {t('Retry')}
          </Button>
        </div>
      )}
      {!query.isError && disabled && (
        <p
          role='status'
          className='bg-muted/60 mt-5 rounded-sm p-4 text-center text-sm'
        >
          {t('Performance collection is disabled')}
        </p>
      )}
      {!query.isError && !disabled && (
        <>
          <div className='mt-5 grid grid-cols-3 gap-2'>
            {[
              [
                t('Success rate'),
                summary ? formatUptimePct(summary.success_rate) : '—',
              ],
              [
                t('Average latency'),
                summary ? formatLatency(summary.avg_latency_ms) : '—',
              ],
              [
                t('Average generation speed'),
                summary ? formatThroughput(summary.avg_tps) : '—',
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <div className='text-muted-foreground min-h-8 text-xs'>
                  {label}
                </div>
                {query.isLoading ? (
                  <Skeleton className='mt-2 h-6 w-16' />
                ) : (
                  <div className='mt-2 text-lg font-semibold tracking-tight tabular-nums sm:text-2xl'>
                    {value}
                  </div>
                )}
              </div>
            ))}
          </div>
          {!query.isLoading &&
            (models.length ? (
              <>
                <p className='text-muted-foreground mt-5 text-xs'>
                  {t(admin ? 'Model success rates' : 'Models you used')}
                </p>
                <div
                  className='mt-3 max-h-28 [scrollbar-width:thin] space-y-2 overflow-y-auto overscroll-contain pr-2'
                  role='region'
                  aria-label={t('Model success rates')}
                  tabIndex={0}
                >
                  {models.map((m) => (
                    <div
                      key={m.model_name}
                      className='flex min-w-0 items-center justify-between gap-3 text-xs'
                    >
                      <span
                        title={m.model_name}
                        className='text-muted-foreground min-w-0 truncate'
                      >
                        {m.model_name}
                      </span>
                      <span
                        className={
                          'inline-flex shrink-0 items-center gap-1.5 font-semibold tabular-nums ' +
                          getSuccessRateTextClass(m.success_rate)
                        }
                      >
                        <span className='relative inline-flex size-1.5'>
                          <span
                            className={
                              'absolute inset-0 rounded-full opacity-50 motion-safe:animate-ping ' +
                              getSuccessRateDotClass(m.success_rate)
                            }
                          />
                          <span
                            className={
                              'relative size-1.5 rounded-full ' +
                              getSuccessRateDotClass(m.success_rate)
                            }
                          />
                        </span>
                        {formatUptimePct(m.success_rate)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              !summary &&
              !query.data?.data.request_success_series?.length && (
                <div className='bg-muted/60 mt-5 rounded-sm p-4 text-center'>
                  <Activity className='text-muted-foreground mx-auto mb-2 size-5' />
                  <p className='text-sm'>
                    {t('No requests in the last 24 hours')}
                  </p>
                  <p className='text-muted-foreground mt-1 text-xs leading-5'>
                    {t(
                      'Performance statistics appear after new requests are recorded.'
                    )}
                  </p>
                  {!admin && (
                    <Button
                      size='sm'
                      variant='outline'
                      className='bg-card mt-3'
                      render={<Link to='/playground' />}
                    >
                      {t('Send a request')}
                    </Button>
                  )}
                </div>
              )
            ))}
          {query.isSuccess && (
            <RequestHistory
              points={query.data.data.request_success_series}
              end={query.data.data.window_end}
            />
          )}
        </>
      )}
      <footer className='text-muted-foreground mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs leading-5'>
        <span>
          {t(
            admin
              ? 'Aggregated across available platform groups.'
              : 'Only your requests are included. This is not platform availability.'
          )}
        </span>
        <Link
          to='/status-board'
          className='text-foreground inline-flex items-center gap-1 font-medium hover:underline'
        >
          {t('View service status')}
          <ArrowUpRight className='size-3.5' aria-hidden='true' />
        </Link>
      </footer>
    </section>
  )
}
