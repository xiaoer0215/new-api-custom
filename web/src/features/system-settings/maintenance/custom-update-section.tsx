import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Markdown } from '@/components/ui/markdown'
import { Progress } from '@/components/ui/progress'
import { api } from '@/lib/http-client'

import { SettingsSection } from '../components/settings-section'

type Status = {
  configured: boolean
  worker_ready: boolean
  repository: string
  current_version: string
  latest_version?: string
  release_notes?: string
  previous_version?: string
  rollback_available: boolean
  update_available: boolean
  check_failed?: boolean
  release_access_denied?: boolean
  updating: boolean
  phase: string
  update_stage?: string
}

type Response = { success: boolean; data: Status; message?: string }
type Selection = { action: 'apply' | 'rollback'; version: string }

const progressByStage: Record<string, number> = {
  preparing: 0,
  downloading: 1,
  switching: 2,
}

async function fetchStatus(check: boolean) {
  const result = check
    ? await api.post<Response>('/api/custom-update/check')
    : await api.get<Response>('/api/custom-update/')
  if (!result.data.success) throw new Error(result.data.message)
  return result.data.data
}

export function CustomUpdateSection() {
  const { t } = useTranslation()
  const [selection, select] = useState<Selection | null>(null)
  const local = useQuery({
    queryKey: ['custom-update', 'status'],
    queryFn: () => fetchStatus(false),
    refetchInterval: (query) => (query.state.data?.updating ? 1000 : 10000),
    retry: false,
  })
  const status = local.data
  const remote = useQuery({
    queryKey: [
      'custom-update',
      'release',
      status?.repository,
      status?.current_version,
    ],
    queryFn: () => fetchStatus(true),
    enabled: Boolean(status?.configured),
    staleTime: 60000,
  })
  const change = useMutation({
    mutationFn: async ({ action, version }: Selection) => {
      const result = await api.post<Response>(`/api/custom-update/${action}`, {
        version,
      })
      if (!result.data.success) throw new Error(result.data.message)
    },
    onSettled: async () => {
      await local.refetch()
    },
  })
  const busy = change.isPending || status?.updating
  const release = remote.data
  const checkFailed = remote.isError || release?.check_failed
  const phase = status?.phase
  const stage = status?.update_stage ?? ''
  const reconnecting = local.isRefetchError && status?.updating
  const showProgress = busy || phase === 'completed'
  const progress = busy ? (progressByStage[stage] ?? null) : 3
  const stageLabels: Record<string, string> = {
    preparing: t('Preparing update'),
    downloading: t('Downloading release'),
    switching: t('Restarting and checking service'),
    recovering: t('Restoring previous version'),
  }
  let progressLabel = t('Completed')
  if (reconnecting) {
    progressLabel = t('Waiting for the service to reconnect')
  } else if (busy) {
    progressLabel = stageLabels[stage] || t('Updating...')
  }
  const actionTitle =
    selection?.action === 'rollback'
      ? t('Rollback to previous custom version')
      : t('Install custom release')

  return (
    <SettingsSection title={t('Custom update channel')}>
      <div className='space-y-4'>
        {((local.isError && !reconnecting) || change.isError) && (
          <Alert variant='destructive'>
            <AlertDescription>{t('Custom update failed')}</AlertDescription>
          </Alert>
        )}
        {checkFailed && (
          <Alert variant='destructive'>
            <AlertDescription>
              {release?.release_access_denied
                ? t(
                    'GitHub denied access. For a private repository, set CUSTOM_UPDATE_GITHUB_TOKEN with Contents read permission.'
                  )
                : t('Could not check GitHub releases.')}
            </AlertDescription>
          </Alert>
        )}
        {local.isPending && <p>{t('Checking custom updates...')}</p>}
        {status && !status.configured && (
          <p>{t('Set CUSTOM_UPDATE_REPOSITORY to your GitHub repository.')}</p>
        )}
        {status?.configured && (
          <>
            <dl className='grid gap-3 sm:grid-cols-3'>
              {[
                [t('Custom repository'), status.repository],
                [
                  t('Current custom version'),
                  status.current_version || t('Unknown version'),
                ],
                [
                  t('Latest custom release'),
                  remote.isFetching
                    ? t('Checking custom updates...')
                    : release?.latest_version ||
                      (checkFailed ? '—' : t('No releases found.')),
                ],
              ].map(([label, value]) => (
                <div key={label} className='min-w-0 rounded-md border p-3'>
                  <dt className='text-muted-foreground text-xs'>{label}</dt>
                  <dd className='mt-1 font-medium break-all'>{value}</dd>
                </div>
              ))}
            </dl>
            {!checkFailed &&
              release?.latest_version &&
              release.release_notes && (
                <section className='min-w-0 border-t pt-3'>
                  <h3 className='mb-2 text-sm font-medium'>{t('Changelog')}</h3>
                  <Markdown
                    baseUrl={`https://github.com/${status.repository}/releases/tag/${release.latest_version}`}
                    textOnly
                  >
                    {release.release_notes}
                  </Markdown>
                </section>
              )}
            <div role='status' className='text-sm'>
              {phase === 'worker_unconfigured' &&
                t(
                  'Installation and rollback require a configured host update service.'
                )}
              {phase === 'unavailable' &&
                t('The host update service is unavailable.')}
              {phase === 'failed' && t('Custom update failed')}
              {phase === 'recovery_failed' &&
                t('Automatic recovery failed. Check the host service logs.')}
              {showProgress && progressLabel}
            </div>
            {showProgress && (
              <Progress
                aria-label={t('Update progress')}
                getAriaValueText={() => progressLabel}
                className='[&_[data-slot=progress-indicator]]:motion-reduce:transition-none [&[data-indeterminate]_[data-slot=progress-indicator]]:w-full [&[data-indeterminate]_[data-slot=progress-indicator]]:opacity-50 [&[data-indeterminate]_[data-slot=progress-indicator]]:motion-safe:animate-pulse'
                max={3}
                value={progress}
              />
            )}
            {status.rollback_available && (
              <p className='text-muted-foreground text-sm'>
                {t('Previous custom version available: {{version}}', {
                  version: status.previous_version,
                })}
              </p>
            )}
            <div className='flex flex-wrap gap-2'>
              <Button
                variant='outline'
                disabled={busy || remote.isFetching}
                onClick={() => void remote.refetch()}
              >
                {t('Check custom updates')}
              </Button>
              <Button
                disabled={
                  busy ||
                  !status.worker_ready ||
                  remote.isError ||
                  !release?.update_available
                }
                onClick={() =>
                  release?.latest_version &&
                  select({ action: 'apply', version: release.latest_version })
                }
              >
                {t('Install custom release')}
              </Button>
              <Button
                variant='destructive'
                disabled={busy || !status.rollback_available}
                onClick={() =>
                  status.previous_version &&
                  select({
                    action: 'rollback',
                    version: status.previous_version,
                  })
                }
              >
                {t('Rollback to previous custom version')}
              </Button>
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(selection)}
        onOpenChange={(open) => {
          if (!open) select(null)
        }}
        title={actionTitle}
        destructive={selection?.action === 'rollback'}
        desc={t(
          'Switch to {{version}}? The service will restart. Use a version compatible with your current database.',
          { version: selection?.version }
        )}
        handleConfirm={() => {
          if (selection) change.mutate(selection)
          select(null)
        }}
      />
    </SettingsSection>
  )
}
