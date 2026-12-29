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
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth-store'

import {
  policySchema,
  readDispatchSettings,
  saveDispatchSettings,
  type DispatchPolicy,
} from './dispatch-api'
import { DispatchEvents } from './dispatch-events'
import { DispatchChannelLimits, PoolLimits } from './dispatch-limits'
import { DispatchOptions, Toggle } from './dispatch-options'
import type { DispatchPage } from './section-registry'

const route = '/_authenticated/console/channel_monitor/$section'

export function DispatchPanel(props: {
  children: ReactNode
  openMonitor: () => void
}) {
  const navigate = useNavigate({ from: '/console/channel_monitor/$section' })
  const { panel } = useSearch({ from: route })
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
        openMonitor={props.openMonitor}
        page={page}
        setDirty={setDirty}
        changePage={(panel) =>
          void navigate({ to: '.', search: { panel }, resetScroll: false })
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

export function DispatchWorkspace(props: {
  page: DispatchPage
  userId: number
  setDirty: (dirty: boolean) => void
  changePage: (page: DispatchPage) => void
  openMonitor: () => void
  children: ReactNode
}) {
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
  const sections: { title: string; pages: DispatchPage[] }[] = [
    { title: t('Configuration'), pages: ['policy', 'channels', 'pools'] },
    {
      title: t('Observability'),
      pages: ['load', 'rates', 'rejections', 'traces', 'health'],
    },
  ]
  const activeSection = sections.find((section) =>
    section.pages.includes(props.page)
  )
  const queryKey = ['dispatch-settings', props.userId]
  const query = useQuery({
    queryKey,
    queryFn: readDispatchSettings,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    retry: false,
  })
  const settings = query.data
  const policy = draft ?? settings?.policy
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
  const ActiveIcon = icons[props.page]
  return (
    <div className='min-w-0 space-y-4'>
      <div className='grid min-w-0 gap-4 lg:grid-cols-[minmax(190px,230px)_minmax(0,1fr)]'>
        <nav
          aria-label={t('Dispatch management')}
          className='grid min-w-0 gap-3 sm:grid-cols-2 lg:block lg:space-y-3'
        >
          {sections.map((section) => (
            <section
              key={section.title}
              className='min-w-0 rounded-md border p-2'
            >
              <h3 className='text-muted-foreground px-2 pb-1 text-[11px] font-semibold tracking-wide uppercase'>
                {section.title}
              </h3>
              <div className='grid gap-1'>
                {section.pages.map((page) => {
                  const Icon = icons[page]
                  const active = page === props.page
                  return (
                    <Button
                      key={page}
                      type='button'
                      size='sm'
                      aria-current={active ? 'page' : undefined}
                      variant={active ? 'secondary' : 'ghost'}
                      className='h-9 min-w-0 justify-start gap-2 rounded-md px-2.5 text-left text-xs'
                      onClick={() => props.changePage(page)}
                    >
                      <Icon aria-hidden className='size-4 shrink-0' />
                      <span className='truncate'>{labels[page]}</span>
                    </Button>
                  )
                })}
              </div>
            </section>
          ))}
        </nav>

        <div className='min-w-0 space-y-4'>
          <header className='bg-muted/25 flex min-w-0 items-start gap-3 rounded-md border px-4 py-3'>
            <span className='bg-primary/10 text-primary mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md'>
              <ActiveIcon aria-hidden className='size-4' />
            </span>
            <div className='min-w-0'>
              <h2 className='text-sm font-semibold'>{labels[props.page]}</h2>
              <span className='text-muted-foreground mt-1 inline-block text-xs'>
                {activeSection?.title}
              </span>
            </div>
          </header>
          <div className='min-w-0 space-y-4'>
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
                            onChange={(enabled) =>
                              change({ ...policy, enabled })
                            }
                          />
                        </div>
                        <span className='text-muted-foreground min-w-0 text-xs break-all'>
                          {policy.enabled
                            ? policy.groups.join(', ') || t('All groups')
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
                        policy={policy}
                        channels={settings.channels}
                        onChange={change}
                        disabled={disabled}
                      />
                    )}
                    {props.page === 'pools' && (
                      <PoolLimits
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
                      />
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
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
