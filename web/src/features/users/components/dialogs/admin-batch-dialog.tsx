import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { getAdminPlans } from '@/features/subscriptions/api'
import {
  getServerErrorMessage,
  requireServerSuccess,
} from '@/lib/server-error-message'

import {
  batchChange,
  batchFormSchema,
  type BatchChange,
  type BatchForm,
  type BatchMode,
  type BatchResult,
  pendingBatchItems,
  submitBatch,
} from '../../lib/admin-batch'
import { AdminBatchResults } from './admin-batch-results'

interface Props {
  mode: BatchMode
  ids: number[]
  onClose: () => void
}

export function AdminBatchDialog({ mode, ids, onClose }: Props) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const form = useForm<BatchForm>({
    resolver: zodResolver(batchFormSchema),
    mode: 'onChange',
    defaultValues: {
      action: mode === 'subscriptions' ? 'extend' : mode,
      concurrency_limit: '',
      rate_limit_rpm: '',
      access_restricted: '',
      block_topup: '',
      plan_id: '',
      days: '30',
    },
  })
  const action = useWatch({ control: form.control, name: 'action' })
  const restrictAccess = useWatch({
    control: form.control,
    name: 'access_restricted',
  })
  const [review, setReview] = useState<{
    change: BatchChange
    batch: BatchResult
    executed: boolean
  }>()
  const plans = useQuery({
    queryKey: ['admin-batch-plans'],
    queryFn: async () => requireServerSuccess(await getAdminPlans()).data ?? [],
    enabled: mode === 'grant',
  })
  const pending = review ? pendingBatchItems(review.batch, review.executed) : []
  const mutation = useMutation({
    mutationFn: (change: BatchChange) =>
      submitBatch(
        change,
        review ? pending.map((item) => item.target_id) : ids,
        review?.batch
      ),
    onSuccess(batch, change) {
      setReview({ change, batch, executed: Boolean(review) })
      if (review) {
        void queryClient.invalidateQueries({ queryKey: ['users'] })
        void queryClient.invalidateQueries({ queryKey: ['admin-subscribers'] })
      }
    },
    retry: false,
  })
  const actions = {
    limits: t('Batch limits'),
    grant: t('Assign subscriptions'),
    extend: t('Extend subscriptions'),
    reset: t('Reset subscription quota'),
    revoke: t('Revoke subscriptions'),
  }
  const permissions = [
    { value: '', label: t('Unchanged') },
    { value: 'true', label: t('Enabled') },
    { value: 'false', label: t('Disabled') },
  ]
  const error = mutation.error ?? plans.error
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose()
      }}
    >
      <DialogContent
        className='sm:max-w-xl'
        showCloseButton={!mutation.isPending}
      >
        <DialogHeader className='pr-6'>
          <DialogTitle>{actions[action]}</DialogTitle>
          <DialogDescription>
            {t('{{count}} selected', { count: ids.length })}
            {mode === 'limits' && !review && <> · {t('0 means unlimited')}</>}
          </DialogDescription>
        </DialogHeader>
        {review ? (
          <AdminBatchResults {...review} />
        ) : (
          <form
            id='admin-batch'
            className='grid min-w-0 gap-4'
            onSubmit={form.handleSubmit((values) =>
              mutation.mutate(batchChange(values))
            )}
          >
            <fieldset
              disabled={mutation.isPending}
              className='grid min-w-0 gap-4 sm:grid-cols-2'
            >
              {mode === 'limits' && (
                <>
                  {(['concurrency_limit', 'rate_limit_rpm'] as const).map(
                    (field) => (
                      <div className='grid min-w-0 gap-2' key={field}>
                        <Label htmlFor={field}>
                          {field === 'concurrency_limit'
                            ? t('Concurrent requests')
                            : t('Requests per minute')}
                        </Label>
                        <Input
                          {...form.register(field)}
                          id={field}
                          type='number'
                          min={0}
                          max={field === 'concurrency_limit' ? 1000 : 1000000}
                          aria-invalid={Boolean(form.formState.errors[field])}
                          placeholder={t('Unchanged')}
                        />
                      </div>
                    )
                  )}
                  {(['access_restricted', 'block_topup'] as const).map(
                    (key) => (
                      <div className='grid min-w-0 gap-2' key={key}>
                        <Label htmlFor={key}>
                          {key === 'access_restricted'
                            ? t('Restrict account access')
                            : t('Block top-ups')}
                        </Label>
                        <Controller
                          control={form.control}
                          name={key}
                          render={({ field }) => (
                            <Select
                              items={permissions}
                              value={field.value}
                              onValueChange={(v) => field.onChange(v ?? '')}
                            >
                              <SelectTrigger id={key} className='w-full'>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {permissions.map((item) => (
                                  <SelectItem
                                    key={item.value}
                                    value={item.value}
                                  >
                                    {item.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </div>
                    )
                  )}
                  {restrictAccess === 'true' && (
                    <p className='text-muted-foreground text-xs sm:col-span-2'>
                      {t(
                        'Blocks all API calls, token creation, and top-ups for this user.'
                      )}
                    </p>
                  )}
                </>
              )}
              {mode === 'grant' && (
                <Controller
                  control={form.control}
                  name='plan_id'
                  render={({ field }) => (
                    <Combobox
                      className='w-full sm:col-span-2'
                      value={field.value}
                      onValueChange={(value) => field.onChange(value ?? '')}
                      placeholder={t('Select subscription plan')}
                      aria-label={t('Select subscription plan')}
                      disabled={plans.isPending || mutation.isPending}
                      options={(plans.data ?? [])
                        .filter(({ plan }) => plan.enabled)
                        .map(({ plan }) => ({
                          label: `${plan.title} #${plan.id}`,
                          value: String(plan.id),
                        }))}
                    />
                  )}
                />
              )}
              {mode === 'subscriptions' && (
                <>
                  <div
                    className='flex flex-wrap gap-2 sm:col-span-2'
                    role='group'
                    aria-label={t('Action')}
                  >
                    {(['extend', 'reset', 'revoke'] as const).map((choice) => (
                      <Button
                        key={choice}
                        type='button'
                        variant={choice === action ? 'default' : 'outline'}
                        aria-pressed={choice === action}
                        onClick={() =>
                          form.setValue('action', choice, {
                            shouldValidate: true,
                          })
                        }
                      >
                        {actions[choice]}
                      </Button>
                    ))}
                  </div>
                  {action === 'extend' && (
                    <div className='grid gap-2 sm:col-span-2'>
                      <Label htmlFor='batch-days'>
                        {t('Extension days')} (1–3650)
                      </Label>
                      <Input
                        id='batch-days'
                        type='number'
                        required
                        min={1}
                        max={3650}
                        {...form.register('days')}
                      />
                    </div>
                  )}
                </>
              )}
            </fieldset>
          </form>
        )}
        {ids.length > 100 && (
          <div role='alert' className='text-destructive'>
            {t('Select up to 100 records')}
          </div>
        )}
        {error && (
          <div role='alert' className='text-destructive break-words'>
            {getServerErrorMessage(error)}
            {plans.isError && (
              <Button variant='link' onClick={() => void plans.refetch()}>
                {t('Retry')}
              </Button>
            )}
          </div>
        )}
        <DialogFooter>
          <Button
            variant='outline'
            onClick={onClose}
            disabled={mutation.isPending}
          >
            {review?.executed ? t('Done') : t('Cancel')}
          </Button>
          {review && !review.executed && !mutation.isError && (
            <Button
              variant='outline'
              disabled={mutation.isPending}
              onClick={() => setReview(undefined)}
            >
              {t('Edit')}
            </Button>
          )}
          {review ? (
            pending.length > 0 && (
              <Button
                variant={action === 'revoke' ? 'destructive' : 'default'}
                disabled={mutation.isPending}
                onClick={() => mutation.mutate(review.change)}
              >
                {review.executed
                  ? t('Retry failed only')
                  : t('Apply selected changes')}{' '}
                ({pending.length})
              </Button>
            )
          ) : (
            <Button
              type='submit'
              form='admin-batch'
              disabled={
                mutation.isPending ||
                !form.formState.isValid ||
                ids.length > 100
              }
            >
              {t('Preview')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
