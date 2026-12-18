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
import { resolveLocalizedText, type LocalizedTextValue } from '@/lib/localized-text'
import { cn } from '@/lib/utils'

type TelegramGroupButtonProps = React.HTMLAttributes<HTMLAnchorElement>

export function TelegramGroupButton({ className }: TelegramGroupButtonProps) {
  const { t, i18n } = useTranslation()
  const { status } = useStatus()

  if (!status?.telegram_group_enabled || !status?.telegram_group_url) {
    return null
  }

  let label: LocalizedTextValue | undefined = status.telegram_group_text
  if (typeof label === 'string') {
    label = label.trim()
    if (label.startsWith('{')) {
      try {
        label = JSON.parse(label) as LocalizedTextValue
      } catch {
        // Legacy labels are plain text and may start with a brace.
      }
    }
  }
  const text = resolveLocalizedText(label, i18n.language).trim() || t('Telegram Group')

  return (
    <a
      href={String(status.telegram_group_url)}
      target='_blank'
      rel='noopener noreferrer'
      title={text}
      className={cn(
        'inline-flex h-8 min-w-0 shrink-0 items-center gap-1.5 rounded-md bg-[#eaf6ff] px-2.5 text-[13px] font-medium whitespace-nowrap text-[#0769a7] transition-colors hover:bg-[#d9efff] hover:text-[#00578f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:bg-sky-400/12 dark:text-sky-300 dark:hover:bg-sky-400/20 dark:hover:text-sky-200',
        className
      )}
    >
      <TelegramIcon className='size-[18px] shrink-0 rounded-full bg-[#229ed9] p-[3px] pe-1 text-white' />
      <span className='max-w-40 truncate'>{text}</span>
    </a>
  )
}
