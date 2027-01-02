import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBlocker, useNavigate, useSearch } from '@tanstack/react-router'
import {
  Activity,
  Gauge,
  Layers3,
  ListTree,
  Route,
  ShieldAlert,
  SlidersHorizontal,
  Waypoints,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuthStore } from '@/stores/auth-store'

import {
  policySchema,
  readDispatchSettings,
  saveDispatchSettings,
  type DispatchPolicy,
} from './dispatch-api'
import {
  DispatchChannelLimits,
  type ChannelTableOptions,
} from './dispatch-channel-table'
import { DispatchEvents } from './dispatch-events'
import { PoolLimits } from './dispatch-limits'
import { DispatchOptions, Toggle } from './dispatch-options'
import { dispatchPages, type DispatchPage } from './section-registry'

const route = '/_authenticated/console/channel_monitor/$section'

export function DispatchPanel(
  props: {
    children: ReactNode
    openMonitor: () => void
  } & Pick<ChannelTableOptions, 'monitoredChannels'>
) {
  const navigate = useNavigate({ from: '/console/channel_monitor/$section' })
  const { panel, ...filters } = useSearch({ from: route })
  const page = panel ?? 'policy'
  const userId = useAuthStore((s) => s.auth.user?.id)
  const [dirty, setDirty] = useState(false)
  const { t } = useTranslation()
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => current.pathname !== next.pathname,
    withResolver: true,
    disabled: !dirty,
    enableBeforeUnload: dirty,
  })
  if (!userId) return null
  return (
    <>
      <DispatchWorkspace
        key={userId}
        userId={userId}
        monitoredChannels={props.monitoredChannels}
        filters={filters}
        changeFilters={(next, replace) =>
          void navigate({
            to: '.',
            search: { ...next, panel: page },
            replace,
            resetScroll: false,
          })
        }
        openMonitor={props.openMonitor}
        page={page}
        setDirty={setDirty}
        changePage={(panel) =>
          void navigate({
            to: '.',
            search: {
              panel,
              channelGroup:
                panel === 'channels' || panel === 'load' || panel === 'rates'
                  ? filters.channelGroup
                  : undefined,
            },
            resetScroll: false,
          })
        }
      >
        {props.children}
      </DispatchWorkspace>
      <ConfirmDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.()
        }}
        title={t('Unsaved changes')}
        desc={t('You have unsaved changes. Are you sure you want to leave?')}
        confirmText={t('Leave')}
        cancelBtnText={t('Stay')}
        handleConfirm={() => blocker.proceed?.()}
      />
    </>
  )
}

