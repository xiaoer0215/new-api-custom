import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'

import type { UnallocatedCost } from './api'
import { useMarginFormat } from './format'

export function IntervalReason({ reason }: { reason: string }) {
  const { t } = useTranslation()
  const reasons = new Map([
    ['baseline_unattributed_history', t('History before the first sample')],
    ['multiple_pending_calls', t('Multiple calls in one sample')],
    ['late_local_log', t('Delayed local log')],
    ['ambiguous_billing_window', t('Overlapping billing intervals')],
    ['channel_test', t('Channel test traffic')],
    ['unmatched_upstream_delta', t('No matching local call')],
    ['legacy_group_migration', t('Shared-key baseline reset')],
    [
      'stable_usage_log_mismatch',
      t('Stable upstream and local count mismatch'),
    ],
    ['upstream_without_local_logs', t('Upstream usage without local logs')],
  ])
  return reasons.get(reason) ?? t('Pending reconciliation')
}

export function UnallocatedCosts(props: { intervals: UnallocatedCost[] }) {
  const { t } = useTranslation()
  const { locale, money } = useMarginFormat()
  const label = t('Unallocated upstream cost')
  const stamp = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'short',
    timeStyle: 'medium',
  })
  let known: number | null = null
  for (const row of props.intervals) {
    if (row.amount !== null) known = (known ?? 0) + row.amount
  }

  return (
    <Collapsible className='min-w-0 border-t px-4 py-2 text-xs'>
      <CollapsibleTrigger className='group flex min-h-9 w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]'>
        <span className='font-medium text-[var(--gold)]'>{label}</span>
        <span className='quiet'>
          {t('Known amount')} <b className='text-foreground'>{money(known)}</b>
        </span>
        <ChevronDown
          size={15}
          aria-hidden
          className='ml-auto shrink-0 group-aria-expanded:rotate-180'
        />
      </CollapsibleTrigger>
      <p className='quiet leading-5'>
        {t(
          'Excluded from per-call costs and margin. Intervals are grouped by their end time.'
        )}
      </p>
      <CollapsibleContent>
        <ul
          aria-label={label}
          tabIndex={0}
          className='mt-2 max-h-64 divide-y overflow-y-auto overscroll-contain rounded-sm focus-visible:outline-2 focus-visible:outline-[var(--blue)]'
        >
          {props.intervals.map((row) => (
            <li
              key={`${row.channel_id}:${row.from_sampled_at}:${row.to_sampled_at}`}
              className='flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 py-2 leading-5 [overflow-wrap:anywhere]'
            >
              <div className='min-w-0 flex-1 basis-48'>
                <b>
                  {row.channel_name} #{row.channel_id}
                </b>
                <p className='quiet'>
                  <IntervalReason reason={row.reason} />
                </p>
              </div>
              <span className='quiet min-w-0 flex-1 basis-60'>
                {row.from_sampled_at > 0 &&
                  `${stamp.format(row.from_sampled_at * 1000)} – `}
                {stamp.format(row.to_sampled_at * 1000)}
              </span>
              <span className='quiet'>
                {t('Calls')} {row.calls.toLocaleString(locale)}
              </span>
              <b className='ml-auto min-w-20 text-right'>{money(row.amount)}</b>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}
