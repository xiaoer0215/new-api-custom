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
*/
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toIntlLocale } from '@/i18n/languages'
import { formatCredits } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import {
  executeQuotaCompensation,
  endGroupCompensation,
  endGroupCompensationBatch,
  getGroupCompensationGrants,
  getGroups,
  previewQuotaCompensation,
  type QuotaCompensationRequest,
} from '../api'

interface UserQuotaCompensationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCompleted: () => void
}

function toLocalInputValue(date: Date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return localDate.toISOString().slice(0, 16)
}

export function UserQuotaCompensationDialog(
  props: UserQuotaCompensationDialogProps
) {
  const { t, i18n } = useTranslation()
  const now = Date.now()
  const [start, setStart] = useState(
    toLocalInputValue(new Date(now - 24 * 60 * 60 * 1000))
  )
  const [end, setEnd] = useState(toLocalInputValue(new Date(now)))
  const [groups, setGroups] = useState<string[]>([])
  const [multiplier, setMultiplier] = useState('1.5')
  const [mode, setMode] = useState<'credits' | 'group'>('credits')
  const [targetGroup, setTargetGroup] = useState('')
  const [systemGroup, setSystemGroup] = useState('')
  const [reason, setReason] = useState('')
  const [showGrants, setShowGrants] = useState(false)
  const [grants, setGrants] = useState<
    Awaited<ReturnType<typeof getGroupCompensationGrants>>['items']
  >([])
  const [expiresAt, setExpiresAt] = useState(
    toLocalInputValue(new Date(now + 86400000))
  )
  const [ratePerSec, setRatePerSec] = useState('60')
  const [concurrency, setConcurrency] = useState('3')
  const [preview, setPreview] = useState<{
    count: number
    total_quota: number
  } | null>(null)
  const [batchId, setBatchId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const groupQuery = useQuery({
    queryKey: ['users', 'quota-compensation-groups'],
    queryFn: async () => requireServerSuccess(await getGroups()),
    enabled: props.open,
    staleTime: 5 * 60 * 1000,
  })

  const request = useMemo<QuotaCompensationRequest | null>(() => {
    const startTs = Math.floor(new Date(start).getTime() / 1000)
    const endTs = Math.floor(new Date(end).getTime() / 1000)
    const ratio = Number(multiplier)
    const rate = Number(ratePerSec)
    const workers = Number(concurrency)
    const expiry = Math.floor(new Date(expiresAt).getTime() / 1000)
    if (
      !Number.isFinite(startTs) ||
      !Number.isFinite(endTs) ||
      endTs <= startTs ||
      !Number.isFinite(ratio) ||
      ratio <= 0 ||
      ratio > 10 ||
      (mode === 'group' &&
        (!targetGroup ||
          !systemGroup ||
          !Number.isFinite(expiry) ||
          expiry <= Date.now() / 1000 ||
          !Number.isInteger(rate) ||
          rate < 0 ||
          rate > 100000 ||
          !Number.isInteger(workers) ||
          workers < 0 ||
          workers > 1000))
    ) {
      return null
    }
    return {
      mode,
      start: startTs,
      end: endTs,
      groups,
      multiplier: ratio,
      ...(mode === 'group'
        ? {
            target_group: targetGroup,
            system_group: systemGroup,
            ...(reason.trim() ? { reason: reason.trim() } : {}),
            expires_at: expiry,
            rpm: rate,
            request_concurrency: workers,
          }
        : {}),
    }
  }, [
    start,
    end,
    groups,
    multiplier,
    ratePerSec,
    concurrency,
    mode,
    targetGroup,
    systemGroup,
    reason,
    expiresAt,
  ])

  const update = (callback: () => void) => {
    callback()
    setPreview(null)
    setBatchId(null)
  }

  const handlePreview = async () => {
    if (!request) return
    setLoading(true)
    try {
      const result = await previewQuotaCompensation(request)
      setPreview({ count: result.count, total_quota: result.total_quota })
      setBatchId(crypto.randomUUID())
    } catch (error: unknown) {
      handleServerError(error, t('Unable to preview compensation'))
    } finally {
      setLoading(false)
    }
  }

  const loadGrants = async () => {
    try {
      setGrants((await getGroupCompensationGrants()).items)
      setShowGrants(true)
    } catch (error: unknown) {
      handleServerError(error, t('Unable to load compensation records'))
    }
  }

  const handleExecute = async () => {
    if (!request || !preview || !batchId) return
    setLoading(true)
    try {
      const result = await executeQuotaCompensation({
        ...request,
        batch_id: batchId,
      })
      const summary = t(
        'Compensation complete: {{granted}} granted, {{failed}} failed',
        result
      )
      if (result.failed > 0) toast.error(summary)
      else toast.success(summary)
      setPreview(null)
      setBatchId(null)
      props.onOpenChange(false)
      props.onCompleted()
    } catch (error: unknown) {
      handleServerError(error, t('Failed to run compensation'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Bulk quota compensation')}
      description={
        mode === 'group'
          ? t(
              'Create a unique route name. Its requests use channels from the selected system group with a separate rate and limits.'
            )
          : t(
              'Select groups and a usage window. Grant each eligible user their usage in that window multiplied by your rate.'
            )
      }
      contentClassName='sm:max-w-2xl'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button
            variant='outline'
            onClick={() => void loadGrants()}
            disabled={loading}
          >
            {t('Manage compensation')}
          </Button>
          <Button
            variant='outline'
            onClick={() => props.onOpenChange(false)}
            disabled={loading}
          >
            {t('Cancel')}
          </Button>
          {preview ? (
            <Button
              onClick={handleExecute}
              disabled={loading || preview.count === 0}
            >
              {loading ? t('Processing...') : t('Grant compensation')}
            </Button>
          ) : (
            <Button
              onClick={handlePreview}
              disabled={
                loading ||
                !request ||
                groupQuery.isLoading ||
                groupQuery.isError
              }
            >
              {loading ? t('Loading...') : t('Preview recipients')}
            </Button>
          )}
        </>
      }
    >
      <div
        className='flex gap-2'
        role='group'
        aria-label={t('Compensation type')}
      >
        <Button
          variant={mode === 'credits' ? 'default' : 'outline'}
          aria-pressed={mode === 'credits'}
          disabled={loading}
          onClick={() =>
            update(() => {
              setMode('credits')
              setMultiplier('1.5')
            })
          }
        >
          {t('Balance compensation')}
        </Button>
        <Button
          variant={mode === 'group' ? 'default' : 'outline'}
          aria-pressed={mode === 'group'}
          disabled={loading}
          onClick={() =>
            update(() => {
              setMode('group')
              setMultiplier('0.01')
            })
          }
        >
          {t('Temporary group compensation')}
        </Button>
      </div>
      <fieldset disabled={loading} className='grid gap-4 sm:grid-cols-2'>
        {mode === 'group' && (
          <p className='text-muted-foreground text-xs sm:col-span-2'>
            {t(
              'The time window selects users with recorded usage in that period. The end time is exclusive.'
            )}
          </p>
        )}
        <div className='space-y-2'>
          <Label htmlFor='compensation-start'>{t('Usage from')}</Label>
          <Input
            id='compensation-start'
            type='datetime-local'
            value={start}
            onChange={(event) => update(() => setStart(event.target.value))}
          />
        </div>
        <div className='space-y-2'>
          <Label htmlFor='compensation-end'>{t('Usage through')}</Label>
          <Input
            id='compensation-end'
            type='datetime-local'
            value={end}
            onChange={(event) => update(() => setEnd(event.target.value))}
          />
        </div>
        <div className='space-y-2 sm:col-span-2'>
          <Label htmlFor='compensation-groups'>{t('User Group')}</Label>
          <div
            id='compensation-groups'
            className='border-input bg-background grid max-h-36 grid-cols-2 gap-x-4 gap-y-2 overflow-y-auto rounded-md border p-3 text-sm sm:grid-cols-3'
          >
            {(groupQuery.data?.data ?? []).map((group) => (
              <label key={group} className='flex min-w-0 items-center gap-2'>
                <input
                  type='checkbox'
                  checked={groups.includes(group)}
                  onChange={(event) =>
                    update(() =>
                      setGroups((current) =>
                        event.target.checked
                          ? [...current, group]
                          : current.filter((item) => item !== group)
                      )
                    )
                  }
                  className='accent-primary size-4 shrink-0'
                />
                <span className='truncate'>{group}</span>
              </label>
            ))}
          </div>
          {groupQuery.isLoading && (
            <p className='text-muted-foreground text-xs'>{t('Loading...')}</p>
          )}
          {groupQuery.isError && (
            <p className='text-destructive text-xs'>
              {t('Unable to preview compensation')}
            </p>
          )}
          <p className='text-muted-foreground text-xs'>
            {groups.length
              ? t('{{count}} groups selected', { count: groups.length })
              : t('All groups')}
          </p>
        </div>
        <div className='space-y-2'>
          <Label htmlFor='compensation-multiplier'>
            {t('Compensation multiplier')}
          </Label>
          <Input
            id='compensation-multiplier'
            type='number'
            min='0.01'
            max='10'
            step='0.01'
            value={multiplier}
            onChange={(event) =>
              update(() => setMultiplier(event.target.value))
            }
          />
        </div>
        {mode === 'group' && (
          <>
            <div className='space-y-2'>
              <Label htmlFor='compensation-target'>
                {t('Compensation group')}
              </Label>
              <Input
                id='compensation-target'
                value={targetGroup}
                placeholder={t('Enter a unique route name')}
                onChange={(e) => update(() => setTargetGroup(e.target.value))}
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='compensation-system-group'>
                {t('System channel group')}
              </Label>
              <select
                id='compensation-system-group'
                value={systemGroup}
                onChange={(e) => update(() => setSystemGroup(e.target.value))}
                className='border-input bg-background h-9 w-full rounded-md border px-3 text-sm'
              >
                <option value=''>{t('Select group')}</option>
                {(groupQuery.data?.data ?? [])
                  .filter((g) => g !== 'auto')
                  .map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
              </select>
            </div>
            <div className='space-y-2 sm:col-span-2'>
              <Label htmlFor='compensation-reason'>
                {t('Reason (optional)')}
              </Label>
              <Input
                id='compensation-reason'
                maxLength={500}
                value={reason}
                placeholder={t('Add a short note for the user')}
                onChange={(e) => update(() => setReason(e.target.value))}
              />
            </div>
            <div className='space-y-2 sm:col-span-2'>
              <Label htmlFor='compensation-expiry'>{t('Expires at')}</Label>
              <Input
                id='compensation-expiry'
                type='datetime-local'
                value={expiresAt}
                onChange={(e) => update(() => setExpiresAt(e.target.value))}
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='compensation-rate'>
                {t('Requests per minute')}
              </Label>
              <Input
                id='compensation-rate'
                type='number'
                min='0'
                max='100000'
                value={ratePerSec}
                onChange={(event) =>
                  update(() => setRatePerSec(event.target.value))
                }
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='compensation-concurrency'>
                {t('Concurrent requests')}
              </Label>
              <Input
                id='compensation-concurrency'
                type='number'
                min='0'
                max='1000'
                value={concurrency}
                onChange={(event) =>
                  update(() => setConcurrency(event.target.value))
                }
              />
            </div>
            <p className='text-muted-foreground text-xs sm:col-span-2'>
              {t(
                'Limits apply per user to requests using this group, across API keys. Zero adds no extra limit. Existing account limits still apply.'
              )}
            </p>
          </>
        )}
      </fieldset>
      {preview && (
        <div className='bg-muted/50 border-border grid grid-cols-2 gap-3 rounded-md border p-3 text-sm'>
          <div>
            <div className='text-muted-foreground'>{t('Eligible users')}</div>
            <div className='font-semibold'>{preview.count}</div>
          </div>
          {mode === 'credits' && (
            <div>
              <div className='text-muted-foreground'>
                {t('Estimated total Credits')}
              </div>
              <div className='font-semibold'>
                {formatCredits(preview.total_quota)}
              </div>
            </div>
          )}
        </div>
      )}
      {showGrants && (
        <section
          aria-label={t('Manage compensation')}
          className='border-border max-h-72 space-y-2 overflow-y-auto border-t pt-3'
        >
          <h3 className='font-semibold'>{t('Compensated users')}</h3>
          {grants.map((grant) => (
            <div
              key={grant.id}
              className='flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm'
            >
              <div className='min-w-0'>
                <div className='font-medium'>
                  {t('User ID')}: {grant.user_id} - {grant.target_group}
                </div>
                <div className='text-muted-foreground text-xs'>
                  {grant.system_group} -{' '}
                  {new Date(grant.expires_at * 1000).toLocaleString(
                    toIntlLocale(i18n.language)
                  )}
                </div>
                {grant.reason && (
                  <div className='text-muted-foreground text-xs'>
                    {grant.reason}
                  </div>
                )}
              </div>
              {!grant.ended_at && grant.expires_at * 1000 > Date.now() && (
                <div className='flex gap-2'>
                  <Button
                    size='sm'
                    variant='outline'
                    onClick={async () => {
                      await endGroupCompensation(grant.id)
                      await loadGrants()
                    }}
                  >
                    {t('End compensation')}
                  </Button>
                  <Button
                    size='sm'
                    variant='outline'
                    onClick={async () => {
                      await endGroupCompensationBatch(grant.batch_id)
                      await loadGrants()
                    }}
                  >
                    {t('End this batch')}
                  </Button>
                </div>
              )}
              {(grant.ended_at || grant.expires_at * 1000 <= Date.now()) && (
                <span className='text-muted-foreground text-xs'>
                  {t('Ended')}
                </span>
              )}
            </div>
          ))}
          {!grants.length && (
            <p className='text-muted-foreground text-sm'>
              {t('No compensation records')}
            </p>
          )}
        </section>
      )}
    </Dialog>
  )
}
