import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  getChannelGroups,
  getChannels,
  searchChannels,
} from '@/features/channels/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import { channelLabel } from './channel-label'
import { ChanshuiAuditCell } from './chanshui-audit'
import { useChanshuiAudits, useChanshuiPlans } from './chanshui-audit-api'
import { ChanshuiHistory } from './chanshui-history'
import { ChanshuiPlans } from './chanshui-plans'

const PAGE_SIZE = 50

export function ChannelOperations() {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const groups = useQuery({
    queryKey: ['channel-groups'],
    queryFn: getChannelGroups,
  })
  const plans = useChanshuiPlans()
  const configured = new Set(plans.data?.plans?.map((plan) => plan.channel_id))
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const params = { p: page, page_size: PAGE_SIZE, id_sort: true }
  const channelQuery = useQuery({
    queryKey: ['channel-operations', 'channels', page, search, group],
    queryFn: async () =>
      requireServerSuccess(
        search || group
          ? await searchChannels({ ...params, keyword: search, group })
          : await getChannels(params)
      ),
    refetchInterval: 30_000,
  })
  const channels = channelQuery.data?.data?.items ?? []
  const audits = useChanshuiAudits(channels)
  const selected =
    channels.find((channel) => channel.id === selectedId) ?? channels[0]
  const totalChannels = channelQuery.data?.data?.total ?? 0
  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {t('Chanshui fingerprint audit')}
      </SectionPageLayout.Title>

      <SectionPageLayout.Actions>
        <Button
          variant='outline'
          disabled={channelQuery.isFetching || audits.isFetching}
          onClick={() => {
            void channelQuery.refetch()
            void groups.refetch()
            void plans.refetch()
            if (channels.length) void audits.refetch()
          }}
        >
          <RefreshCw />
          {t('Refresh')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='mx-auto w-full max-w-6xl space-y-5'>
          <ChanshuiPlans query={plans} />
          {channelQuery.isError && (
            <Card className='border-destructive/40'>
              <CardContent
                className='text-destructive pt-4 text-sm'
                role='alert'
              >
                {t('Some channel quality data could not be loaded.')}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>{t('Channel configuration')}</CardTitle>
            </CardHeader>
            <CardContent className='grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(8rem,1fr)_minmax(12rem,2fr)_minmax(12rem,1fr)]'>
              <label className='grid min-w-0 gap-1 text-sm'>
                {t('Group')}
                <NativeSelect
                  className='w-full'
                  value={group}
                  onChange={(e) => {
                    setGroup(e.target.value)
                    setPage(1)
                    setSelectedId(null)
                  }}
                >
                  <NativeSelectOption value=''>
                    {t('All groups')}
                  </NativeSelectOption>
                  {groups.data?.data?.map((name) => (
                    <NativeSelectOption key={name} value={name}>
                      {name === '__unassigned__' ? t('Unassigned') : name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <label className='grid min-w-0 gap-1 text-sm'>
                {t('Channel')}
                <NativeSelect
                  className='w-full'
                  value={selected?.id ?? ''}
                  onChange={(e) => setSelectedId(Number(e.target.value))}
                >
                  {channels.map((ch) => (
                    <NativeSelectOption key={ch.id} value={ch.id}>
                      {channelLabel(ch.id, ch.name, ch.group)} ·{' '}
                      {ch.status === 1 ? t('Enabled') : t('Disabled')}
                      {configured.has(ch.id) && ` · ${t('Configured')}`}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <form
                className='flex min-w-0 items-end gap-2'
                onSubmit={(e) => {
                  e.preventDefault()
                  setPage(1)
                  setSearch(draft.trim())
                  setSelectedId(null)
                }}
              >
                <Input
                  className='min-w-0 flex-1'
                  aria-label={t('Search channels')}
                  placeholder={t('Search channels')}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <Button variant='outline' type='submit'>
                  {t('Apply')}
                </Button>
              </form>

              {!channels.length && !channelQuery.isError && (
                <p className='text-muted-foreground rounded-lg border border-dashed p-6 text-center'>
                  {channelQuery.isPending
                    ? t('Loading…')
                    : t('No channels found.')}
                </p>
              )}
              {(page > 1 || totalChannels > PAGE_SIZE) && (
                <div className='text-muted-foreground col-span-full flex flex-wrap items-center justify-between gap-2 text-sm'>
                  <span>
                    {t('Showing {{start}}–{{end}} of {{total}} channels', {
                      start: channels.length ? (page - 1) * PAGE_SIZE + 1 : 0,
                      end: (page - 1) * PAGE_SIZE + channels.length,
                      total: totalChannels,
                    })}
                  </span>
                  <div className='flex gap-2'>
                    <Button
                      variant='outline'
                      size='sm'
                      disabled={page <= 1 || channelQuery.isFetching}
                      onClick={() => setPage((current) => current - 1)}
                    >
                      {t('Previous')}
                    </Button>
                    <Button
                      variant='outline'
                      size='sm'
                      disabled={
                        page * PAGE_SIZE >= totalChannels ||
                        channelQuery.isFetching
                      }
                      onClick={() => setPage((current) => current + 1)}
                    >
                      {t('Next')}
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
            {selected && (
              <CardContent className='space-y-3 border-t pt-4'>
                <div className='flex flex-wrap items-center gap-2 text-sm font-medium'>
                  {channelLabel(selected.id, selected.name, selected.group)}
                  {configured.has(selected.id) && (
                    <Badge variant='secondary'>{t('Configured')}</Badge>
                  )}
                </div>
                <ChanshuiAuditCell
                  key={selected.id}
                  channel={selected}
                  audit={audits.data?.find(
                    (row) => row.channel_id === selected.id
                  )}
                  loading={audits.isPending}
                  failed={audits.isError}
                />
              </CardContent>
            )}
          </Card>
          <ChanshuiHistory />
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
