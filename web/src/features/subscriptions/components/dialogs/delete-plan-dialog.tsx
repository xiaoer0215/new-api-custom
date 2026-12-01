import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import { deletePlan } from '../../api'
import { useSubscriptions } from '../subscriptions-provider'

export function DeletePlanDialog() {
  const { t } = useTranslation()
  const { open, setOpen, currentRow, triggerRefresh } = useSubscriptions()
  const mutation = useMutation({
    mutationFn: async (id: number) =>
      requireServerSuccess(await deletePlan(id)),
    onSuccess: () => {
      toast.success(t('Deleted successfully'))
      triggerRefresh()
      setOpen(null)
    },
    onError: (error) => handleServerError(error),
  })
  if (open !== 'delete' || !currentRow) return null
  return (
    <ConfirmDialog
      open
      onOpenChange={(value) => !value && !mutation.isPending && setOpen(null)}
      title={t('Delete plan')}
      desc={
        <div className='space-y-2'>
          <p className='font-medium break-all'>{currentRow.plan.title}</p>
          <p>
            {t(
              'Only plans without active subscriptions can be deleted. Historical subscriptions and orders will be retained.'
            )}
          </p>
        </div>
      }
      confirmText={t('Delete')}
      destructive
      isLoading={mutation.isPending}
      disabled={(currentRow.active_subscriptions ?? 0) > 0}
      handleConfirm={() => mutation.mutate(currentRow.plan.id)}
    />
  )
}
