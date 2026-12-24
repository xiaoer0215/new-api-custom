/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { Row } from '@tanstack/react-table'
import {
  Trash2,
  Edit,
  ExternalLink,
  ArrowRightLeft,
  Copy,
  Link,
  Loader2,
  Power,
} from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { DataTableRowActionMenu } from '@/components/data-table/core/row-action-menu'
import { Button } from '@/components/ui/button'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuShortcut,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useChatPresets } from '@/features/chat/hooks/use-chat-presets'
import { resolveChatUrl, type ChatPreset } from '@/features/chat/lib/chat-links'
import { sendToFluent } from '@/features/chat/lib/send-to-fluent'
import { useStatus } from '@/hooks/use-status'
import { getUserModels } from '@/lib/api'
import { encodeChannelConnectionInfo } from '@/lib/channel-connection-info'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { requirePasswordReveal, updateApiKeyStatus } from '../api'
import {
  API_KEY_STATUS,
  API_KEY_STATUSES,
  ERROR_MESSAGES,
  SUCCESS_MESSAGES,
} from '../constants'
import { buildAstrLinkImportUrl, getAstrLinkModelGroups } from '../lib'
import { apiKeySchema, type ApiKey } from '../types'
import { ApiKeyQuickStart } from './api-keys-cells'
import { useApiKeys } from './api-keys-provider'
import { useCompensationTokenIds } from './compensation-token'

function getServerAddress(): string {
  try {
    const raw = localStorage.getItem('status')
    if (raw) {
      const status = JSON.parse(raw)
      if (status.server_address) return status.server_address as string
    }
  } catch {
    /* empty */
  }
  return window.location.origin
}

export function ApiKeyStatusAction({
  apiKey,
  menu = false,
}: {
  apiKey: ApiKey
  menu?: boolean
}) {
  const { t } = useTranslation()
  const { triggerRefresh } = useApiKeys()
  const isEnabled = apiKey.status === API_KEY_STATUS.ENABLED
  const [isTogglingStatus, setIsTogglingStatus] = useState(false)
  const toggleLabel = isEnabled ? t('Disable') : t('Enable')
  const config = API_KEY_STATUSES[apiKey.status]
  if (!config) return <span>—</span>

  const handleToggleStatus = async (
    event?: React.MouseEvent<HTMLButtonElement>
  ) => {
    event?.stopPropagation()
    const newStatus = isEnabled
      ? API_KEY_STATUS.DISABLED
      : API_KEY_STATUS.ENABLED

    setIsTogglingStatus(true)
    try {
      const result = await updateApiKeyStatus(apiKey.id, newStatus)
      if (result.success) {
        const message = isEnabled
          ? t(SUCCESS_MESSAGES.API_KEY_DISABLED)
          : t(SUCCESS_MESSAGES.API_KEY_ENABLED)
        toast.success(message)
        triggerRefresh()
      } else {
        handleServerError(result, t(ERROR_MESSAGES.STATUS_UPDATE_FAILED))
      }
    } catch (error) {
      handleServerError(error, t(ERROR_MESSAGES.UNEXPECTED))
    } finally {
      setIsTogglingStatus(false)
    }
  }

  if (menu) {
    return (
      <DropdownMenuItem
        variant={isEnabled ? 'warning' : 'success'}
        disabled={isTogglingStatus}
        onClick={() => void handleToggleStatus()}
      >
        {toggleLabel}
        <DropdownMenuShortcut>
          <Power size={16} />
        </DropdownMenuShortcut>
      </DropdownMenuItem>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type='button'
            onClick={handleToggleStatus}
            disabled={isTogglingStatus}
            aria-label={toggleLabel}
            className={cn(
              'inline-flex min-h-7 cursor-pointer items-center justify-center gap-1.5 rounded text-[13px] whitespace-nowrap hover:underline focus-visible:ring-2 focus-visible:outline-none',
              isEnabled && 'text-success',
              config.variant === 'neutral' && 'text-muted-foreground',
              config.variant === 'danger' && 'text-destructive',
              config.variant === 'warning' && 'text-warning'
            )}
          />
        }
      >
        {isTogglingStatus ? (
          <Loader2 className='size-3 animate-spin' />
        ) : (
          <span aria-hidden className='size-1.5 rounded-full bg-current' />
        )}
        {t(config.label)}
      </TooltipTrigger>
      <TooltipContent>{toggleLabel}</TooltipContent>
    </Tooltip>
  )
}

type DataTableRowActionsProps<TData> = {
  row: Row<TData>
  mobile?: boolean
}

