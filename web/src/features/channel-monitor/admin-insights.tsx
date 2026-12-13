import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PolicyDecisionRecord } from '@/features/system-settings/request-policies/decision-record'
import { getAllLogs } from '@/features/usage-logs/api'
import { parseLogOther } from '@/features/usage-logs/lib/format'

import type { ChannelMonitorChannelStats } from './types'
import type { useChannelCache } from './use-channel-cache'

const windows = ['today', '1h', '5h', '24h'] as const
export function AdminCache({
  channels,
  cache,
}: {
  channels: ChannelMonitorChannelStats[]
  cache: ReturnType<typeof useChannelCache>
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { period, setPeriod, query, usage, rate, tokens } = cache
  const total = Object.values(usage).reduce(
    (sum, v) => ({ read: sum.read + v.read, input: sum.input + v.input }),
    { read: 0, input: 0 }
  )
  const names = new Map(channels.map((c) => [c.channel_id, c.channel_name]))
  const ids = [
    ...new Set([...Object.keys(usage).map(Number), ...names.keys()]),
  ].sort((a, b) => (usage[b]?.input ?? 0) - (usage[a]?.input ?? 0))
  return (
    <Card className='gap-0 rounded-[.3rem] p-0 shadow-none'>
      <div className='flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 text-xs'>
        <span className='text-muted-foreground'>
          {t('All channels')} · {t('Cache hit rate')}
        </span>
        <strong className='text-base tabular-nums'>
          {query.isPending ? '…' : rate(total)}
        </strong>
        <Tabs
          value={period}
          onValueChange={(value) => setPeriod(String(value))}
        >
          <TabsList
            className='rounded-[.3rem]'
            aria-label={t('Cache hit rate')}
          >
            {windows.map((w) => (
              <TabsTrigger
                className='rounded-[.3rem] px-2 text-xs'
                key={w}
                value={w}
              >
                {w === 'today' ? t('Today') : w}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <span className='text-muted-foreground tabular-nums'>
          {t('Cache read / input tokens')} · {tokens(total)}
        </span>
        {query.isError && (
          <Button size='sm' variant='ghost' onClick={() => query.refetch()}>
            {t('Loading failed')} · {t('Retry')}
          </Button>
        )}
        <Button
          className='ml-auto h-7 rounded-[.3rem]'
          size='sm'
          variant='outline'
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? t('Collapse') : t('Details')}
        </Button>
      </div>
      {open && (
        <div className='max-h-72 overflow-auto border-t text-xs'>
          <table className='w-full text-right whitespace-nowrap tabular-nums [&_td]:px-3 [&_td]:py-2 [&_th]:p-3'>
            <thead className='bg-muted sticky top-0'>
              <tr>
                <th className='text-left'>{t('Channel name')}</th>
                <th>{t('Cache read / input tokens')}</th>
                <th>{t('Cache hit rate')}</th>
              </tr>
            </thead>
            <tbody>
              {ids.map((id) => (
                <tr key={id} className='border-t'>
                  <td className='text-left'>
                    #{id} {names.get(id)}
                  </td>
                  <td>{tokens(usage[id])}</td>
                  <td>{rate(usage[id])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

export function RetryTrace({
  channels,
}: {
  channels: ChannelMonitorChannelStats[]
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const [id, setId] = useState('')
  const trace = useQuery({
    queryKey: ['channel-retry-trace', id],
    enabled: !!id,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const response = await getAllLogs({ request_id: id, page_size: 100 })
      if (!response.success) throw new Error('request_policy')
      return (
        (response.data?.items ?? [])
          .flatMap((row) => {
            if (!('request_id' in row) || row.request_id !== id || !row.other) {
              return []
            }
            const events = parseLogOther(row.other)?.admin_info?.request_policy
            return Array.isArray(events) && events.length ? [events] : []
          })
          .sort((a, b) => b.length - a.length)[0] ?? []
      )
    },
  })
  return (
    <Card className='gap-3 rounded-[.3rem] p-4 shadow-none'>
      <form
        className='flex flex-wrap items-center gap-2'
        onSubmit={(event) => {
          event.preventDefault()
          if (!draft.trim()) return
          if (id === draft.trim()) void trace.refetch()
          else setId(draft.trim())
        }}
      >
        <strong className='text-sm'>{t('Retry trace')}</strong>
        <Input
          className='h-8 min-w-40 flex-1'
          aria-label={t('Request ID')}
          placeholder={t('Request ID')}
          value={draft}
          maxLength={64}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button
          size='sm'
          type='submit'
          disabled={trace.isFetching || !draft.trim()}
        >
          {t('Search')}
        </Button>
      </form>
      {id && (
        <div className='max-h-80 overflow-auto text-sm'>
          <div className='text-muted-foreground mb-2 text-xs break-all'>
            {id}
          </div>
          {trace.isError && t('Loading failed')}
          {trace.isFetching && t('Loading...')}
          {trace.data?.length === 0 && t('No decision recorded')}
          {!!trace.data?.length && (
            <PolicyDecisionRecord
              events={trace.data}
              channelNames={Object.fromEntries(
                channels.map((c) => [
                  c.channel_id,
                  `#${c.channel_id} ${c.channel_name}`,
                ])
              )}
            />
          )}
        </div>
      )}
    </Card>
  )
}
