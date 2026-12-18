/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Gift } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { formatCredits } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

type CompensationBenefits = {
  groups: {
    id: number
    target_group: string
    ratio: number
    expires_at: number
    rpm: number
    concurrency: number
    system_group: string
    reason: string
    token_id: number
  }[]
  receipts: { id: number; quota: number; created_at: number }[]
}

export function CompensationNotice() {
  const { t, i18n } = useTranslation()
  const userID = useAuthStore((s) => s.auth.user?.id)
  const queryClient = useQueryClient()
  const [tokenNames, setTokenNames] = useState<Record<number, string>>({})
  const [createdKeys, setCreatedKeys] = useState<Record<number, string>>({})
  const { data } = useQuery({
    queryKey: ['compensation-benefits', userID],
    enabled: Boolean(userID),
    staleTime: Infinity,
    queryFn: async () => {
      const response = await api.get('/api/user/self/compensation')
      return requireServerSuccess(response.data).data as CompensationBenefits
    },
  })

  useEffect(() => {
    if (!data?.groups.length) return
    const expiresAt =
      Math.min(...data.groups.map((group) => group.expires_at)) * 1000
    let timer: number
    const removeExpired = () => {
      window.clearTimeout(timer)
      if (document.hidden) return
      const remaining = expiresAt - Date.now()
      if (remaining > 0) {
        timer = window.setTimeout(
          removeExpired,
          Math.min(remaining, 2_147_483_647)
        )
        return
      }
      queryClient.setQueryData<CompensationBenefits>(
        ['compensation-benefits', userID],
        (current) =>
          current && {
            ...current,
            groups: current.groups.filter(
              (group) => group.expires_at * 1000 > Date.now()
            ),
          }
      )
      void queryClient.invalidateQueries({ queryKey: ['user-groups'] })
      if (
        data.groups.some(
          (group) => group.token_id && group.expires_at * 1000 <= Date.now()
        )
      ) {
        void queryClient.invalidateQueries({ queryKey: ['keys'] })
      }
    }
    document.addEventListener('visibilitychange', removeExpired)
    removeExpired()
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', removeExpired)
    }
  }, [data?.groups, queryClient, userID])

  if (!data || (!data.groups.length && !data.receipts.length)) return null
  const groups = data.groups.filter((g) => g.expires_at * 1000 > Date.now())
  if (!groups.length && !data.receipts.length) return null

  const date = (timestamp: number) =>
    new Date(timestamp * 1000).toLocaleString(toIntlLocale(i18n.language))

  const claim = async (grant: CompensationBenefits['groups'][number]) => {
    try {
      const response = await api.post(
        `/api/user/self/compensation/${grant.id}/claim`,
        {
          name:
            tokenNames[grant.id] ||
            t('Compensation token: {{group}}', { group: grant.target_group }),
        }
      )
      const token = requireServerSuccess(response.data).data as {
        id: number
        key: string
      }
      setCreatedKeys((current) => ({ ...current, [grant.id]: token.key }))
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['compensation-benefits', userID],
        }),
        queryClient.invalidateQueries({ queryKey: ['user-groups'] }),
        queryClient.invalidateQueries({ queryKey: ['tokens'] }),
        queryClient.invalidateQueries({ queryKey: ['keys'] }),
      ])
      toast.success(t('Compensation token created'))
    } catch (error: unknown) {
      handleServerError(error, t('Unable to create compensation token'))
    }
  }

  return (
    <details className='mx-3 my-2 shrink-0 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-950 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100'>
      <summary className='cursor-pointer font-medium'>
        <Gift className='mr-2 inline size-4' aria-hidden='true' />
        {t('Your compensation benefits')}
      </summary>
      <div className='mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1'>
        {groups.map((g) => (
          <div
            key={g.id}
            className='border border-blue-200/80 bg-white/70 px-3 py-2 dark:border-blue-900/80 dark:bg-blue-950/40'
          >
            <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
              <span className='font-semibold'>{g.target_group}</span>
              <span className='text-xs opacity-80'>
                {t(
                  'Compensation rate: {{group}} · {{ratio}}× · until {{date}}',
                  {
                    group: g.target_group,
                    ratio: g.ratio,
                    date: date(g.expires_at),
                  }
                )}
              </span>
            </div>
            <div className='mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs opacity-80'>
              <span>
                {t('Requests per minute')}: {g.rpm || t('Unlimited')}
              </span>
              <span>
                {t('Concurrent requests')}: {g.concurrency || t('Unlimited')}
              </span>
              {g.reason && (
                <span>
                  {t('Reason')}: {g.reason}
                </span>
              )}
            </div>
            <div className='mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]'>
              <Input
                aria-label={t('Compensation token name')}
                value={
                  tokenNames[g.id] ??
                  t('Compensation token: {{group}}', {
                    group: g.target_group,
                  })
                }
                onChange={(event) =>
                  setTokenNames((current) => ({
                    ...current,
                    [g.id]: event.target.value,
                  }))
                }
                maxLength={50}
                disabled={Boolean(g.token_id)}
              />
              <Button
                size='sm'
                onClick={() => void claim(g)}
                disabled={Boolean(g.token_id)}
              >
                {g.token_id
                  ? t('Compensation token created')
                  : t('Claim and create token')}
              </Button>
              {createdKeys[g.id] && (
                <code className='bg-background rounded-md px-2 py-1 text-xs break-all sm:col-span-2'>
                  {createdKeys[g.id]}
                </code>
              )}
            </div>
          </div>
        ))}
        {data.receipts.map((r) => (
          <p key={r.id}>
            {t('Compensation added: {{credits}} Credits · {{date}}', {
              credits: formatCredits(r.quota),
              date: date(r.created_at),
            })}
          </p>
        ))}
      </div>
    </details>
  )
}