export function DataTableRowActions<TData>({
  row,
  mobile = false,
}: DataTableRowActionsProps<TData>) {
  const { t } = useTranslation()
  const apiKey = apiKeySchema.parse(row.original)
  const {
    setOpen,
    showAIHelper,
    showMagpie,
    setCurrentRow,
    triggerRefresh,
    setResolvedKey,
    resolveRealKey,
    revealKeyForCopy,
    loadingKeys,
  } = useApiKeys()
  const compensationTokenIds = useCompensationTokenIds()
  const isCompensationToken = compensationTokenIds.has(apiKey.id)
  const { status } = useStatus()
  const { chatPresets, serverAddress } = useChatPresets()
  const userGroup = useAuthStore((s) => s.auth.user?.group) ?? ''
  const [isOpeningAstrLink, setIsOpeningAstrLink] = useState(false)
  const isRealKeyLoading = Boolean(loadingKeys[apiKey.id])

  const systemName =
    (typeof status?.system_name === 'string' && status.system_name) ||
    (typeof status?.data?.system_name === 'string' &&
      status.data.system_name) ||
    ''

  const hasChatPresets = chatPresets.length > 0

  async function openImport(target: 'cc-switch' | 'magpie' | 'ai-helper') {
    const realKey = await resolveRealKey(apiKey.id, apiKey.key_reveal_policy)
    if (!realKey) return
    setResolvedKey(realKey)
    setCurrentRow(apiKey)
    setOpen(target)
  }

  const handleOpenAstrLink = useCallback(async () => {
    if (isOpeningAstrLink) return
    setIsOpeningAstrLink(true)
    try {
      const hasExplicitLimits =
        apiKey.model_limits_enabled &&
        Boolean(apiKey.model_limits?.split(',').some((item) => item.trim()))

      let modelsPromise: Promise<string[]>
      if (hasExplicitLimits) {
        modelsPromise = Promise.resolve([])
      } else {
        const groups = getAstrLinkModelGroups({
          tokenGroup: apiKey.group,
          autoGroups: apiKey.auto_groups,
          userGroup,
        })
        const request =
          groups === null
            ? getUserModels().then((res) => [res])
            : Promise.all(groups.map((group) => getUserModels(group)))
        modelsPromise = request
          .then((results) =>
            results.flatMap((res) =>
              res.success && Array.isArray(res.data) ? res.data : []
            )
          )
          .catch(() => [])
      }

      const [realKey, fetchedModels] = await Promise.all([
        resolveRealKey(apiKey.id, apiKey.key_reveal_policy),
        modelsPromise,
      ])
      if (!realKey) return

      const fallbackOrigin =
        typeof window !== 'undefined' ? window.location.origin : undefined
      const astrLinkUrl = buildAstrLinkImportUrl({
        serverAddress,
        apiKey: realKey,
        systemName,
        tokenName: apiKey.name,
        models: fetchedModels,
        modelLimitsEnabled: apiKey.model_limits_enabled,
        modelLimits: apiKey.model_limits,
        fallbackOrigin,
      })

      if (!astrLinkUrl) {
        toast.error(
          t('Invalid AstrLink import link. Please contact your administrator.')
        )
        return
      }

      if (typeof window === 'undefined') return

      try {
        window.open(astrLinkUrl, '_blank', 'noopener')
      } catch {
        window.location.href = astrLinkUrl
      }
    } finally {
      setIsOpeningAstrLink(false)
    }
  }, [
    isOpeningAstrLink,
    resolveRealKey,
    apiKey.id,
    apiKey.key_reveal_policy,
    apiKey.name,
    apiKey.group,
    apiKey.auto_groups,
    apiKey.model_limits_enabled,
    apiKey.model_limits,
    userGroup,
    serverAddress,
    systemName,
    t,
  ])

  const handleOpenChatPreset = useCallback(
    async (preset: ChatPreset) => {
      const realKey = await resolveRealKey(apiKey.id, apiKey.key_reveal_policy)
      if (!realKey) return

      if (preset.type === 'fluent') {
        const success = sendToFluent(realKey, serverAddress)
        if (success) {
          toast.success(t('Sent the API key to FluentRead.'))
        } else {
          toast.info(
            t(
              'FluentRead extension not detected. Please ensure it is installed and active.'
            )
          )
        }
        return
      }

      const resolvedUrl = resolveChatUrl({
        template: preset.url,
        apiKey: realKey,
        serverAddress,
      })

      if (!resolvedUrl) {
        toast.error(t('Invalid chat link. Please contact your administrator.'))
        return
      }

      if (typeof window === 'undefined') return

      try {
        window.open(resolvedUrl, '_blank', 'noopener')
      } catch {
        window.location.href = resolvedUrl
      }
    },
    [resolveRealKey, apiKey.id, apiKey.key_reveal_policy, serverAddress, t]
  )

  return (
    <div className='text-muted-foreground flex items-center justify-center gap-0.5'>
      {!mobile && <ApiKeyQuickStart apiKey={apiKey} />}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              tone='info'
              variant='ghost'
              size='icon-sm'
              onClick={() => {
                setCurrentRow(apiKey)
                setOpen('update')
              }}
              disabled={isCompensationToken}
              aria-label={t('Edit')}
            />
          }
        >
          <Edit />
        </TooltipTrigger>
        <TooltipContent>{t('Edit')}</TooltipContent>
      </Tooltip>

      <DataTableRowActionMenu
        ariaLabel={t('Open menu')}
        contentClassName='w-[200px]'
        modal={false}
      >
        <DropdownMenuItem
          variant='info'
          disabled={isRealKeyLoading}
          onClick={async () => {
            const realKey =
              apiKey.key_reveal_policy === 'password'
                ? await revealKeyForCopy(apiKey)
                : await resolveRealKey(apiKey.id, apiKey.key_reveal_policy)
            if (!realKey) return
            const ok = await copyToClipboard(realKey)
            if (ok) toast.success(t('Copied'))
          }}
        >
          {t('Copy Key')}
          <DropdownMenuShortcut>
            <Copy size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        {!mobile && <ApiKeyStatusAction apiKey={apiKey} menu />}
        {!mobile && showAIHelper && (
          <DropdownMenuItem
            disabled={isRealKeyLoading}
            onClick={() => openImport('ai-helper')}
          >
            {t('Import to AI Helper')}
            <DropdownMenuShortcut>
              <ArrowRightLeft size={16} />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        )}
        {!apiKey.key_reveal_policy && (
          <DropdownMenuItem
            onClick={async () => {
              const password = window.prompt(
                t(
                  'Enter your account login password to enable protected key retrieval'
                )
              )
              if (!password) return
              const result = await requirePasswordReveal(apiKey.id, password)
              if (result.success) {
                toast.success(t('Protected key retrieval enabled'))
                triggerRefresh()
              } else {
                handleServerError(
                  result,
                  t('Unable to enable protected key retrieval')
                )
              }
            }}
          >
            {t('Require login password to reveal')}
            <DropdownMenuShortcut>
              <Link size={16} />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          variant='info'
          disabled={isRealKeyLoading}
          onClick={async () => {
            const realKey = await resolveRealKey(
              apiKey.id,
              apiKey.key_reveal_policy
            )
            if (!realKey) return
            const connStr = encodeChannelConnectionInfo(
              realKey,
              getServerAddress()
            )
            const ok = await copyToClipboard(connStr)
            if (ok) toast.success(t('Copied'))
          }}
        >
          {t('Copy Connection Info')}
          <DropdownMenuShortcut>
            <Link size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        {!mobile && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={isRealKeyLoading || isOpeningAstrLink}
              onClick={handleOpenAstrLink}
            >
              {t('AstrLink')}
              <DropdownMenuShortcut>
                <ExternalLink size={16} aria-hidden='true' />
              </DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isRealKeyLoading}
              onClick={() => openImport('cc-switch')}
            >
              {t('CC Switch')}
              <DropdownMenuShortcut>
                <img
                  src='/sub2api-docs/agent-icons/cc-switch.png'
                  alt=''
                  className='size-4 object-contain'
                />
              </DropdownMenuShortcut>
            </DropdownMenuItem>
          </>
        )}
        {!mobile && showMagpie && (
          <DropdownMenuItem
            disabled={isRealKeyLoading}
            onClick={() => openImport('magpie')}
          >
            {t('Import to magpie')}
            <DropdownMenuShortcut>
              <img
                src='/sub2api-docs/agent-icons/magpie.svg'
                alt=''
                className='size-4 dark:invert'
              />
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        )}
        {hasChatPresets && mobile && <DropdownMenuSeparator />}
        {hasChatPresets && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t('Chat')}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {chatPresets.map((preset) => (
                <DropdownMenuItem
                  key={preset.id}
                  onClick={() => handleOpenChatPreset(preset)}
                >
                  {preset.name}
                  {preset.type !== 'web' && (
                    <DropdownMenuShortcut>
                      <ExternalLink size={16} />
                    </DropdownMenuShortcut>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant='destructive'
          onClick={() => {
            setCurrentRow(apiKey)
            setOpen('delete')
          }}
        >
          {t('Delete')}
          <DropdownMenuShortcut>
            <Trash2 size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      </DataTableRowActionMenu>
    </div>
  )
}
