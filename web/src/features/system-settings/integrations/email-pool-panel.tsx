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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Mail, Plus, RefreshCw, Pencil, Trash2, History } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { toIntlLocale } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'

import { SettingsControlGroup } from '../components/settings-form-layout'
import { EmailChannelTest } from './email-channel-test'
import {
  getEmailPool,
  updateEmailPool,
  type EmailPoolConfig,
  type EmailRelay,
  type EmailRelayHealth,
} from './email-pool-api'
import { EmailPoolHistory } from './email-pool-history'
import { EmailRelayDialog } from './email-relay-dialog'

const poolKey = ['email-pool']
const providers = { smtp: 'SMTP', cloudflare: 'Cloudflare', resend: 'Resend' }
type Props = { provider: 'smtp' | 'resend'; configured: boolean }

function ChannelHealth(props: {
  active: boolean
  health?: EmailRelayHealth
  configured: boolean
}) {
  const { t, i18n } = useTranslation()
  const health = props.health
  if (!props.configured) {
    return <Badge variant='warning'>{t('Not configured')}</Badge>
  }
  if (!props.active) return <Badge variant='secondary'>{t('Disabled')}</Badge>
  if (health?.cooldown_until) {
    return (
      <Badge variant='warning'>
        {t('Cooling down until {{time}}', {
          time: new Date(health.cooldown_until * 1000).toLocaleTimeString(
            toIntlLocale(i18n.language)
          ),
        })}
      </Badge>
    )
  }
  if (health?.limited) {
    return <Badge variant='warning'>{t('Rate limited')}</Badge>
  }
  return <Badge variant='success'>{t('Available')}</Badge>
}