export function DispatchWorkspace(
  props: {
    page: DispatchPage
    userId: number
    setDirty: (dirty: boolean) => void
    changePage: (page: DispatchPage) => void
    openMonitor: () => void
    children: ReactNode
  } & ChannelTableOptions
) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [draft, setDraft] = useState<DispatchPolicy | null>(null)
  const [confirm, setConfirm] = useState(false)
  const labels: Record<DispatchPage, string> = {
    policy: t('Dispatch rules'),
    channels: t('Channel limits'),
    pools: t('Shared pools'),
    load: t('Live load'),
    rates: t('Upstream price protection'),
    rejections: t('Gateway rejections'),
    traces: t('Dispatch traces'),
    health: t('Health dispatch'),
  }
  const icons = {
    policy: Route,
    channels: SlidersHorizontal,
    pools: Layers3,
    load: Gauge,
    rates: Activity,
    rejections: ShieldAlert,
    traces: ListTree,
    health: Waypoints,
  } satisfies Record<DispatchPage, typeof Route>
  const tabStrip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const viewport = tabStrip.current
    const active = viewport?.querySelector<HTMLElement>(
      '[aria-selected="true"]'
    )
    if (!viewport || !active) return
    const bounds = viewport.getBoundingClientRect()
    const item = active.getBoundingClientRect()
    if (item.left < bounds.left) {
      viewport.scrollLeft += item.left - bounds.left
    } else if (item.right > bounds.right) {
      viewport.scrollLeft += item.right - bounds.right
    }
  }, [props.page])
  const [localGroup, setLocalGroup] = useState('')
  const { filters, changeFilters } = props
  const requestedGroup = filters ? (filters.channelGroup ?? '') : localGroup
  const queryKey = ['dispatch-settings', props.userId]
  const query = useQuery({
    queryKey,
    queryFn: readDispatchSettings,
    refetchInterval:
      ['channels', 'load', 'rates'].includes(props.page) &&
      !props.filters?.channelEdit &&
      !draft
        ? 30000
        : false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    retry: false,
  })
  const settings = query.data
  const group = settings?.groups.includes(requestedGroup) ? requestedGroup : ''
  useEffect(() => {
    if (settings && filters?.channelGroup && !group) {
      changeFilters?.(
        { ...filters, channelGroup: undefined, channelPage: undefined },
        true
      )
    }
  }, [settings, group, filters, changeFilters])
  const policy = draft ?? settings?.policy
  let scope = t('All groups')
  if (policy?.groups.length && settings) {
    const allVisible = policy.groups.every((name) =>
      settings.groups.includes(name)
    )
    scope = allVisible
      ? policy.groups.join(', ')
      : t('{{count}} groups selected', { count: policy.groups.length })
  }
  function change(value: DispatchPolicy | null) {
    setDraft(value)
    props.setDirty(value !== null)
  }
  const save = useMutation({
    mutationFn: saveDispatchSettings,
    onSuccess: (_, value) => {
      client.setQueryData(queryKey, { ...settings, policy: value })
      change(null)
      setConfirm(false)
      toast.success(t('Settings saved'))
      void client.invalidateQueries({
        queryKey: ['dispatch-status', props.userId],
      })
      void client.invalidateQueries({ queryKey })
    },
    onError: (e) => {
      setConfirm(false)
      toast.error(e.message || t('Failed to save settings'))
    },
  })
  const invalid = draft !== null && !policySchema.safeParse(draft).success
  const editor =
    props.page === 'policy' ||
    props.page === 'channels' ||
    props.page === 'pools'
  const disabled = save.isPending
  return (
    <div className='min-w-0 space-y-4'>
      <Tabs
        value={props.page}
        className='min-w-0 gap-4'
        onValueChange={(next) => props.changePage(next as DispatchPage)}
      >
        <div
          className='no-scrollbar bg-muted min-w-0 overflow-x-auto rounded-md'
          ref={tabStrip}
        >
          <TabsList
            aria-label={t('Dispatch management')}
            className='flex w-max min-w-full justify-start gap-1 p-1 group-data-horizontal/tabs:h-11'
          >
            {dispatchPages.map((page) => {
              const Icon = icons[page]
              return (
                <TabsTrigger
                  key={page}
                  value={page}
                  className='data-active:text-primary dark:data-active:text-primary h-9 shrink-0 gap-1.5 rounded-sm px-3 text-xs focus-visible:outline-none focus-visible:ring-inset'
                >
                  <Icon aria-hidden className='size-3.5' />
                  {labels[page]}
                </TabsTrigger>
              )
            })}
          </TabsList>
        </div>
        <TabsContent
          key={props.page}
          value={props.page}
          className='min-w-0 space-y-4'
        >
          {props.page === 'health' ? (
            props.children
          ) : (
            <>
              {query.isPending && (
                <p role='status'>{t('Loading settings...')}</p>
              )}
              {query.isError && (
                <div
                  role='alert'
                  className='text-destructive flex flex-wrap items-center gap-3 break-words'
                >
                  <span>{query.error.message || t('Loading failed')}</span>
                  <Button
                    variant='outline'
                    onClick={() => void query.refetch()}
                  >
                    {t('Retry')}
                  </Button>
                </div>
              )}
              {policy && settings && (
                <>
                  {editor && (
                    <div className='bg-muted/30 flex flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-md border px-3 py-2'>
                      <div className='min-w-0'>
                        <Toggle
                          label={t('Advanced dispatch')}
                          checked={policy.enabled}
                          disabled={disabled}
                          onChange={(enabled) => change({ ...policy, enabled })}
                        />
                      </div>
                      <span className='text-muted-foreground min-w-0 text-xs break-all'>
                        {policy.enabled
                          ? scope
                          : t('Original routing is active when disabled.')}
                      </span>
                    </div>
                  )}
                  {props.page === 'policy' && (
                    <fieldset className='min-w-0' disabled={disabled}>
                      <DispatchOptions
                        value={policy}
                        groups={settings.groups}
                        onChange={change}
                        disabled={disabled}
                        openMonitor={props.openMonitor}
                      />
                    </fieldset>
                  )}
                  {props.page === 'channels' && (
                    <DispatchChannelLimits
                      userId={props.userId}
                      saved={settings.policy}
                      filters={props.filters}
                      changeFilters={props.changeFilters}
                      monitoredChannels={props.monitoredChannels}
                      refresh={() => {
                        void query.refetch()
                        void client.invalidateQueries({
                          queryKey: ['channel-monitor'],
                          type: 'active',
                        })
                      }}
                      refreshing={query.isFetching}
                      policy={policy}
                      channels={settings.channels}
                      groups={settings.groups}
                      onChange={change}
                      disabled={disabled}
                    />
                  )}
                  {props.page === 'pools' && (
                    <PoolLimits
                      userId={props.userId}
                      dirty={draft !== null}
                      policy={policy}
                      onChange={change}
                      disabled={disabled}
                    />
                  )}
                  {!editor && (
                    <DispatchEvents
                      key={props.page}
                      page={props.page}
                      userId={props.userId}
                      settings={settings}
                      group={group}
                      onGroupChange={(value) => {
                        if (props.changeFilters) {
                          props.changeFilters({
                            channelGroup: value || undefined,
                          })
                        } else {
                          setLocalGroup(value)
                        }
                      }}
                    />
                  )}
                </>
              )}
            </>
          )}
        </TabsContent>
      </Tabs>
      {policy && (editor || draft) && (
        <div className='bg-background/95 sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t py-3 backdrop-blur-sm'>
          <span className='text-muted-foreground text-xs' role='status'>
            {invalid && (
              <span className='text-destructive'>
                {t('Check limits before saving.')}
              </span>
            )}
            {!invalid && draft && t('Unsaved changes')}
          </span>
          <div className='flex flex-wrap gap-2'>
            <Button
              variant='outline'
              disabled={!draft || disabled}
              onClick={() => change(null)}
            >
              {t('Discard changes')}
            </Button>
            <Button
              disabled={!draft || disabled || invalid}
              onClick={() => setConfirm(true)}
            >
              {t('Save settings')}
            </Button>
          </div>
          <ConfirmDialog
            open={confirm}
            onOpenChange={setConfirm}
            title={t('Save settings')}
            desc={t('Saved rules apply to new requests immediately.')}
            confirmText={t('Save')}
            isLoading={disabled}
            handleConfirm={() => {
              if (draft && !invalid) save.mutate(draft)
            }}
          />
        </div>
      )}
    </div>
  )
}
