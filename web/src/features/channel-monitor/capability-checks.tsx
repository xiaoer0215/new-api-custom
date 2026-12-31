import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

type CapabilityCheck = {
  feature: string
  model: string
  status: string
  evidence?: string
  http_code?: number
  tokens?: number
  recorded?: number
}

type CapabilityResponse = {
  models: string[]
  checks: CapabilityCheck[]
}

const FEATURES = [
  'stream',
  'nonempty',
  'tools',
  'structured',
  'vision',
  'long_context',
  'cache_read',
  'cache_write',
  'compact',
] as const

function statusTone(status: string) {
  if (status === 'passed') return 'success' as const
  if (status === 'failed' || status === 'unsupported') return 'destructive' as const
  return 'secondary' as const
}

export function CapabilityChecks({
  channelId,
  canTest,
}: {
  channelId: number
  canTest: boolean
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [model, setModel] = useState('')
  const query = useQuery({
    queryKey: ['channel-capabilities', channelId],
    queryFn: async () => {
      const response = await api.get<{ success: boolean; data?: CapabilityResponse }>(
        `/api/channel/quality/capabilities/${channelId}`
      )
      return requireServerSuccess(response.data)?.data as CapabilityResponse
    },
  })
  const run = useMutation({
    mutationFn: async (feature: string) => {
      const selected = model || query.data?.models?.[0]
      if (!selected) throw new Error(t('Select a model'))
      const response = await api.post(
        `/api/channel/quality/capabilities/${channelId}`,
        { model: selected, feature }
      )
      return requireServerSuccess(response.data)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['channel-capabilities', channelId],
      })
      toast.success(t('Capability check completed'))
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t('Request failed')),
  })
  const models = query.data?.models ?? []
  const selectedModel = model || models[0] || ''
  const checks = query.data?.checks ?? []

  return (
    <section className='space-y-3 rounded border p-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <h3 className='text-sm font-medium'>{t('Capability checks')}</h3>
          <p className='text-muted-foreground text-xs'>
            {t('Run a bounded upstream probe and store the result for this channel.')}
          </p>
        </div>
        <select
          aria-label={t('Model')}
          className='bg-background h-8 min-w-44 rounded border px-2 text-xs'
          value={selectedModel}
          onChange={(event) => setModel(event.target.value)}
          disabled={models.length === 0}
        >
          {models.length === 0 && <option value=''>{t('No models')}</option>}
          {models.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>
      {query.isPending && <p className='text-muted-foreground text-xs'>{t('Loading')}</p>}
      {query.isError && <p className='text-destructive text-xs'>{t('Failed to load data')}</p>}
      <div className='grid grid-cols-2 gap-2 @md:grid-cols-3'>
        {FEATURES.map((feature) => {
          const item = checks.find(
            (check) => check.feature === feature && check.model === selectedModel
          )
          return (
            <div
              key={feature}
              className='flex min-w-0 items-center justify-between gap-2 rounded border px-2 py-1.5'
            >
              <span className='truncate text-xs'>{t(feature)}</span>
              <Badge variant={statusTone(item?.status ?? 'unknown')}>
                {item?.status ? t(item.status) : t('Unknown')}
              </Badge>
              {canTest && (
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  className='shrink-0 px-1.5 text-xs'
                  disabled={!selectedModel || run.isPending}
                  onClick={() => run.mutate(feature)}
                >
                  {t('Run')}
                </Button>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
