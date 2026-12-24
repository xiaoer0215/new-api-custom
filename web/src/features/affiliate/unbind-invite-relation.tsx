import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { formatTimestampToDate } from '@/lib/format'
import { getServerErrorMessage } from '@/lib/server-error-message'

import { unbindAdminAffiliateInviteRelation } from '../wallet/api'
import type { AffiliateInvitee } from '../wallet/types'

export function UnbindInviteRelation(props: {
  relation: AffiliateInvitee
  onUnbound: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const row = props.relation
  const unbind = useMutation({
    meta: { errorToast: false },
    mutationFn: async () => {
      const result = await unbindAdminAffiliateInviteRelation(
        row.inviter_id,
        row.invitee_id
      )
      if (!result.success) throw new Error(result.message || t('Unbind failed'))
    },
    onSuccess: () => {
      setOpen(false)
      toast.success(t('Unbound successfully'))
      props.onUnbound()
    },
  })

  if ((row.unbound_at ?? 0) > 0 || unbind.isSuccess) {
    return (
      <div className='flex flex-col items-end gap-1'>
        <Badge variant='secondary'>{t('Unbound')}</Badge>
        {row.unbound_at ? (
          <span className='text-muted-foreground text-xs'>
            {formatTimestampToDate(row.unbound_at)}
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <>
      <Button
        type='button'
        variant='destructive'
        size='sm'
        className='max-sm:h-9'
        aria-haspopup='dialog'
        onClick={() => {
          unbind.reset()
          setOpen(true)
        }}
      >
        {t('Unbind')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!unbind.isPending) setOpen(next)
        }}
        title={t('Unbind this referral?')}
        desc={t(
          'The inviter will stop earning commission on this user’s future recharges. The invitation history and existing commissions, including held earnings, will be kept.'
        )}
        destructive
        isLoading={unbind.isPending}
        confirmText={
          <>
            {unbind.isPending && <Spinner />}
            {t('Confirm Unbind')}
          </>
        }
        handleConfirm={() => unbind.mutate()}
      >
        <dl className='bg-muted/40 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-md border p-3 text-sm'>
          <dt className='text-muted-foreground'>{t('Inviter')}</dt>
          <dd className='text-right font-medium wrap-anywhere'>
            {row.inviter_display_name || row.inviter_username} #{row.inviter_id}
          </dd>
          <dt className='text-muted-foreground'>{t('Invitee')}</dt>
          <dd className='text-right font-medium wrap-anywhere'>
            {row.invitee_display_name || row.invitee_username} #{row.invitee_id}
          </dd>
        </dl>
        {unbind.isError && (
          <p role='alert' className='text-destructive text-sm wrap-anywhere'>
            {getServerErrorMessage(unbind.error, t('Unbind failed'))}
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}
