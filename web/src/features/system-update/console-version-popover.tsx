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
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Download, ExternalLink, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  changeCustomVersion,
  fetchCustomUpdateStatus,
} from './custom-update-api'

export function ConsoleVersionPopover({ version }: { version: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const isRoot = useAuthStore((s) => s.auth.user?.role === ROLE.SUPER_ADMIN)
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState('')
  const check = useQuery({
    queryKey: ['custom-update', 'console-version', version],
    queryFn: () => fetchCustomUpdateStatus(true),
    enabled: isRoot && open,
    staleTime: 60000,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const install = useMutation({
    mutationFn: changeCustomVersion,
    retry: false,
    onSuccess: () => {
      setTarget('')
      setOpen(false)
      void navigate({
        to: '/system-settings/operations/$section',
        params: { section: 'custom-update' },
      })
    },
  })
  const release = isRoot && !check.isError ? check.data : undefined
  const latest = release?.check_failed ? undefined : release?.latest_version
  const releasePath = latest
    ? `/releases/tag/${encodeURIComponent(latest)}`
    : '/releases'
  const showAvailable = Boolean(
    release?.update_available &&
    latest &&
    !check.isFetching &&
    !release.updating
  )
  let message = ''
  if (isRoot) {
    if (check.isFetching) message = t('Checking custom updates...')
    else if (
      release?.check_error === 'access_denied' ||
      release?.release_access_denied
    ) {
      message = t(
        'GitHub denied access. For a private repository, set CUSTOM_UPDATE_GITHUB_TOKEN with Contents read permission.'
      )
    } else if (release?.check_error === 'rate_limited') {
      message = t('GitHub rate limit reached. Try again later.')
    } else if (check.isError || release?.check_failed) {
      message = t('Could not check GitHub releases.')
    } else if (release?.updating) message = t('Updating...')
    else if (!release?.configured) message = t('Unavailable')
    else if (!latest) message = t('No releases found.')
    else if (release.update_available) message = t('Update available')
    else if (latest === release.current_version) message = t('Up to date')
  }
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={<Button variant='outline' size='sm' />}
          className='border-border bg-card text-foreground h-6 max-w-24 rounded px-1.5 font-mono text-[11px]'
        >
          <span className='truncate'>{version}</span>
        </PopoverTrigger>
        <PopoverContent
          align='start'
          collisionPadding={8}
          sideOffset={8}
          className='w-64 max-w-[calc(100vw-1rem)] gap-3 p-4'
        >
          <div className='flex items-center justify-between'>
            <PopoverTitle>{t('Current version')}</PopoverTitle>
            {isRoot && (
              <Button
                variant='ghost'
                size='icon'
                className='size-7'
                aria-label={t('Check for updates')}
                disabled={check.isFetching}
                onClick={() => void check.refetch()}
              >
                <RefreshCw
                  aria-hidden='true'
                  className={check.isFetching ? 'motion-safe:animate-spin' : ''}
                />
              </Button>
            )}
          </div>
          <div className='text-center'>
            <p className='text-2xl font-semibold break-all'>
              {release?.current_version || version}
            </p>
            {latest && (
              <p className='text-muted-foreground mt-1 text-xs'>
                {t('Latest version')} · {latest}
              </p>
            )}
          </div>
          {message && (
            <div
              role='status'
              className={
                showAvailable
                  ? 'flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300'
                  : 'bg-muted rounded-md px-3 py-2 text-sm'
              }
            >
              {showAvailable && (
                <Download
                  aria-hidden='true'
                  className='mt-0.5 size-4 shrink-0'
                />
              )}
              <span>{message}</span>
            </div>
          )}
          {release?.update_available && latest && (
            <Button
              disabled={
                check.isFetching || !release.worker_ready || release.updating
              }
              onClick={() => {
                install.reset()
                setOpen(false)
                setTarget(latest)
              }}
            >
              <Download aria-hidden='true' />
              {t('Update')}
            </Button>
          )}
          {release?.configured && (
            <a
              href={`https://github.com/${release.repository}${releasePath}`}
              target='_blank'
              rel='noreferrer'
              className='text-muted-foreground hover:text-foreground flex items-center justify-between border-t pt-2 text-xs'
            >
              {t('Changelog')}
              <ExternalLink aria-hidden='true' className='size-3.5' />
            </a>
          )}
        </PopoverContent>
      </Popover>
      {isRoot && target && (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next && !install.isPending) setTarget('')
          }}
          title={t('Install custom release')}
          desc={t(
            'Switch to {{version}}? The service will restart. Use a version compatible with your current database.',
            { version: target }
          )}
          isLoading={install.isPending}
          handleConfirm={() =>
            install.mutate({ action: 'apply', version: target })
          }
        >
          {install.isError && (
            <p role='alert' className='text-destructive text-sm'>
              {t('Custom update failed')}
            </p>
          )}
        </ConfirmDialog>
      )}
    </>
  )
}
