import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import {
  Activity,
  ListChecks,
  RefreshCw,
  ScrollText,
  ShieldBan,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Main } from '@/components/layout/components/main'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ROLE } from '@/lib/roles'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { getRiskData, releaseBan, updateRules, type RiskData } from './api'
import { LegacyLoginOverview } from './legacy-login-overview'
import { RiskOverview } from './overview'
import { Records } from './records'
import { RiskRules } from './rules'

const route = getRouteApi('/_authenticated/admin/ip-risk')
const tabs = [
  ['overview', 'Risk overview', Activity],
  ['rules', 'Protection rules', ListChecks],
  ['bans', 'Active bans', ShieldBan],
  ['events', 'Risk events', ScrollText],
] as const

export function IPRiskPage() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const writable = (user?.role ?? 0) >= ROLE.SUPER_ADMIN
  const navigate = route.useNavigate()
  const { tab = 'overview' } = route.useSearch()
  const client = useQueryClient()
  const queryKey = ['ip-risk', user?.id]
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getRiskData(signal),
    retry: false,
    refetchInterval: ({ state }) =>
      tab === 'rules' || state.data === null ? false : 15000,
    refetchOnWindowFocus: tab !== 'rules',
    gcTime: 0,
  })
  const updated = async (data: RiskData) => {
    await client.cancelQueries({ queryKey })
    client.setQueryData(queryKey, data)
  }
  const save = useMutation({
    mutationFn: updateRules,
    onSuccess: async (data) => {
      await updated(data)
      toast.success(t('Saved successfully'))
    },
  })
  const release = useMutation({
    mutationFn: releaseBan,
    onSuccess: async (data) => {
      await updated(data)
      toast.success(t('Restriction removed'))
    },
    onError: (err) => {
      toast.error(t(getServerErrorMessage(err)))
      void query.refetch()
    },
  })
  const data = query.isError ? undefined : query.data
  const mode = data?.config.observe_only ? t('Observe only') : t('Enforcing')
  const modeColor = data?.config.observe_only
    ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
    : 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
  const busy = save.isPending || release.isPending
  const changeTab = (next: (typeof tabs)[number][0]) => {
    if (next === tab || busy) return
    save.reset()
    void navigate({
      search: next === 'overview' ? {} : { tab: next },
      resetScroll: false,
    })
  }
  return (
    <Main className='min-w-0'>
      <div className='min-h-0 flex-1 overflow-y-auto px-3 pb-5 sm:px-5'>
        <div className='mx-auto w-full max-w-[1480px] space-y-4 pt-4 text-sm'>
          <header className='flex flex-wrap items-start justify-between gap-3'>
            <div className='min-w-0 flex-1'>
              <div className='flex flex-wrap items-center gap-2'>
                <h1 className='text-xl font-semibold tracking-tight'>
                  {t('IP risk control')}
                </h1>
                {data && (
                  <Badge
                    variant='secondary'
                    className={data.config.enabled ? modeColor : ''}
                  >
                    {data.config.enabled ? mode : t('Disabled')}
                  </Badge>
                )}
              </div>
              <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>
                {t('Password sign-in only. Model requests are unaffected.')}
              </p>
            </div>
            <Button
              variant='outline'
              onClick={() => {
                save.reset()
                void query.refetch()
              }}
              disabled={query.isFetching || busy}
              aria-label={t('Refresh')}
            >
              <RefreshCw className={query.isFetching ? 'animate-spin' : ''} />
              <span className='hidden sm:inline'>{t('Refresh')}</span>
            </Button>
          </header>
          {query.isError && (
            <div
              role='alert'
              className='text-destructive rounded-md border p-4'
            >
              {t(getServerErrorMessage(query.error))}
            </div>
          )}
          {query.isPending && <Skeleton className='h-64 w-full rounded-lg' />}
          {data === null && (
            <LegacyLoginOverview
              key={query.dataUpdatedAt}
              canViewSettings={writable}
            />
          )}
          {data && (
            <Tabs
              value={tab}
              className='min-w-0 gap-4'
              onValueChange={(next) => {
                const match = tabs.find(([key]) => key === next)
                if (match) changeTab(match[0])
              }}
            >
              <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b pb-1'>
                <TabsList
                  variant='line'
                  aria-label={t('IP risk control')}
                  className='max-w-full'
                  wrap
                >
                  {tabs.map(([key, label, Icon]) => (
                    <TabsTrigger
                      value={key}
                      key={key}
                      disabled={busy}
                      className='min-h-8 px-2 text-xs sm:px-3 sm:text-sm'
                    >
                      <Icon aria-hidden className='hidden sm:block' />
                      {t(label)}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {tab === 'overview' && (
                  <span className='text-muted-foreground pb-1 text-xs'>
                    {t('Since this instance started')}
                  </span>
                )}
              </div>
              <TabsContent value='overview'>
                <RiskOverview
                  data={data}
                  writable={writable}
                  showRules={() => changeTab('rules')}
                  showEvents={() => changeTab('events')}
                />
              </TabsContent>
              <TabsContent value='rules'>
                <RiskRules
                  key={data.revision}
                  value={data}
                  writable={writable}
                  busy={busy}
                  onSave={(input) => save.mutate(input)}
                  error={
                    save.error
                      ? t(getServerErrorMessage(save.error))
                      : undefined
                  }
                />
              </TabsContent>
              <TabsContent value='bans'>
                <Records
                  view='bans'
                  runtime={data.runtime}
                  pending={busy}
                  onRelease={writable ? (id) => release.mutate(id) : undefined}
                />
              </TabsContent>
              <TabsContent value='events'>
                <Records view='events' runtime={data.runtime} />
              </TabsContent>
            </Tabs>
          )}
        </div>
      </div>
    </Main>
  )
}
