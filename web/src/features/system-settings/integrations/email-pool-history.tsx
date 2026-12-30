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

import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toIntlLocale } from '@/i18n/languages'

import type { EmailAttempt } from './email-pool-api'

type Props = {
  entries: EmailAttempt[]
  channels: { id: string; name: string }[]
  onClose: () => void
}

export function EmailPoolHistory(props: Props) {
  const { t, i18n } = useTranslation()
  const results: Record<string, string> = {
    success: t('Accepted'),
    failed: t('Failed'),
    unknown: t('Acceptance unknown'),
    auth: t('Authentication failed'),
    plan: t('Cloudflare requires a verified recipient'),
    recipient: t('Recipient rejected'),
  }
  const kinds: Record<string, string> = {
    auth: t('Verification'),
    notification: t('Notification'),
    test: t('Test'),
  }
  const names = new Map(props.channels.map((entry) => [entry.id, entry.name]))
  const date = new Intl.DateTimeFormat(toIntlLocale(i18n.language), {
    dateStyle: 'short',
    timeStyle: 'medium',
  })
  // Multiple sends to the same relay can finish in the same second.
  const occurrences = new Map<string, number>()
  const rows = props.entries.map((entry) => {
    const identity = [entry.id, entry.at, entry.kind, entry.outcome].join(':')
    const ordinal = (occurrences.get(identity) ?? 0) + 1
    occurrences.set(identity, ordinal)
    return { entry, key: `${identity}:${ordinal}` }
  })
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <DialogContent className='sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>{t('Delivery history')}</DialogTitle>
          <DialogDescription>
            {t(
              'The last 100 attempts on this server. Counts reset on restart.'
            )}
          </DialogDescription>
        </DialogHeader>
        {!props.entries.length ? (
          <p className='text-muted-foreground p-5 text-center'>
            {t('No delivery attempts yet.')}
          </p>
        ) : (
          <ol className='min-w-0 divide-y'>
            {rows.map(({ entry, key }) => (
              <li
                key={key}
                className='flex flex-wrap items-center justify-between gap-2 py-2'
              >
                <div className='min-w-0 grow basis-48'>
                  <div className='wrap-anywhere'>
                    {names.get(entry.id) ?? t('Deleted channel')}
                  </div>
                  <div className='text-muted-foreground text-xs tabular-nums'>
                    {date.format(entry.at * 1000)} ·{' '}
                    {kinds[entry.kind] ?? t('Other')}
                  </div>
                </div>
                <Badge
                  variant={entry.outcome === 'success' ? 'success' : 'warning'}
                >
                  {results[entry.outcome] ?? t('Unknown')}
                </Badge>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  )
}
