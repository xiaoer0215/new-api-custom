import { useQuery } from '@tanstack/react-query'

import { useAuthStore } from '@/stores/auth-store'

import { upstreamAction, type UpstreamAccount } from './upstream-data'

export function connectionOptions(
  site: UpstreamAccount,
  owner: number | undefined,
  enabled: boolean
) {
  return {
    queryKey: [
      'upstream-site',
      owner,
      site.id,
      site.kind,
      site.origin,
      'connection',
    ],
    enabled,
    staleTime: 30000,
    retry: false,
    queryFn: () =>
      upstreamAction<{
        connected: boolean | null
        check_error_key?: string
        last_login_at?: number
        user_id?: number
      }>(site.id, 'connection', {
        origin: site.origin,
      }),
  }
}
export function useSiteConnection(site: UpstreamAccount, enabled: boolean) {
  const owner = useAuthStore((s) => s.auth.user?.id)
  return useQuery(connectionOptions(site, owner, enabled))
}
