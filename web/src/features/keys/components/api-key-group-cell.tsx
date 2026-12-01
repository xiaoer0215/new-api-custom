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
import { LockKeyhole, Shapes, Shuffle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { BadgeCell, TruncatedCell } from '@/components/data-table'
import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useMediaQuery } from '@/hooks'
import { handleServerError } from '@/lib/handle-server-error'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'
import { cn } from '@/lib/utils'

import { getApiKey, updateApiKey } from '../api'
import { ERROR_MESSAGES, SUCCESS_MESSAGES } from '../constants'
import type { ApiKey } from '../types'
import { ApiKeyGroupCombobox } from './api-key-group-combobox'
import { useApiKeys } from './api-keys-provider'
import {
  AutoGroupIcon,
  GroupRatioBadge,
  type GroupRatio,
} from './auto-group-visuals'

type ApiKeyGroupCellProps = {
  apiKey?: ApiKey
  groupOptions?: Array<{
    value: string
    label: string
    models: string[]
    ratio?: GroupRatio
    availability?: {
      rate: number
      buckets: Array<{ index: number; status: string; hasData: boolean }>
    }
  }>
  crossGroupRetry: boolean
  group: string
  ratio?: GroupRatio
  displayName?: string
  models?: string[]
  shouldReduceMotion: boolean
  locked?: boolean
}

export function ApiKeyGroupCell(props: ApiKeyGroupCellProps) {
  const { t } = useTranslation()
  const isMobile = useMediaQuery('(max-width: 640px)')
  const { triggerRefresh } = useApiKeys()
  const [saving, setSaving] = useState(false)

  const selectGroup = async (nextGroup: string) => {
    if (!props.apiKey || nextGroup === props.group || saving) return
    setSaving(true)
    try {
      const latest = await getApiKey(props.apiKey.id)
      if (!latest.success || !latest.data) {
        handleServerError(latest, t(ERROR_MESSAGES.UPDATE_FAILED))
        return
      }
      const key = latest.data
      const result = await updateApiKey({
        id: key.id,
        name: key.name,
        remain_quota: key.remain_quota,
        expired_time: key.expired_time,
        unlimited_quota: key.unlimited_quota,
        model_limits_enabled: key.model_limits_enabled,
        model_limits: key.model_limits ?? '',
        allow_ips: key.allow_ips ?? '',
        allow_user_quota_query: key.allow_user_quota_query ?? false,
        group: nextGroup,
        auto_groups: nextGroup === 'auto' ? (key.auto_groups ?? []) : [],
        cross_group_retry: nextGroup === 'auto' ? key.cross_group_retry : false,
      })
      if (!result.success) {
        handleServerError(result, t(ERROR_MESSAGES.UPDATE_FAILED))
        return
      }
      toast.success(t(SUCCESS_MESSAGES.API_KEY_UPDATED))
      triggerRefresh()
    } catch (error) {
      handleServerError(error, t(ERROR_MESSAGES.UPDATE_FAILED))
    } finally {
      setSaving(false)
    }
  }

  const group = props.group?.trim() || ''
  let display: React.ReactNode
  if (group !== 'auto') {
    const providers = new Map(
      [...(props.models ?? []), props.group, props.displayName ?? '']
        .map(resolveModelProvider)
        .filter((provider) => provider != null)
        .map((provider) => [provider.name, provider] as const)
    )
    const provider =
      providers.size === 1 ? [...providers.values()][0] : undefined
    const ratio =
      group && typeof props.ratio === 'number' ? props.ratio : undefined
    const iconLabel =
      provider?.label ??
      provider?.name ??
      (providers.size > 1 ? t('Blend') : t('Other'))
    let icon: React.ReactNode = <Shapes className='size-4' />
    if (provider?.icon) icon = getLobeIcon(provider.icon, 18)
    else if (providers.size > 1) icon = <Shuffle className='size-4' />
    const content = (
      <span className='inline-flex min-w-0 items-center gap-2'>
        {group && icon && (
          <span
            className='inline-flex size-5 shrink-0 items-center justify-center'
            role='img'
            aria-label={iconLabel}
          >
            {icon}
          </span>
        )}
        <GroupBadge
          group={props.group}
          label={props.displayName}
          ratio={ratio}
          ratioLabel={!group ? t('Inherited') : undefined}
        />
      </span>
    )
    display = props.apiKey ? (
      content
    ) : (
      <TruncatedCell
        className={isMobile ? 'w-full' : 'max-w-50'}
        tabIndex={0}
        tooltipContent={group || t('Follow user group')}
        tooltipClassName='break-all'
      >
        {content}
      </TruncatedCell>
    )
  } else {
    const content = (
      <>
        <AutoGroupIcon />
        <StatusBadge label={t('Cross-group')} variant='info' copyable={false} />
        <GroupRatioBadge
          ratio={props.ratio}
          isAuto
          compact
          shouldReduceMotion={props.shouldReduceMotion}
        />
      </>
    )
    display = props.apiKey ? (
      <span className='inline-flex items-center gap-2 text-xs'>{content}</span>
    ) : (
      <Tooltip>
        <TooltipTrigger
          render={
            <BadgeCell
              data-api-key-group-cell='auto'
              tabIndex={0}
              className={cn(
                'ml-0 gap-3 overflow-visible text-xs',
                isMobile ? 'w-full justify-between' : 'max-w-50'
              )}
            />
          }
        >
          {content}
        </TooltipTrigger>
        <TooltipContent>
          <span className='text-xs'>
            {t(
              'Automatically selects the best available group with circuit breaker mechanism'
            )}
          </span>
        </TooltipContent>
      </Tooltip>
    )
  }

  if (!props.apiKey || !props.groupOptions?.length || props.locked) {
    return props.locked ? (
      <span className='inline-flex min-w-0 items-center gap-1.5'>
        {display}
        <LockKeyhole
          className='text-muted-foreground size-3.5 shrink-0'
          aria-label={t('Locked')}
        />
      </span>
    ) : (
      display
    )
  }

  return (
    <ApiKeyGroupCombobox
      options={props.groupOptions.map((option) => ({
        ...option,
        ratio: option.ratio ?? undefined,
      }))}
      value={group}
      onValueChange={(nextGroup) => void selectGroup(nextGroup)}
      disabled={saving}
      selectionMode='dialog'
      compactTrigger
      triggerAriaLabel={`${t('Select a group')}: ${props.displayName || group || t('Follow user group')}`}
    />
  )
}
