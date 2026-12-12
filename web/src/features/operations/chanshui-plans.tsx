import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  hasPermission,
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
} from '@/lib/admin-permissions'
import { api } from '@/lib/api'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { channelLabel } from './channel-label'

type Schedule = {
  enabled: boolean
  interval_hours: number
  plans:
    | {
        channel_id: number
        name: string
        group_names: string
        model: string
      }[]
    | null
}
export function ChanshuiPlans() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const editable = hasPermission(
    user,
    ADMIN_PERMISSION_RESOURCES.CHANNEL,
    ADMIN_PERMISSION_ACTIONS.SENSITIVE_WRITE
  )
  const query = useQuery({
    queryKey: ['chanshui-plans', user?.id],
    refetchInterval: 15000,
    queryFn: async () =>
      requireServerSuccess(
        (await api.get('/api/channel/quality/chanshui-plans')).data
      ).data as Schedule,
  })
  return (
    <section className='min-w-0 space-y-2'>
      <h2 className='font-semibold'>{t('Scheduled channel tests')}</h2>
      {query.isError && (
        <div role='alert'>
          {getServerErrorMessage(query.error)}{' '}
          <Button variant='outline' onClick={() => void query.refetch()}>
            {t('Retry')}
          </Button>
        </div>
      )}
      {query.data && (
        <ScheduleControls
          key={`${query.data.enabled}:${query.data.interval_hours}`}
          schedule={query.data}
          editable={editable}
        />
      )}
    </section>
  )
}

function ScheduleControls({
  schedule,
  editable,
}: {
  schedule: Schedule
  editable: boolean
}) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const [hours, setHours] = useState(String(schedule.interval_hours || 24))
  const [confirm, setConfirm] = useState(false)
  const valid =
    Number.isInteger(Number(hours)) &&
    Number(hours) >= 1 &&
    Number(hours) <= 8760
  const mutation = useMutation({
    mutationFn: async (enabled: boolean) =>
      requireServerSuccess(
        (
          await api.put(`/api/channel/quality/chanshui-plans/schedule`, {
            enabled,
            interval_hours: valid
              ? Number(hours)
              : schedule.interval_hours || 24,
            confirmed: enabled,
          })
        ).data
      ),
    onSuccess: async () => {
      setConfirm(false)
      await cache.invalidateQueries({ queryKey: ['chanshui-plans'] })
    },
  })
  return (
    <div className='flex flex-wrap items-center gap-4 rounded-lg border p-3 text-sm'>
      <label className='flex items-center gap-2'>
        <Switch
          checked={schedule.enabled}
          disabled={
            !editable || mutation.isPending || (!valid && !schedule.enabled)
          }
          onCheckedChange={(on) =>
            on ? setConfirm(true) : mutation.mutate(false)
          }
        />
        {t('Enable scheduled inspection')}
      </label>
      <label className='grid gap-1 text-xs'>
        {t('Test interval (hours)')}
        <Input
          className='w-24'
          type='number'
          min={1}
          max={8760}
          value={hours}
          disabled={!editable || mutation.isPending}
          onChange={(e) => setHours(e.target.value)}
        />
      </label>
      {editable && Number(hours) !== schedule.interval_hours && (
        <Button
          size='sm'
          variant='outline'
          disabled={!valid || mutation.isPending}
          onClick={() => mutation.mutate(schedule.enabled)}
        >
          {t('Save')}
        </Button>
      )}
      <div className='text-muted-foreground basis-full'>
        {(schedule.plans ?? [])
          .map(
            (p) =>
              `${channelLabel(p.channel_id, p.name, p.group_names)} · ${p.model}`
          )
          .join(' / ') || t('No data yet')}
      </div>
      {mutation.isError && (
        <p role='alert' className='text-destructive basis-full'>
          {getServerErrorMessage(mutation.error)}
        </p>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Enable scheduled inspection')}</DialogTitle>
            <DialogDescription>
              {t(
                'Send the upstream URL and API key for {{channel}} to chanshui.dev to test the selected model? The test may incur usage charges.',
                { channel: t('All channels') }
              )}
            </DialogDescription>
          </DialogHeader>
          <p>
            {t('Test interval (hours)')} · {hours}
          </p>
          <DialogFooter>
            <Button variant='outline' onClick={() => setConfirm(false)}>
              {t('Cancel')}
            </Button>
            <Button
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(true)}
            >
              {t('Confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
