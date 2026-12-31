import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import { readAccountOps, useAccountMutation } from './account-api'

type Rule = {
  id: number
  name: string
  channel_id: number
  metric: 'error_rate' | 'latency'
  threshold: number
  window_minutes: number
  min_samples: number
  action: 'block' | 'pause' | 'reduce' | 'notify'
  priority: number
  cooldown_minutes: number
  enabled: boolean
  dry_run: boolean
  active: boolean
  revision: number
}

type AutomationData = {
  rules: Rule[]
  history: Array<{
    id: number
    name: string
    event: string
    reading: number
    created_at: number
    dry_run: boolean
  }>
  channels: Array<{ id: number; name: string; status: number }>
}

const emptyRule: Omit<Rule, 'id' | 'revision'> = {
  name: '',
  channel_id: 0,
  metric: 'error_rate',
  threshold: 20,
  window_minutes: 5,
  min_samples: 10,
  action: 'notify',
  priority: 10,
  cooldown_minutes: 15,
  enabled: false,
  dry_run: true,
  active: false,
}

export function OperationsAutomation() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [draft, setDraft] = useState(emptyRule)
  const query = useQuery({
    queryKey: ['operations-automation'],
    queryFn: () => readAccountOps<AutomationData>('account-ops/automation'),
  })
  const save = useAccountMutation('operations-automation')
  const release = useMutation({
    mutationFn: async (id: number) => {
      const response = await api.post(`/api/channel/account-ops/automation/${id}/release`)
      requireServerSuccess(response.data)
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['operations-automation'] })
      toast.success(t('Saved'))
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t('Operation failed')),
  })
  const data = query.data
  const update = <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))

  return (
    <section className='min-w-0 space-y-4'>
      <div>
        <h2 className='font-semibold'>{t('Operations automation')}</h2>
        <p className='text-muted-foreground text-sm'>
          {t('Apply channel actions from measured error rate or latency.')}
        </p>
      </div>
      <form
        className='grid min-w-0 gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-4'
        onSubmit={(event) => {
          event.preventDefault()
          if (!draft.name || !draft.channel_id) return
          save.mutate({ path: 'account-ops/automation', body: draft }, {
            onSuccess: () => {
              setDraft(emptyRule)
              void client.invalidateQueries({ queryKey: ['operations-automation'] })
            },
          })
        }}
      >
        <Input
          placeholder={t('Rule name')}
          value={draft.name}
          onChange={(event) => update('name', event.target.value)}
          required
        />
        <NativeSelect
          value={draft.channel_id}
          onChange={(event) => update('channel_id', Number(event.target.value))}
          required
        >
          <option value={0}>{t('Select channel')}</option>
          {(data?.channels ?? []).map((channel) => (
            <option key={channel.id} value={channel.id}>
              #{channel.id} {channel.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={draft.metric}
          onChange={(event) => update('metric', event.target.value as Rule['metric'])}
        >
          <option value='error_rate'>{t('Error rate')}</option>
          <option value='latency'>{t('Latency')}</option>
        </NativeSelect>
        <NativeSelect
          value={draft.action}
          onChange={(event) => update('action', event.target.value as Rule['action'])}
        >
          <option value='notify'>{t('Notify')}</option>
          <option value='reduce'>{t('Reduce weight')}</option>
          <option value='pause'>{t('Pause new sessions')}</option>
          <option value='block'>{t('Block channel')}</option>
        </NativeSelect>
        <Input
          type='number'
          min={0.01}
          value={draft.threshold}
          onChange={(event) => update('threshold', Number(event.target.value))}
          aria-label={t('Threshold')}
        />
        <Input
          type='number'
          min={1}
          value={draft.window_minutes}
          onChange={(event) => update('window_minutes', Number(event.target.value))}
          aria-label={t('Window minutes')}
        />
        <Input
          type='number'
          min={1}
          value={draft.min_samples}
          onChange={(event) => update('min_samples', Number(event.target.value))}
          aria-label={t('Minimum samples')}
        />
        <label className='flex items-center gap-2 text-sm'>
          <Switch checked={draft.enabled} onCheckedChange={(value) => update('enabled', value)} />
          {t('Enabled')}
        </label>
        <Button type='submit' disabled={save.isPending} className='sm:col-span-2 lg:col-span-4'>
          {t('Save rule')}
        </Button>
      </form>
      <div className='min-w-0 divide-y rounded-md border'>
        {(data?.rules ?? []).map((rule) => (
          <div key={rule.id} className='flex flex-wrap items-center justify-between gap-3 p-3 text-sm'>
            <div className='min-w-0'>
              <p className='font-medium break-words'>
                {rule.name} · #{rule.channel_id} · {t(rule.metric)}
              </p>
              <p className='text-muted-foreground text-xs'>
                {t(rule.action)} · {t('Threshold')} {rule.threshold} · {rule.window_minutes}m
              </p>
            </div>
            <div className='flex items-center gap-2'>
              <Badge variant={rule.enabled ? 'success' : 'secondary'}>
                {rule.enabled ? t('Enabled') : t('Disabled')}
              </Badge>
              {rule.active && <Badge variant='warning'>{t('Active')}</Badge>}
              {rule.active && (
                <Button size='sm' variant='outline' onClick={() => release.mutate(rule.id)}>
                  {t('Release')}
                </Button>
              )}
            </div>
          </div>
        ))}
        {!data?.rules.length && <p className='text-muted-foreground p-6 text-center text-sm'>{t('No data')}</p>}
      </div>
    </section>
  )
}
