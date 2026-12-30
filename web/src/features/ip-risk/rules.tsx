import {
  Fingerprint,
  Globe2,
  ListChecks,
  Save,
  ShieldCheck,
  LockKeyhole,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

import type { RiskConfig, RuleUpdate } from './api'

function toList(text: string) {
  return [
    ...new Set(
      text
        .split(/[\n,，]/)
        .map((value) => value.trim())
        .filter(Boolean)
    ),
  ]
}

type Props = {
  value: RuleUpdate
  busy: boolean
  writable: boolean
  error?: string
  onSave: (value: RuleUpdate) => void
}

export function RiskRules({ value, busy, writable, error, onSave }: Props) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(value.config)
  const [lists, setLists] = useState({
    allowlist: value.config.allowlist.join('\n'),
    blocklist: value.config.blocklist.join('\n'),
    blocked_countries: value.config.blocked_countries.join(', '),
  })
  const [confirm, setConfirm] = useState(false)
  const config: RiskConfig = {
    ...draft,
    allowlist: toList(lists.allowlist),
    blocklist: toList(lists.blocklist),
    blocked_countries: toList(lists.blocked_countries),
  }
  const dirty = JSON.stringify(config) !== JSON.stringify(value.config)
  const save = () => {
    setConfirm(false)
    onSave({ revision: value.revision, config })
  }
  const thresholds = [
    ['login_attempts', t('Requests per IP'), 0],
    ['attempt_window_seconds', t('Counting window (seconds)'), 1],
    ['login_failures', t('Failed logins per IP'), 0],
    ['failure_window_seconds', t('Counting window (seconds)'), 1],
    ['ban_seconds', t('IP ban duration (seconds)'), 1],
    ['account_failures', t('Failed logins per account'), 0],
    ['account_window_seconds', t('Counting window (seconds)'), 1],
    ['account_lock_seconds', t('Account lock duration (seconds)'), 1],
  ] as const
  const fields = thresholds.map(([key, label, min]) => (
    <label
      key={key}
      className='flex min-w-0 flex-col justify-end gap-1.5 text-sm'
    >
      {label}
      <Input
        type='number'
        name={key}
        min={min}
        max={min ? 86400 : 10000}
        step={1}
        required
        value={Number.isFinite(draft[key]) ? draft[key] : ''}
        onChange={(e) =>
          setDraft({ ...draft, [key]: e.currentTarget.valueAsNumber })
        }
      />
    </label>
  ))
  return (
    <form
      className='min-w-0 [&_input]:border-slate-500 dark:[&_input]:border-slate-400 [&_textarea]:border-slate-500 dark:[&_textarea]:border-slate-400'
      onSubmit={(e) => {
        e.preventDefault()
        if (!writable || !dirty || busy) return
        if (
          (config.enabled && !config.observe_only) ||
          (value.config.enabled && !value.config.observe_only)
        ) {
          setConfirm(true)
        } else {
          save()
        }
      }}
    >
      <fieldset disabled={!writable || busy} className='min-w-0 space-y-4'>
        <section className='bg-card grid gap-4 rounded-lg border p-4 md:grid-cols-2 md:gap-8'>
          {(
            [
              [
                'enabled',
                t('Enable IP risk control'),
                t('Existing login protection stays active.'),
              ],
              [
                'observe_only',
                t('Observe only'),
                t('Record matches without blocking sign-ins.'),
              ],
            ] as const
          ).map(([key, title, hint]) => (
            <label
              key={key}
              className='flex items-center justify-between gap-4'
            >
              <span>
                <span id={`risk-${key}-label`} className='text-sm font-medium'>
                  {title}
                </span>
                <span
                  id={`risk-${key}-hint`}
                  className='text-muted-foreground mt-1 block text-xs'
                >
                  {hint}
                </span>
              </span>
              <Switch
                aria-labelledby={`risk-${key}-label`}
                aria-describedby={`risk-${key}-hint`}
                checked={draft[key]}
                disabled={!writable || busy}
                onCheckedChange={(checked) =>
                  setDraft({ ...draft, [key]: checked })
                }
              />
            </label>
          ))}
        </section>
        <div className='grid min-w-0 gap-4 lg:grid-cols-2'>
          <div className='grid min-w-0 gap-4 lg:grid-rows-[1fr_auto]'>
            <section className='bg-card flex flex-col rounded-lg border p-4'>
              <h2 className='flex items-center gap-2 font-semibold'>
                <ListChecks className='size-4' />
                {t('IP rules')}
              </h2>
              <p className='text-muted-foreground my-3 text-xs leading-relaxed'>
                {t(
                  'Enter one IP address or CIDR per line. The allowlist takes precedence over new IP rules.'
                )}
              </p>
              <div className='grid flex-1 gap-3 sm:grid-cols-2'>
                {(
                  [
                    ['allowlist', t('IP allowlist')],
                    ['blocklist', t('IP blocklist')],
                  ] as const
                ).map(([key, title]) => (
                  <label
                    key={key}
                    className='grid min-w-0 grid-rows-[auto_1fr] gap-2 text-sm'
                  >
                    {title}
                    <Textarea
                      className='min-h-32 font-mono text-xs'
                      aria-label={title}
                      spellCheck={false}
                      maxLength={16384}
                      value={lists[key]}
                      onChange={(e) =>
                        setLists({ ...lists, [key]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
            </section>
            <section className='bg-card rounded-lg border p-4'>
              <label className='grid gap-3'>
                <span className='flex items-center gap-2 font-semibold'>
                  <Globe2 className='size-4' />
                  {t('Blocked countries and regions')}
                </span>
                <Input
                  value={lists.blocked_countries}
                  placeholder={t(
                    'Two-letter country codes, separated by commas'
                  )}
                  maxLength={1024}
                  onChange={(e) =>
                    setLists({
                      ...lists,
                      blocked_countries: e.target.value.toUpperCase(),
                    })
                  }
                />
              </label>
              <p className='text-muted-foreground mt-2 text-xs leading-relaxed'>
                {t(
                  'Only country codes from trusted proxies are used. Unknown locations are allowed.'
                )}
              </p>
            </section>
          </div>
          <div className='grid min-w-0 gap-4'>
            <section className='bg-card rounded-lg border p-4'>
              <h2 className='flex items-center gap-2 font-semibold'>
                <Fingerprint className='size-4' />
                {t('Automatic bans')}
              </h2>
              <p className='text-muted-foreground my-3 text-xs leading-relaxed'>
                {t(
                  'A limit of 0 disables that counter. IPv6 addresses are grouped by /64.'
                )}
              </p>
              <div className='grid min-w-0 gap-3 sm:grid-cols-2'>
                {fields.slice(0, 5)}
              </div>
            </section>
            <section className='bg-card rounded-lg border p-4'>
              <h2 className='flex items-center gap-2 font-semibold'>
                <LockKeyhole className='size-4' />
                {t('Account locks')}
              </h2>
              <p className='text-muted-foreground my-3 text-xs'>
                {t('Account failures are counted across IP addresses.')}
              </p>
              <div className='grid min-w-0 gap-3 sm:grid-cols-2'>
                {fields.slice(5)}
              </div>
            </section>
          </div>
        </div>
      </fieldset>
      <div className='bg-background sticky bottom-0 mt-3 flex flex-wrap items-center justify-between gap-2 border-t py-3'>
        <div className='min-w-0 flex-1 basis-52'>
          {error && (
            <p role='alert' className='text-destructive mb-1 text-sm'>
              {error}
            </p>
          )}
          <p className='text-muted-foreground text-xs leading-relaxed'>
            {writable
              ? t(
                  'Rule changes reset temporary bans and counters on this instance.'
                )
              : t('Only super admins can change rules and lift bans.')}
          </p>
        </div>
        {writable && (
          <Button type='submit' disabled={busy || !dirty}>
            <Save />
            {t('Save rules')}
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={
          config.enabled && !config.observe_only
            ? t('Apply login restrictions?')
            : t('Save rules')
        }
        desc={
          <div className='space-y-2'>
            <p className='flex gap-2'>
              <ShieldCheck className='size-4 shrink-0' />
              {config.enabled && !config.observe_only
                ? t('New restrictions will apply to password sign-ins.')
                : t('No new restrictions are enforced.')}
            </p>
            <p>
              {t(
                'Rule changes reset temporary bans and counters on this instance.'
              )}
            </p>
          </div>
        }
        handleConfirm={save}
        isLoading={busy}
        confirmText={t('Save rules')}
      />
    </form>
  )
}
