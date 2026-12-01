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
import { useTranslation } from 'react-i18next'

import { TelegramIcon } from '@/components/icons/telegram-icon'
import { useStatus } from '@/hooks/use-status'
import { cn } from '@/lib/utils'

type TelegramGroupButtonProps = React.HTMLAttributes<HTMLAnchorElement>

export function TelegramGroupButton({ className }: TelegramGroupButtonProps) {
  const { t, i18n } = useTranslation()
  const { status } = useStatus()

  if (!status?.telegram_group_enabled || !status?.telegram_group_url) {
    return null
  }

  const rawValue = status.telegram_group_text
  const rawText =
    typeof rawValue === 'object' && rawValue !== null
      ? ''
      : String(rawValue || '').trim()
  let text = rawText || t('Telegram Group')

  if (typeof rawValue === 'object' && rawValue !== null) {
    const labels = rawValue as Record<string, unknown>
    text = String(
      i18n.language === 'zhCN'
        ? labels['zh-CN'] || labels.en || t('Telegram Group')
        : labels.en || labels['zh-CN'] || t('Telegram Group')
    )
  } else if (rawText.startsWith('{')) {
    try {
      const labels = JSON.parse(rawText) as Record<string, unknown>
      const language = String(i18n.resolvedLanguage || i18n.language || '')
      let localeKey = language.split('-')[0]
      if (language === 'zhCN') {
        localeKey = 'zh-CN'
      } else if (language === 'zhTW') {
        localeKey = 'zh-TW'
      }

      text = String(
        labels[localeKey] ??
          labels[language] ??
          labels.en ??
          labels['zh-CN'] ??
          rawText
      )
    } catch {
      text = rawText
    }
  }

  return (
    <a
      href={String(status.telegram_group_url)}
      target='_blank'
      rel='noopener noreferrer'
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[5px] border border-sky-200 bg-gradient-to-b from-sky-50 to-white px-3 text-sm font-medium text-sky-700 shadow-sm transition-colors hover:border-sky-300 hover:bg-sky-100 hover:text-sky-800',
        className
      )}
    >
      <TelegramIcon className='size-4 text-sky-500' />
      <span>{text}</span>
    </a>
  )
}
