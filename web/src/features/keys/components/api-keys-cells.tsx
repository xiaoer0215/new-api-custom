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
import {
  ArrowRightLeft,
  Check,
  Copy,
  Loader2,
  SquareTerminal,
} from 'lucide-react'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { BadgeCell } from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { formatQuota } from '@/lib/format'

import type { ApiKey } from '../types'
import { useApiKeys } from './api-keys-provider'

export function ApiKeyCell({ apiKey }: { apiKey: ApiKey }) {
  const { t } = useTranslation()
  const {
    resolveRealKey,
    revealKeyForCopy,
    resolvedKeys,
    loadingKeys,
    copiedKeyId,
    markKeyCopied,
  } = useApiKeys()

  const isLoading = !!loadingKeys[apiKey.id]
  const isOneTimeReveal =
    apiKey.key_reveal_once || apiKey.key_reveal_policy === 'once'
  const resolvedFullKey = resolvedKeys[apiKey.id]
  const isCopied = copiedKeyId === apiKey.id

  const handleCopy = useCallback(async () => {
    const cachedKey =
      apiKey.key_reveal_policy === 'password' ? undefined : resolvedFullKey
    const realKey =
      cachedKey ||
      (apiKey.key_reveal_policy === 'password'
        ? await revealKeyForCopy(apiKey)
        : await resolveRealKey(apiKey.id, apiKey.key_reveal_policy))
    if (!realKey) return

    const ok = await copyToClipboard(realKey)
    if (ok) {
      markKeyCopied(apiKey.id)
      toast.success(t('Copied!'))
    } else {
      toast.error(t('Failed to copy API key'))
    }
  }, [
    resolvedFullKey,
    resolveRealKey,
    revealKeyForCopy,
    apiKey,
    markKeyCopied,
    t,
  ])

  let copyIcon = <Copy className='size-3.5' />
  let copyTooltip = t('Copy API key')
  if (isOneTimeReveal) {
    copyTooltip = t(
      'Copy and import are available only for a limited time after creation.'
    )
  }
  if (isLoading) {
    copyIcon = <Loader2 className='size-3.5 animate-spin' />
    copyTooltip = t('Loading...')
  } else if (isCopied) {
    copyIcon = <Check className='text-success size-3.5' />
    copyTooltip = t('Copied!')
  }

  return (
    <div className='flex min-w-0 items-center justify-center gap-1'>
      <code className='truncate text-xs tabular-nums'>
        sk-***{apiKey.key?.length >= 8 ? apiKey.key.slice(-4) : ''}
      </code>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant='ghost'
              size='icon-sm'
              onClick={handleCopy}
              disabled={isLoading}
            />
          }
        >
          {copyIcon}
          <span className='sr-only'>{t('Copy')}</span>
        </TooltipTrigger>
        <TooltipContent>{copyTooltip}</TooltipContent>
      </Tooltip>
    </div>
  )
}

export function ApiKeyQuickStart({ apiKey }: { apiKey: ApiKey }) {
  const { t } = useTranslation()
  const {
    setOpen,
    showAIHelper,
    showMagpie,
    setCurrentRow,
    setResolvedKey,
    resolveRealKey,
    resolvedKeys,
    loadingKeys,
  } = useApiKeys()
  const isLoading = !!loadingKeys[apiKey.id]
  const resolvedFullKey = resolvedKeys[apiKey.id]
  const handleImport = useCallback(
    async (target: 'cc-switch' | 'magpie' | 'ai-helper') => {
      const cachedKey =
        apiKey.key_reveal_policy === 'password' ? undefined : resolvedFullKey
      const realKey =
        cachedKey || (await resolveRealKey(apiKey.id, apiKey.key_reveal_policy))
      if (!realKey) return
      setResolvedKey(realKey)
      setCurrentRow(apiKey)
      setOpen(target)
    },
    [
      apiKey,
      resolvedFullKey,
      resolveRealKey,
      setCurrentRow,
      setOpen,
      setResolvedKey,
    ]
  )

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            size='sm'
            variant='ghost'
            aria-label={t('Quick start')}
            title={t('Quick start')}
            className='text-primary gap-1 px-1 text-[13px] font-medium'
          />
        }
      >
        <SquareTerminal aria-hidden />
        <span>{t('Connect key')}</span>
      </PopoverTrigger>
      <PopoverContent className='w-fit max-w-[90vw] flex-row flex-wrap gap-2 p-2'>
        {showAIHelper && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant='outline'
                  size='sm'
                  className='h-7 shrink-0 rounded-md px-1.5 text-xs'
                  onClick={() => handleImport('ai-helper')}
                  disabled={isLoading}
                />
              }
            >
              <ArrowRightLeft className='size-3.5' />
              <span>{t('AI Helper')}</span>
            </TooltipTrigger>
            <TooltipContent>{t('Import to AI Helper')}</TooltipContent>
          </Tooltip>
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant='outline'
                size='sm'
                className='h-7 shrink-0 rounded-md px-1.5 text-xs'
                onClick={() => handleImport('cc-switch')}
                disabled={isLoading}
              />
            }
          >
            <img
              src='/sub2api-docs/agent-icons/cc-switch.png'
              alt=''
              className='size-3.5 object-contain'
            />
            <span>{t('CC Switch')}</span>
          </TooltipTrigger>
          <TooltipContent>{t('Import to CC Switch')}</TooltipContent>
        </Tooltip>
        {showMagpie && (
          <Button
            variant='outline'
            size='sm'
            className='h-7 px-1.5 text-xs'
            aria-label={t('Import to magpie')}
            title={t('Import to magpie')}
            onClick={() => handleImport('magpie')}
            disabled={isLoading}
          >
            <img
              src='/sub2api-docs/agent-icons/magpie.svg'
              alt=''
              className='size-3.5 dark:invert'
            />
            magpie
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}

type ApiKeyRestrictionProps = {
  apiKey: ApiKey
  detailsTrigger?: 'hover' | 'click'
}

export function UnlimitedQuotaBadge({ used }: { used: number }) {
  const { t } = useTranslation()
  const formattedUsed = formatQuota(used)

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type='button'
            className='focus-visible:ring-ring/50 -ml-1.5 cursor-help rounded-md focus-visible:ring-[3px] focus-visible:outline-none'
            aria-label={`${t('Unlimited')}; ${t('Used:')} ${formattedUsed}`}
          />
        }
      >
        <StatusBadge
          label={t('Unlimited')}
          variant='neutral'
          copyable={false}
        />
      </PopoverTrigger>
      <PopoverContent className='w-auto p-2' side='top'>
        <span className='text-xs'>
          {t('Used:')} {formattedUsed}
        </span>
      </PopoverContent>
    </Popover>
  )
}

