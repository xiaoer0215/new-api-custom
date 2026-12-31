import { useQuery } from '@tanstack/react-query'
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

import { readPoolSummary } from './dispatch-api'

export function DispatchPoolSummary({
  name,
  userId,
}: {
  name: string
  userId?: number
}) {
  const { t } = useTranslation()
  const summary = useQuery({
    queryKey: ['dispatch-pool', userId, name],
    queryFn: () => readPoolSummary(name),
    refetchOnWindowFocus: false,
    retry: false,
  })
  const data = summary.data
  const amount = (value: number | null, unit: string) =>
    value == null
      ? '—'
      : `${value.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${unit}`
  return (
    <section className='min-w-0 space-y-3 border-t pt-3'>
      <div className='flex items-center justify-between gap-2'>
        <h3 className='text-sm font-medium'>
          {t('Usage')} · {t('Last 24 hours')}
        </h3>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={summary.isFetching}
          onClick={() => void summary.refetch()}
        >
          {t('Refresh')}
        </Button>
      </div>
      {summary.isError && (
        <p role='alert' className='text-destructive text-sm'>
          {t('Failed to load data')}
        </p>
      )}
      {summary.isPending && (
        <p role='status' className='text-muted-foreground text-sm'>
          {t('Loading')}
        </p>
      )}
      {data && (
        <>
          {data.truncated && (
            <p className='text-muted-foreground text-xs'>
              {t('Based on the latest 2,000 records, excluding channel tests.')}
            </p>
          )}
          <dl className='grid grid-cols-2 gap-3 text-xs tabular-nums @2xl:grid-cols-4'>
            {[
              [t('Requests'), data.calls.toLocaleString()],
              [t('Tokens'), data.tokens.toLocaleString()],
              [
                t('Confirmed upstream cost'),
                `${amount(data.known_calls > 0 ? data.cost : null, 'USD')} (${data.known_calls}/${data.calls})`,
              ],
              ...(data.shared_wallet
                ? [
                    [
                      t('Shared wallet balance'),
                      amount(data.balance, data.unit),
                    ],
                  ]
                : []),
            ].map(([label, value]) => (
              <div key={label} className='min-w-0'>
                <dt className='text-muted-foreground'>{label}</dt>
                <dd className='mt-1 font-medium break-words'>{value}</dd>
              </div>
            ))}
          </dl>
          <Table>
            <TableHeader>
              <TableRow>
                {[
                  t('Channel'),
                  t('Requests'),
                  t('Share'),
                  t('Tokens'),
                  t('Balance'),
                  t('Last checked'),
                ].map((label) => (
                  <TableHead key={label}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.members.map((m) => (
                <TableRow key={m.id} className='text-xs tabular-nums'>
                  <TableCell className='max-w-60 truncate' title={m.name}>
                    #{m.id} {m.name}
                  </TableCell>
                  <TableCell>{m.calls}</TableCell>
                  <TableCell>
                    {data.calls
                      ? `${((m.calls / data.calls) * 100).toFixed(1)}%`
                      : '—'}
                  </TableCell>
                  <TableCell>{m.tokens.toLocaleString()}</TableCell>
                  <TableCell>{amount(m.amount, m.unit)}</TableCell>
                  <TableCell>
                    {m.status === 'failed'
                      ? t('Failed')
                      : m.status === 'stale'
                        ? t('Stale')
                        : m.read_at
                          ? new Date(m.read_at * 1000).toLocaleString()
                          : t('Unknown')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </section>
  )
}
