import { Link } from '@tanstack/react-router'
import {
  Activity,
  Ban,
  CircleCheck,
  Fingerprint,
  Globe2,
  ScanEye,
  Settings2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'

import type { RiskData } from './api'
import { Records } from './records'

export function RiskOverview(props: {
  data: RiskData
  writable: boolean
  showEvents: () => void
  showRules: () => void
}) {
  const { t, i18n } = useTranslation()
  const { runtime, hosts, config, login_stats: login } = props.data
  const locale = toIntlLocale(i18n.language)
  const format = (n: number) => n.toLocaleString(locale)
  const metrics = [
    [
      t('Login failures'),
      login.failed_credentials,
      Fingerprint,
      'bg-blue-500/10 text-blue-700 dark:text-blue-300',
    ],
    [
      t('Early rejections'),
      hosts.reduce((sum, h) => sum + h.rejected, 0),
      ShieldAlert,
      'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    ],
    [
      t('Challenges'),
      hosts.reduce((sum, h) => sum + h.challenges, 0),
      ScanEye,
      'bg-violet-500/10 text-violet-700 dark:text-violet-300',
    ],
    [
      t('Active bans'),
      runtime.bans.length,
      Ban,
      'bg-rose-500/10 text-rose-700 dark:text-rose-300',
    ],
  ] as const
  return (
    <div className='grid min-w-0 gap-4'>
      <dl className='bg-card grid min-w-0 grid-cols-2 overflow-hidden rounded-lg border lg:grid-cols-4'>
        {metrics.map(([label, value, Icon, tone], idx) => (
          <div
            key={label}
            className='flex min-w-0 items-center gap-3 border-b p-3 odd:border-e nth-last-[-n+2]:border-b-0 sm:p-5 lg:border-e lg:border-b-0 lg:last:border-e-0'
          >
            <div
              className={`grid size-9 shrink-0 place-items-center rounded-lg ${tone}`}
            >
              <Icon className='size-5' aria-hidden />
            </div>
            <div className='min-w-0'>
              <dt className='text-muted-foreground text-xs wrap-anywhere'>
                {label}
              </dt>
              <dd className='mt-1 text-xl font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-2xl'>
                {(idx === 1 || idx === 2) && !props.data.host_stats_enabled
                  ? '—'
                  : format(value)}
              </dd>
            </div>
          </div>
        ))}
      </dl>

      <div className='grid min-w-0 items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]'>
        <section className='bg-card min-w-0 overflow-hidden rounded-lg border'>
          <div className='flex flex-wrap items-center justify-between gap-3 p-4'>
            <h2 className='flex items-center gap-2 font-semibold'>
              <Globe2 className='size-4' />
              {t('Login activity by domain')}
            </h2>
            {props.writable && (
              <Button
                variant='outline'
                size='sm'
                render={
                  <Link
                    to='/system-settings/auth/$section'
                    params={{ section: 'bot-protection' }}
                  />
                }
              >
                <Settings2 />
                {t('Manage login protection')}
              </Button>
            )}
          </div>
          {hosts.length ? (
            <div className='max-h-80 overflow-auto'>
              <Table withContainer={false}>
                <TableHeader className='bg-muted sticky top-0'>
                  <TableRow>
                    {[
                      t('Domain'),
                      t('Status'),
                      t('Login attempts'),
                      t('Suspicious requests'),
                      t('Early rejections'),
                      t('Challenges'),
                    ].map((title, i) => (
                      <TableHead
                        className={i > 1 ? 'px-3 text-end' : 'px-3'}
                        key={title}
                      >
                        {title}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody className='[&_td]:px-3 [&_td]:py-3'>
                  {hosts.map((host) => (
                    <TableRow key={host.host}>
                      <TableCell className='max-w-56 min-w-40 font-medium wrap-anywhere whitespace-normal'>
                        {host.host === '*' ? t('All domains') : host.host}
                      </TableCell>
                      <TableCell>
                        {host.active ? (
                          <div className='text-amber-700 dark:text-amber-300'>
                            {props.data.auto_challenge
                              ? t('Enhanced verification')
                              : t('Suspicious activity detected')}
                            <p className='text-muted-foreground text-xs'>
                              {t('Recovery at {{time}}', {
                                time: new Date(
                                  host.active_until * 1000
                                ).toLocaleTimeString(locale),
                              })}
                            </p>
                          </div>
                        ) : (
                          <span className='inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300'>
                            <CircleCheck className='size-3.5' />
                            {t('Normal')}
                          </span>
                        )}
                      </TableCell>
                      {(
                        [
                          'attempts',
                          'suspicious',
                          'rejected',
                          'challenges',
                        ] as const
                      ).map((metric) => (
                        <TableCell key={metric} className='text-end'>
                          {format(host[metric])}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className='text-muted-foreground flex min-h-36 items-center justify-center gap-2 border-t p-5 text-center'>
              <Activity aria-hidden className='size-4' />
              {props.data.host_stats_enabled
                ? t('No login activity recorded yet')
                : t('Domain statistics are disabled.')}
            </p>
          )}
        </section>
        <section className='bg-card min-w-0 rounded-lg border p-4'>
          <div className='flex items-center justify-between gap-2'>
            <h2 className='flex items-center gap-2 font-semibold'>
              <ShieldCheck className='size-4' />
              {t('IP rules')}
            </h2>
            <Button variant='ghost' size='sm' onClick={props.showRules}>
              {t('Review rules')}
            </Button>
          </div>
          <dl className='mt-2 grid gap-2.5 text-sm sm:grid-cols-2 sm:gap-x-6 xl:grid-cols-1'>
            {[
              [t('Login attempts'), runtime.attempts],
              [t('Observed'), runtime.observed],
              [t('Blocked'), runtime.blocked],
              [
                t('IP bans'),
                runtime.bans.filter((b) => b.kind === 'ip').length,
              ],
              [
                t('Account locks'),
                runtime.bans.filter((b) => b.kind === 'account').length,
              ],
            ].map(([title, num]) => (
              <div
                key={title}
                className='flex items-center justify-between gap-2'
              >
                <dt className='text-muted-foreground'>{title}</dt>
                <dd className='text-end font-medium tabular-nums'>
                  {config.enabled ? format(Number(num)) : '—'}
                </dd>
              </div>
            ))}
          </dl>
          {(!config.enabled || config.observe_only) && (
            <p className='text-muted-foreground mt-3 border-t pt-3 text-xs'>
              {t('No new restrictions are enforced.')}
            </p>
          )}
        </section>
      </div>
      <Records view='recent' runtime={runtime} showAll={props.showEvents} />
    </div>
  )
}
