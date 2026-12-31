import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Copy, Plus } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { formatBillingCurrencyFromQuota } from '@/lib/currency'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { generateAffiliateLink } from '../wallet/lib/affiliate'
import {
  type CampaignForm,
  campaignSchema,
  getCampaignReport,
  saveCampaign,
} from './lib/campaigns'

export function AffiliateCampaigns({ adminUserId }: { adminUserId?: number }) {
  const { t } = useTranslation()
  const actor = useAuthStore((state) => state.auth.user?.id)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<CampaignForm>()
  const readOnly = adminUserId !== undefined
  const report = useQuery({
    queryKey: ['affiliate-codes', actor, adminUserId],
    queryFn: () => getCampaignReport(adminUserId),
    enabled: open,
    gcTime: 0,
  })
  const save = useMutation({
    mutationFn: saveCampaign,
    retry: false,
    onSuccess() {
      setEditing(undefined)
      void report.refetch()
    },
  })
  const form = useForm<CampaignForm>({
    resolver: zodResolver(campaignSchema),
    mode: 'onChange',
    defaultValues: { id: 0, name: '', source: '', enabled: true },
  })
  const edit = (values: CampaignForm) => {
    save.reset()
    form.reset(values)
    setEditing(values)
  }
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(generateAffiliateLink(code))
      toast.success(t('Copied'))
    } catch {
      toast.error(t('Copy failed'))
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (save.isPending) return
        setOpen(next)
        if (!next) setEditing(undefined)
      }}
    >
      <DialogTrigger
        render={
          <Button
            type='button'
            variant={readOnly ? 'link' : 'outline'}
            size='sm'
            className={readOnly ? 'h-auto p-0 text-xs' : 'mt-3 w-full'}
          />
        }
      >
        {t('Referral codes')}
      </DialogTrigger>
      <DialogContent className='sm:max-w-2xl' showCloseButton={!save.isPending}>
        <DialogHeader className='pr-6'>
          <DialogTitle>
            {t('Referral codes')}
            {readOnly && ` · #${adminUserId}`}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Disabling a code stops new referrals. Existing referrals and commissions are kept.'
            )}
          </DialogDescription>
        </DialogHeader>
        {report.isPending && <div role='status'>{t('Loading...')}</div>}
        {report.isError && (
          <div role='alert' className='text-destructive'>
            {getServerErrorMessage(report.error)}
            <Button variant='link' onClick={() => void report.refetch()}>
              {t('Retry')}
            </Button>
          </div>
        )}
        {report.data && !editing && (
          <>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='text-muted-foreground text-sm'>
                {t('Lifetime earnings')} ·{' '}
                <strong className='text-foreground'>
                  {formatBillingCurrencyFromQuota(report.data.history_quota)}
                </strong>
                {report.data.adjustment_quota !== 0 && (
                  <div className='mt-1 text-xs'>
                    {t('Other adjustments')} ·{' '}
                    {formatBillingCurrencyFromQuota(
                      report.data.adjustment_quota
                    )}
                  </div>
                )}
              </div>
              {!readOnly && (
                <Button
                  size='sm'
                  onClick={() =>
                    edit({ id: 0, name: '', source: '', enabled: true })
                  }
                >
                  <Plus />
                  {t('Create referral code')}
                </Button>
              )}
            </div>
            <ul className='max-h-[55dvh] min-w-0 divide-y overflow-y-auto overscroll-contain rounded-md border'>
              {report.data.items.map((row) => (
                <li key={row.id} className='space-y-3 p-3'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <div className='min-w-0'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <span className='font-medium break-all'>
                          {row.id === 0
                            ? t('Default and historical links')
                            : row.name}
                        </span>
                        {!row.enabled && (
                          <Badge variant='secondary'>{t('Disabled')}</Badge>
                        )}
                      </div>
                      <div className='text-muted-foreground mt-1 text-xs break-all'>
                        <code>{row.code}</code>
                        {row.source && (
                          <span>
                            {' '}
                            · {t('Source')} · {row.source}
                          </span>
                        )}
                      </div>
                    </div>
                    {!readOnly && (
                      <div className='flex items-center gap-2'>
                        {row.enabled && row.code && (
                          <Button
                            variant='outline'
                            size='icon-sm'
                            aria-label={`${t('Copy referral link')} ${row.name || t('Default')}`}
                            onClick={() => void copy(row.code)}
                          >
                            <Copy />
                          </Button>
                        )}
                        {row.id > 0 && (
                          <Button
                            variant='outline'
                            size='sm'
                            onClick={() => edit(row)}
                          >
                            {t('Edit')}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  <dl className='grid min-w-0 grid-cols-3 gap-2 text-sm tabular-nums'>
                    {[
                      [t('Invited users'), row.invite_count],
                      [
                        t('Commissionable top-ups'),
                        formatBillingCurrencyFromQuota(row.top_up_quota),
                      ],
                      [
                        t('Net commission'),
                        formatBillingCurrencyFromQuota(row.commission_quota),
                      ],
                    ].map(([label, amount]) => (
                      <div className='min-w-0' key={label}>
                        <dt className='text-muted-foreground text-xs'>
                          {label}
                        </dt>
                        <dd className='mt-1 break-all'>{amount}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
        {editing && !readOnly && (
          <form
            className='grid min-w-0 gap-4'
            onSubmit={form.handleSubmit((data) => save.mutate(data))}
          >
            <div className='grid gap-2'>
              <Label htmlFor='campaign-name'>{t('Name')}</Label>
              <Input
                id='campaign-name'
                {...form.register('name')}
                maxLength={48}
                required
                autoFocus
                aria-invalid={!!form.formState.errors.name}
              />
            </div>
            <div className='grid gap-2'>
              <Label htmlFor='campaign-source'>{t('Source')}</Label>
              <Input
                id='campaign-source'
                {...form.register('source')}
                maxLength={48}
              />
            </div>
            <div className='flex items-center justify-between gap-2'>
              <Label htmlFor='campaign-enabled'>{t('Enabled')}</Label>
              <Controller
                name='enabled'
                control={form.control}
                render={({ field }) => (
                  <Switch
                    id='campaign-enabled'
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
            </div>
            {save.isError && (
              <div className='text-destructive' role='alert'>
                {getServerErrorMessage(save.error)}
              </div>
            )}
            <div className='flex flex-wrap justify-end gap-2'>
              <Button
                type='button'
                variant='outline'
                disabled={save.isPending}
                onClick={() => setEditing(undefined)}
              >
                {t('Cancel')}
              </Button>
              <Button
                type='submit'
                disabled={!form.formState.isValid || save.isPending}
              >
                {t('Save')}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
