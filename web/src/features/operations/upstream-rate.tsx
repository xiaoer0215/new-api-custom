import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { api } from '@/lib/api'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { monitorPath, type UpstreamAccount } from './upstream-data'
import { useSiteConnection } from './use-site-connection'

export function UpstreamRate({ account }: { account: UpstreamAccount }) {
  const { t } = useTranslation()
  const owner = useAuthStore((s) => s.auth.user?.id)
  const supported = ['sub2api', 'newapi'].includes(account.kind)
  const query = useQuery({
    queryKey: [
      'upstream-key-rate',
      owner,
      account.id,
      account.origin,
      account.kind,
    ],
    enabled: supported,
    staleTime: 60000,
    refetchInterval: 60000,
    retry: false,
    queryFn: async ({ signal }) =>
      requireServerSuccess(
        (
          await api.get(`${monitorPath}/${account.id}/rate`, {
            signal,
            // React Query owns deduplication and cancellation for this request.
            disableDuplicate: true,
            skipErrorHandler: true,
          })
        ).data
      ).data as { rate: number | null; group_name?: string },
  })
  const checkConnection =
    account.kind === 'newapi' && query.isSuccess && query.data.rate == null
  const connection = useSiteConnection(account, checkConnection)
  if (query.isError) {
    return (
      <span className='inline-block max-w-56 whitespace-normal text-sm'>
        {getServerErrorMessage(query.error, t('Failed to load'))}
      </span>
    )
  }
  if (query.data?.rate != null) {
    return (
      <span className='tabular-nums'>
        {query.data.group_name && `${query.data.group_name} · `}×
        {query.data.rate}
      </span>
    )
  }
  if (!supported && account.rate != null) {
    return (
      <span className='tabular-nums'>
        ×{account.rate}{' '}
        <small className='text-muted-foreground'>{t('Saved')}</small>
      </span>
    )
  }
  if (!supported) return <>—</>
  if (query.isPending) return <>{t('Loading...')}</>
  if (checkConnection && connection.isPending) return t('Loading...')
  if (checkConnection && connection.data?.connected === false) {
    return (
      <Link
        to='/admin/upstream-monitor'
        search={{ section: 'channels' }}
        className='text-primary underline-offset-2 hover:underline'
      >
        {t('Connect upstream account')}
      </Link>
    )
  }
  return t('Not provided by this source')
}