export function ModelLimitsCell(props: ApiKeyRestrictionProps) {
  const { t } = useTranslation()
  const models = props.apiKey.model_limits_enabled
    ? (props.apiKey.model_limits || '').split(',').filter(Boolean)
    : []

  return (
    <ApiKeyRestrictionCell
      items={models}
      label={t('{{count}} models', { count: models.length })}
      title={t('Models')}
      emptyLabel={t('Unlimited')}
      detailsTrigger={props.detailsTrigger}
    />
  )
}

export function IpRestrictionsCell(props: ApiKeyRestrictionProps) {
  const { t } = useTranslation()
  const ips = (props.apiKey.allow_ips || '')
    .split('\n')
    .map((ip) => ip.trim())
    .filter(Boolean)

  return (
    <ApiKeyRestrictionCell
      items={ips}
      label={
        ips.length === 1 && props.detailsTrigger !== 'click'
          ? ips[0]
          : t('{{count}} IP(s)', { count: ips.length })
      }
      title={t('IP Restriction')}
      emptyLabel={t('No restriction')}
      detailsTrigger={props.detailsTrigger}
    />
  )
}

function ApiKeyRestrictionCell(props: {
  items: string[]
  label: string
  title: string
  emptyLabel: string
  detailsTrigger?: 'hover' | 'click'
}) {
  if (!props.items.length) {
    if (props.detailsTrigger === 'click') {
      return (
        <span className='inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs [overflow-wrap:anywhere]'>
          <span className='text-muted-foreground'>{props.title}</span>
          <span>{props.emptyLabel}</span>
        </span>
      )
    }
    return <span className='text-muted-foreground'>{props.emptyLabel}</span>
  }

  const details = (
    <div className='max-h-[200px] space-y-1 overflow-y-auto text-xs'>
      {props.items.map((item) => (
        <div key={item} className='font-mono break-all'>
          {item}
        </div>
      ))}
    </div>
  )

  if (props.detailsTrigger === 'click') {
    return (
      <Popover>
        <PopoverTrigger
          render={
            <Button
              variant='ghost'
              size='sm'
              aria-label={`${props.title}: ${props.label}`}
              className='h-auto min-h-8 max-w-full justify-start gap-1.5 px-0 text-xs font-normal whitespace-normal'
            />
          }
        >
          <span className='text-muted-foreground'>{props.title}</span>
          <span className='underline decoration-dotted underline-offset-4'>
            {props.label}
          </span>
        </PopoverTrigger>
        <PopoverContent align='start' className='max-w-[calc(100vw-2rem)]'>
          <PopoverTitle>{props.title}</PopoverTitle>
          {details}
        </PopoverContent>
      </Popover>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger render={<BadgeCell />}>
        <span className='block max-w-32 truncate text-[13px] tabular-nums'>
          {props.label}
        </span>
      </TooltipTrigger>
      <TooltipContent side='top' className='max-w-xs'>
        {details}
      </TooltipContent>
    </Tooltip>
  )
}
