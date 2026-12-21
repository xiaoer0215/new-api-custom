/*
Copyright (C) 2023-2026 QuantumNous
*/
import { SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog'
import { parseSidebarModulesAdmin } from '@/features/system-settings/maintenance/config'
import { useStatus } from '@/hooks/use-status'
import {
  ADMIN_PERMISSION_ACTIONS,
  ADMIN_PERMISSION_RESOURCES,
  hasPermission,
} from '@/lib/admin-permissions'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { DisplayGroups } from './display-groups'
import { QualityVisibilitySwitch } from './visibility-switch'

export function DisplaySettings() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const { status, isPlaceholderData } = useStatus()
  if (
    !user ||
    user.role < ROLE.ADMIN ||
    !hasPermission(
      user,
      ADMIN_PERMISSION_RESOURCES.CHANNEL,
      ADMIN_PERMISSION_ACTIONS.SENSITIVE_WRITE
    )
  ) {
    return null
  }

  // Administrators can always visit this page. Read the actual user setting.
  const config = parseSidebarModulesAdmin(
    status?.SidebarModulesAdmin as string | undefined
  ).console
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            variant='outline'
            size='sm'
            className='h-8 gap-1.5 text-xs'
            disabled={!status || isPlaceholderData}
          />
        }
      >
        <SlidersHorizontal aria-hidden className='size-3.5' />
        {t('Group quality display settings')}
      </DialogTrigger>
      <DialogContent className='grid-cols-[minmax(0,1fr)] sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('Group quality display settings')}</DialogTitle>
          <DialogDescription className='sr-only'>
            {t('Group quality')}
          </DialogDescription>
        </DialogHeader>
        <QualityVisibilitySwitch
          userVisible={config.group_quality}
          consoleEnabled={config.enabled}
        />
        <DisplayGroups userId={user.id} />
      </DialogContent>
    </Dialog>
  )
}
