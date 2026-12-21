/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'

type Props = {
  userVisible: boolean
  consoleEnabled: boolean
  onSaved?: (visible: boolean) => void
}

export function QualityVisibilitySwitch({
  userVisible,
  consoleEnabled,
  onSaved,
}: Props) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const visibility = useMutation({
    mutationFn: async (visible: boolean) => {
      const { data } = await api.put('/api/channel/quality/visibility', {
        visible,
      })
      if (!data.success) throw new Error(data.message)
    },
    onSuccess: async (_, visible) => {
      onSaved?.(visible)
      await client.invalidateQueries({ queryKey: ['status'] })
      void client.invalidateQueries({ queryKey: ['system-options'] })
      toast.success(t('Settings saved'))
    },
    onError: () => toast.error(t('Save failed')),
  })
  return (
    <div className='rounded-md border p-3'>
      <Label className='justify-between gap-3'>
        {t('Show group quality to users')}
        <Switch
          checked={
            consoleEnabled !== false &&
            (visibility.isPending ? visibility.variables : userVisible)
          }
          disabled={visibility.isPending || consoleEnabled === false}
          onCheckedChange={(visible) => visibility.mutate(visible)}
        />
      </Label>
      <p className='text-muted-foreground mt-1.5 text-xs leading-5'>
        {consoleEnabled === false
          ? t('Enable the console area in Sidebar modules first.')
          : t(
              'Turning this off hides the page and sidebar link for users. Administrators keep access.'
            )}
      </p>
    </div>
  )
}
