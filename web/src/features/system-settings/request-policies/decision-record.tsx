import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { PolicyEvent } from './api'
import { policyLabel } from './policy-label'

export function PolicyDecisionRecord(props: {
  events: PolicyEvent[] | null
  channelNames?: Record<number, string>
  layout?: 'timeline' | 'cards'
}) {
  const { t } = useTranslation()
  const cards = props.layout === 'cards'
  return (
    <ol
      aria-label={t('Request decision flow')}
      className={
        cards
          ? 'grid gap-4 text-[13px] sm:grid-cols-2 sm:gap-x-7'
          : 'space-y-0 text-sm'
      }
    >
      {(props.events ?? []).map((event, index) => (
        <li
          key={`${event.elapsed_ms}:${event.status ?? 0}:${event.group ?? ''}:${event.attempt}:${event.channel_id ?? 0}:${event.decision.action}:${event.decision.reason}:${event.rule ?? ''}`}
          className={
            cards
              ? 'relative flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 rounded-md border px-3 py-2.5 ps-11 only:col-span-full'
              : 'border-border relative ml-3 min-w-0 border-l pb-5 pl-6 last:border-transparent last:pb-1'
          }
        >
          {cards && index > 0 && (
            <ArrowRight
              aria-hidden
              className={cn(
                'text-muted-foreground absolute -top-4.5 start-1/2 size-4 rotate-90 sm:top-1/2 sm:-start-[23px] sm:-translate-y-1/2 sm:rotate-0',
                index % 2 === 0 &&
                  'sm:-top-4.5 sm:start-1/2 sm:translate-y-0 sm:rotate-90'
              )}
            />
          )}
          <span
            aria-hidden='true'
            className={cn(
              'absolute flex size-6 items-center justify-center rounded-full text-xs',
              cards
                ? 'bg-info/10 text-info start-3 top-3 font-semibold'
                : 'border-border bg-background -left-3 border',
              cards &&
                event.decision.reason === 'request_completed' &&
                'bg-success/10 text-success',
              cards &&
                event.decision.action === 'stop' &&
                'bg-warning/10 text-warning',
              cards &&
                event.decision.action === 'failure' &&
                'bg-destructive/10 text-destructive'
            )}
          >
            {index + 1}
          </span>
          <p
            className={cn(
              cards ? 'font-semibold [overflow-wrap:anywhere]' : 'font-medium',
              event.decision.action === 'stop' && 'text-warning',
              event.decision.action === 'failure' && 'text-destructive'
            )}
          >
            {event.decision.action === 'retry' &&
              `${t('Retry on another channel')} · `}
            {event.decision.action === 'stop' && `${t('Stop retrying')} · `}
            {policyLabel(t, event.decision.reason)}
            {event.channel_id
              ? ` · ${props.channelNames?.[event.channel_id] ?? `#${event.channel_id}`}`
              : ''}
            {event.status && event.decision.action === 'failure'
              ? ` · HTTP ${event.status}`
              : ''}
          </p>
          <p
            className={cn(
              'text-muted-foreground text-xs break-words',
              cards && 'order-last w-full leading-5 tabular-nums'
            )}
          >
            {event.attempt > 0 ? `${t('Attempt')} ${event.attempt} · ` : ''}
            {event.elapsed_ms} ms
            {event.group ? ` · ${event.group}` : ''}
            {event.rule ? ` · ${event.rule}` : ''}
            {event.status ? ` · HTTP ${event.status}` : ''}
          </p>
          <p
            className={cn(
              'text-muted-foreground text-xs',
              cards && 'ms-auto [overflow-wrap:anywhere]'
            )}
          >
            {t('Source')}: {policyLabel(t, event.decision.source)}
            {event.health ? ` · ${policyLabel(t, event.health)}` : ''}
          </p>
        </li>
      ))}
    </ol>
  )
}