export function EmailPoolPanel(props: Props) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const [editor, setEditor] = useState<{
    relay?: EmailRelay
    revision: number
  } | null>(null)
  const [deleting, setDeleting] = useState<{
    relay: EmailRelay
    revision: number
  } | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [testing, setTesting] = useState<{
    id: string
    name: string
    revision: number
  } | null>(null)
  const query = useQuery({
    queryKey: poolKey,
    queryFn: getEmailPool,
    retry: false,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data?.config?.enabled ? 30000 : false),
  })
  const save = useMutation({
    mutationFn: updateEmailPool,
    retry: false,
    gcTime: 0,
    onSuccess: async (snapshot) => {
      await client.cancelQueries({ queryKey: poolKey })
      if (snapshot?.config) client.setQueryData(poolKey, snapshot)
      else void client.invalidateQueries({ queryKey: poolKey })
      setEditor(null)
      setDeleting(null)
      toast.success(t('Setting updated successfully'))
    },
    onError: (error) => handleServerError(error, t('Failed to update setting')),
    onSettled: (): void => save.reset(),
  })
  const snapshot = query.data
  if (!snapshot?.config) {
    const outdated =
      isAxiosError(query.error) && query.error.response?.status === 404
    return (
      <SettingsControlGroup className='flex flex-wrap items-center justify-between gap-2 space-y-0 text-sm'>
        <span>{t('Email channel pool')}</span>
        {query.isFetching ? (
          <span className='text-muted-foreground'>{t('Loading...')}</span>
        ) : (
          <div
            role='alert'
            className='text-destructive flex flex-wrap items-center gap-2'
          >
            {outdated
              ? t(
                  'Update the server to manage email channels. Your current email settings still work.'
                )
              : t('Failed to load settings')}
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => void query.refetch()}
            >
              {t('Retry')}
            </Button>
          </div>
        )}
      </SettingsControlGroup>
    )
  }
  const { config, health, history } = snapshot
  const busy = save.isPending
  const update = (next: Partial<EmailPoolConfig>) => {
    const revision = editor?.revision ?? deleting?.revision ?? config.revision
    if (revision !== config.revision) {
      toast.error(t('Rules changed. Refresh and try again.'))
      return
    }
    save.mutate({ ...config, ...next })
  }
  const changeChannel = (relay: EmailRelay) => {
    const channels = config.channels.map((entry) =>
      entry.id === relay.id ? relay : entry
    )
    if (!channels.some((entry) => entry.id === relay.id)) channels.push(relay)
    update({ channels })
  }
  const channels = [
    {
      id: 'primary',
      type: props.provider,
      name: t('Primary channel'),
      priority: 0,
      enabled: true,
      weight: 1,
    } as const,
    ...config.channels,
  ]
  return (
    <SettingsControlGroup className='space-y-3 px-3 py-3 sm:px-4'>
      <header className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex min-w-0 items-center gap-2'>
          <Mail aria-hidden='true' className='text-primary size-4 shrink-0' />
          <Label htmlFor='email-pool-enabled'>{t('Email channel pool')}</Label>
          <Switch
            id='email-pool-enabled'
            checked={config.enabled}
            disabled={busy}
            onCheckedChange={(enabled) => update({ enabled })}
          />
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Button
            type='button'
            size='icon-sm'
            variant='ghost'
            aria-label={t('Refresh')}
            disabled={busy || query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw aria-hidden='true' />
          </Button>
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={() => setHistoryOpen(true)}
          >
            <History aria-hidden='true' />
            {t('Delivery history')}
          </Button>
          <Button
            type='button'
            size='sm'
            disabled={busy || config.channels.length >= 20}
            onClick={() => setEditor({ revision: config.revision })}
          >
            <Plus aria-hidden='true' />
            {t('Add email channel')}
          </Button>
        </div>
      </header>
      <div className='flex min-w-0 flex-wrap items-center gap-3'>
        <Select
          value={config.strategy}
          disabled={busy}
          items={{
            failover: t('Priority failover'),
            weighted: t('Weighted round robin'),
          }}
          onValueChange={(strategy) => {
            if (strategy === 'weighted' || strategy === 'failover') {
              update({ strategy })
            }
          }}
        >
          <SelectTrigger
            className='w-full min-w-0 sm:w-48'
            aria-label={t('Scheduling strategy')}
          >
            <SelectValue className='truncate' />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='failover'>{t('Priority failover')}</SelectItem>
            <SelectItem value='weighted'>
              {t('Weighted round robin')}
            </SelectItem>
          </SelectContent>
        </Select>
        <p className='text-muted-foreground min-w-0 text-xs leading-5 sm:flex-1'>
          {t(
            'Cloudflare handles verification and password resets only. At priority 0 it goes first.'
          )}{' '}
          {config.strategy === 'weighted' &&
            t('Weights apply within the same priority and provider type.')}
        </p>
      </div>
      <div className='divide-y border-t'>
        {channels.map((channel) => {
          const stats = health?.find((item) => item.id === channel.id)
          const extra = 'from' in channel ? channel : null
          return (
            <article
              key={channel.id}
              className='flex min-w-0 flex-wrap items-center justify-between gap-2 py-2.5 last:pb-0'
              aria-label={channel.name}
            >
              <div className='min-w-0 grow basis-52 space-y-1'>
                <div className='flex flex-wrap items-center gap-2'>
                  <span className='min-w-0 text-sm font-medium wrap-anywhere'>
                    {channel.name}
                  </span>
                  <Badge variant='outline'>{providers[channel.type]}</Badge>
                  <ChannelHealth
                    active={extra ? channel.enabled && config.enabled : true}
                    configured={!!extra || props.configured}
                    health={stats}
                  />
                </div>
                <div className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums'>
                  <span>
                    {t('Priority')} {channel.priority}
                  </span>
                  {config.strategy === 'weighted' && (
                    <span>
                      {t('Weight')} {channel.weight}
                    </span>
                  )}
                  {extra && (
                    <span className='min-w-0 wrap-anywhere'>{extra.from}</span>
                  )}
                </div>
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                <span className='text-muted-foreground text-xs tabular-nums'>
                  {t('Last hour')} ·{' '}
                  <span className='text-success'>
                    {t('Success')} {stats?.success ?? 0}
                  </span>{' '}
                  /{' '}
                  <span className='text-destructive'>
                    {t('Failed')} {stats?.failed ?? 0}
                  </span>
                </span>
                <div className='flex min-w-0 flex-wrap items-center gap-2'>
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    disabled={busy || (!extra && !props.configured)}
                    onClick={() =>
                      setTesting({
                        id: channel.id,
                        name: channel.name,
                        revision: config.revision,
                      })
                    }
                  >
                    {t('Test')}
                  </Button>
                  {extra && (
                    <>
                      <Switch
                        disabled={busy}
                        aria-label={t('Enable {{name}}', { name: extra.name })}
                        checked={extra.enabled}
                        onCheckedChange={(enabled) =>
                          changeChannel({ ...extra, enabled })
                        }
                      />
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon-sm'
                        disabled={busy}
                        aria-label={t('Edit {{name}}', { name: extra.name })}
                        onClick={() =>
                          setEditor({ relay: extra, revision: config.revision })
                        }
                      >
                        <Pencil aria-hidden='true' />
                      </Button>
                      <Button
                        type='button'
                        variant='ghost'
                        size='icon-sm'
                        tone='danger'
                        disabled={busy}
                        aria-label={t('Delete {{name}}', { name: extra.name })}
                        onClick={() =>
                          setDeleting({
                            relay: extra,
                            revision: config.revision,
                          })
                        }
                      >
                        <Trash2 aria-hidden='true' />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
      {editor && (
        <EmailRelayDialog
          relay={editor.relay}
          saving={busy}
          onClose={() => setEditor(null)}
          onSave={changeChannel}
        />
      )}
      {deleting && (
        <ConfirmDialog
          open
          destructive
          title={t('Delete {{name}}', { name: deleting.relay.name })}
          desc={t(
            'This email channel and its saved credential will be removed.'
          )}
          confirmText={t('Delete')}
          onOpenChange={(open) => {
            if (!open && !busy) setDeleting(null)
          }}
          isLoading={busy}
          handleConfirm={() =>
            update({
              channels: config.channels.filter(
                (channel) => channel.id !== deleting.relay.id
              ),
            })
          }
        />
      )}
      {testing && (
        <EmailChannelTest
          channel={testing}
          onClose={() => setTesting(null)}
          onFinish={() => void query.refetch()}
        />
      )}
      {historyOpen && (
        <EmailPoolHistory
          entries={history ?? []}
          channels={channels}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </SettingsControlGroup>
  )
}
