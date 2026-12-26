import {
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  Download01Icon,
  File02Icon,
  GithubIcon,
  RefreshIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Markdown } from '@/components/ui/markdown'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  changeCustomVersion,
  fetchCustomUpdateStatus,
  type CustomUpdateSelection,
} from '@/features/system-update/custom-update-api'
import { toIntlLocale } from '@/i18n/languages'

import { SettingsSection } from '../components/settings-section'

const progressByStage: Record<string, number> = {
  preparing: 0,
  downloading: 1,
  switching: 2,
}

export function CustomUpdateSection() {
  const { t, i18n } = useTranslation()
  const [selection, select] = useState<CustomUpdateSelection | null>(null)
  const [historicalVersion, setHistoricalVersion] = useState('')
  const local = useQuery({
    queryKey: ['custom-update', 'status'],
    queryFn: () => fetchCustomUpdateStatus(false),
    refetchInterval: (query) => (query.state.data?.updating ? 1000 : false),
    refetchIntervalInBackground: false,
    retry: false,
  })
  const status = local.data
  const backup = status?.backup_storage
  const remote = useQuery({
    queryKey: [
      'custom-update',
      'release',
      status?.repository,
      status?.current_version,
    ],
    queryFn: () => fetchCustomUpdateStatus(true),
    enabled: Boolean(status?.configured),
    staleTime: 60000,
  })
  const change = useMutation({
    mutationFn: changeCustomVersion,
    onSettled: async () => {
      await local.refetch()
    },
  })
  const busy = change.isPending || status?.updating
  const release = remote.data
  const checkFailed = remote.isError || release?.check_failed
  const historicalVersionAvailable =
    Boolean(historicalVersion) &&
    !checkFailed &&
    !remote.isFetching &&
    release?.previous_releases?.includes(historicalVersion) === true &&
    historicalVersion !== status?.current_version
  const phase = status?.phase
  const stage = status?.update_stage ?? ''
  const reconnecting = local.isRefetchError && status?.updating
  const showProgress = busy || phase === 'completed'
  let progress: number | null = phase === 'completed' ? 3 : 0
  if (busy) progress = progressByStage[stage] ?? null
  const stageLabels: Record<string, string> = {
    preparing: t('Preparing update'),
    downloading: t('Downloading release'),
    switching: t('Restarting and checking service'),
    recovering: t('Restoring previous version'),
  }
  let progressLabel = phase === 'completed' ? t('Completed') : t('Waiting')
  if (phase === 'native_storage_unavailable') {
    progressLabel = t(
      'In-app updates need a private, writable update directory for this instance. Check the application logs.'
    )
  }
  if (phase === 'worker_unconfigured') {
    progressLabel = t(
      'Installation and rollback require a configured host update service.'
    )
  }
  if (phase === 'unavailable') {
    progressLabel = t('The host update service is unavailable.')
  }
  if (phase === 'failed') progressLabel = t('Custom update failed')
  if (phase === 'recovery_failed') {
    progressLabel = t('Automatic recovery failed. Check the host service logs.')
  }
  if (reconnecting) {
    progressLabel = t('Waiting for the service to reconnect')
  } else if (busy) {
    progressLabel = stageLabels[stage] || t('Updating...')
  }
  const latest = checkFailed ? undefined : release?.latest_version
  let notesPlaceholder = t('No releases found.')
  if (checkFailed) notesPlaceholder = t('Could not check GitHub releases.')
  else if (remote.isFetching) notesPlaceholder = t('Checking custom updates...')
  else if (latest) notesPlaceholder = t('No release notes provided.')
  let readiness = t('Unavailable')
  if (busy) readiness = t('Updating...')
  else if (status?.worker_ready) readiness = t('Ready')
  const repoUrl = `https://github.com/${status?.repository}`
  const releaseUrl = `${repoUrl}/releases/tag/${encodeURIComponent(latest ?? '')}`
  const actionTitle =
    selection?.version === latest
      ? t('Install custom release')
      : t('Install selected custom version')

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
            <header className='flex flex-wrap items-center justify-between gap-3'>
              <a
                className='hover:text-primary flex min-w-0 items-center gap-2 text-sm font-medium'
                href={repoUrl}
                target='_blank'
                rel='noreferrer'
              >
                <span className='bg-muted grid size-9 shrink-0 place-items-center rounded-md border'>
                  <HugeiconsIcon icon={GithubIcon} size={18} />
                </span>
                <span className='[overflow-wrap:anywhere]'>
                  {status.repository}
                </span>
                <HugeiconsIcon icon={ArrowUpRight01Icon} size={14} />
              </a>
              <Badge variant={status.worker_ready ? 'success' : 'outline'}>
                {readiness}
              </Badge>
            </header>
            <section className='overflow-hidden rounded-lg border'>
              <div className='bg-muted/40 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 p-4 sm:gap-6 sm:p-6'>
                <div>
                  <p className='text-muted-foreground text-xs'>
                    {t('Current custom version')}
                  </p>
                  <p className='mt-2 font-mono text-2xl font-semibold break-all sm:text-3xl'>
                    {status.current_version || t('Unknown version')}
                  </p>
                </div>
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  size={20}
                  className='text-muted-foreground'
                />
                <div>
                  <p className='text-muted-foreground text-xs'>
                    {t('Latest custom release')}
                  </p>
                  <div className='mt-2 flex flex-wrap items-center gap-2'>
                    <p className='text-primary font-mono text-2xl font-semibold break-all sm:text-3xl'>
                      {latest || '—'}
                    </p>
                    {latest &&
                      (release?.update_available ||
                        latest === status.current_version) && (
                        <Badge
                          variant={
                            release?.update_available ? 'outline' : 'success'
                          }
                        >
                          {release?.update_available
                            ? t('Update available')
                            : t('Up to date')}
                        </Badge>
                      )}
                  </div>
                </div>
              </div>
              <div className='flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-6'>
                <span
                  aria-live='polite'
                  className='text-muted-foreground text-xs'
                >
                  {remote.isFetching
                    ? t('Checking custom updates...')
                    : 'GitHub Releases'}
                </span>
                <div className='flex flex-wrap gap-2'>
                  <Button
                    variant='outline'
                    disabled={busy || remote.isFetching}
                    onClick={() => void remote.refetch()}
                  >
                    <HugeiconsIcon icon={RefreshIcon} />
                    {t('Check custom updates')}
                  </Button>
                  <Button
                    disabled={
                      busy ||
                      remote.isFetching ||
                      !status.worker_ready ||
                      !release?.update_available ||
                      !latest
                    }
                    onClick={() =>
                      latest && select({ action: 'apply', version: latest })
                    }
                  >
                    <HugeiconsIcon icon={Download01Icon} />
                    {t('Install custom release')}
                  </Button>
                </div>
              </div>
            </section>
            <div className='grid min-w-0 gap-6 pt-2 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]'>
              <section className='min-w-0'>
                <div className='flex items-center justify-between gap-2 border-b pb-3'>
                  <h3 className='flex items-center gap-2 font-semibold'>
                    <HugeiconsIcon icon={File02Icon} size={18} />
                    {t('Changelog')}
                  </h3>
                  {latest && (
                    <a
                      href={releaseUrl}
                      target='_blank'
                      rel='noreferrer'
                      className='text-muted-foreground hover:text-primary inline-flex items-center gap-1 text-xs'
                    >
                      GitHub Releases{' '}
                      <HugeiconsIcon icon={ArrowUpRight01Icon} size={14} />
                    </a>
                  )}
                </div>
                <div className='border-primary/50 mt-4 min-w-0 border-s-2 ps-4 [overflow-wrap:anywhere]'>
                  {latest && (
                    <p className='mb-2 font-mono font-semibold'>{latest}</p>
                  )}
                  {latest && release?.release_notes?.trim() ? (
                    <Markdown baseUrl={releaseUrl} textOnly>
                      {release.release_notes}
                    </Markdown>
                  ) : (
                    <span className='text-muted-foreground text-sm'>
                      {notesPlaceholder}
                    </span>
                  )}
                </div>
              </section>
              <section className='min-w-0 border-t pt-5 md:border-s md:border-t-0 md:ps-6 md:pt-0'>
                <h3 className='font-semibold'>{t('Update progress')}</h3>
                <p role='status' className='text-muted-foreground mt-3 text-sm'>
                  {progressLabel}
                </p>
                <Progress
                  aria-label={t('Update progress')}
                  getAriaValueText={() => progressLabel}
                  max={3}
                  value={progress}
                  className='mt-3 [&_[data-slot=progress-track]]:h-1.5 [&[data-indeterminate]_[data-slot=progress-indicator]]:w-full [&[data-indeterminate]_[data-slot=progress-indicator]]:motion-safe:animate-pulse'
                />
                <div className='text-muted-foreground mt-2 grid grid-cols-4 gap-1 text-xs'>
                  {[
                    t('Preparing update'),
                    t('Download'),
                    t('Restarting and checking service'),
                    t('Completed'),
                  ].map((label, index) => (
                    <span
                      key={label}
                      aria-current={
                        showProgress && index === progress ? 'step' : undefined
                      }
                      className='aria-[current=step]:text-foreground [overflow-wrap:anywhere] last:text-end aria-[current=step]:font-semibold'
                    >
                      {label}
                    </span>
                  ))}
                </div>
                <div className='mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4'>
                  {backup && (
                    <div className='text-muted-foreground w-full space-y-1 text-xs [overflow-wrap:anywhere]'>
                      <p className='text-foreground font-medium'>
                        {status.previous_version
                          ? t('Saved rollback copy')
                          : t('Rollback copy after the next update')}
                      </p>
                      <p>
                        {t('Storage location')}
                        {' · '}
                        <code>{backup.path || t('Unavailable')}</code>
                      </p>
                      {backup.image && (
                        <p>
                          Docker · <code>{backup.image}</code>
                        </p>
                      )}
                      <p>
                        {typeof backup.bytes === 'number'
                          ? t('Estimated size: {{size}} GB', {
                              size: (backup.bytes / 1e9).toLocaleString(
                                toIntlLocale(i18n.language),
                                { maximumSignificantDigits: 3 }
                              ),
                            })
                          : t('Size unavailable')}
                      </p>
                      {backup.image && (
                        <p>{t('Image size includes shared layers.')}</p>
                      )}
                    </div>
                  )}
                  <div className='flex w-full flex-wrap items-center gap-2'>
                    {release?.update_available &&
                      latest &&
                      release.previous_releases === undefined &&
                      !remote.isFetching && (
                        <p className='text-muted-foreground w-full text-xs'>
                          {t(
                            'Historical versions require the current custom update service. Install the latest release first, then check again.'
                          )}
                        </p>
                      )}
                    {release?.previous_releases?.length === 0 && (
                      <p className='text-muted-foreground w-full text-xs'>
                        {t('No earlier custom releases are available.')}
                      </p>
                    )}
                    <Select
                      value={historicalVersion || null}
                      onValueChange={(value) =>
                        setHistoricalVersion(value ?? '')
                      }
                      disabled={busy || !release?.previous_releases?.length}
                    >
                      <SelectTrigger
                        aria-label={t('Previous five custom releases')}
                        className='w-full min-w-0 sm:w-56'
                      >
                        <SelectValue
                          placeholder={t('Previous five custom releases')}
                        />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {(release?.previous_releases ?? []).map((version) => (
                            <SelectItem
                              key={version}
                              value={version}
                              disabled={version === status.current_version}
                            >
                              {version}
                              {version === status.previous_version && (
                                <Badge
                                  variant='info'
                                  className='ml-auto h-5 px-1.5 text-[0.7rem]'
                                >
                                  {t('Previously used')}
                                </Badge>
                              )}
                              {version === status.current_version
                                ? ` · ${t('Currently installed')}`
                                : ''}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <Button
                      tone='warning'
                      variant='outline'
                      size='sm'
                      disabled={busy || !historicalVersionAvailable}
                      onClick={() =>
                        historicalVersion &&
                        select({ action: 'apply', version: historicalVersion })
                      }
                    >
                      <HugeiconsIcon icon={Download01Icon} />
                      {t('Install selected custom version')}
                    </Button>
                  </div>
                </div>
              </section>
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
        destructive={selection?.version !== latest}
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
