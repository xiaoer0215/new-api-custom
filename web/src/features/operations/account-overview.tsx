import { useQuery } from '@tanstack/react-query'
import { Link, useRouterState } from '@tanstack/react-router'
import {
  Bell,
  BellRing,
  Workflow,
  LayoutDashboard,
  ListChecks,
  RefreshCw,
  Send,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'

import { readAccountOps, useAccountMutation } from './account-api'
import { AccountsFrame } from './accounts-frame'
import { OperationsAlerts } from './operations-alerts'
import { OperationsAutomation } from './operations-automation'
import { getMonitor } from './upstream-data'

const sections = [
  { to: '/admin/account-ops', label: 'Overview', icon: LayoutDashboard },
  {
    to: '/admin/account-ops/channels',
    label: 'Notification channels',
    icon: Send,
  },
  { to: '/admin/account-ops/rules', label: 'Account rules', icon: ListChecks },
  { to: '/admin/account-ops/records', label: 'Reminder records', icon: Bell },
  {
    to: '/admin/account-ops',
    section: 'alerts',
    label: 'Alert center',
    icon: BellRing,
  },
  {
    to: '/admin/account-ops',
    section: 'automation',
    label: 'Operations automation',
    icon: Workflow,
  },
] as const

interface Notifications {
  settings: { enabled: boolean; recipient: string }
  records: {
    id: number
    name: string
    channel_id: number
    read_at: number
    amount: number
    threshold: number
    unit: string
    state: string
  }[]
}

export function AccountOperations() {
  const { t, i18n } = useTranslation()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const section = useRouterState({
    select: (state) =>
      new URLSearchParams(state.location.searchStr).get('section'),
  })
  const tab =
    sections.find((s) => 'section' in s && s.section === section) ??
    sections.find((s) => s.to === pathname) ??
    sections[0]
  const extended = 'section' in tab
  const query = useQuery({
    queryKey: ['account-ops'],
    queryFn: () => readAccountOps<Notifications>('account-ops'),
    enabled: tab !== sections[5],
  })
  const monitor = useQuery({
    queryKey: ['account-rules'],
    queryFn: () => getMonitor(true),
    enabled: !extended,
  })
  const [filter, setFilter] = useState('')
  const save = useAccountMutation('account-ops')
  const rule = useAccountMutation('account-rules')
  const settings = query.data?.settings
  const records = query.data?.records ?? []
  const pending = records.filter((r) =>
    ['pending', 'failed', 'sending'].includes(r.state)
  )
  const [account, setAccount] = useState(0)
  const selected = monitor.data?.accounts.find((r) => r.id === account)
  const existing = monitor.data?.rules.find((r) => r.channel_id === account)
  const stats = [
    {
      label: 'Enabled notification channels',
      count: settings?.recipient ? 1 : 0,
      to: sections[1].to,
    },
    {
      label: 'Enabled threshold rules',
      count: monitor.data?.rules.filter((r) => r.enabled).length,
      to: sections[2].to,
    },
    { label: 'Pending reminders', count: pending.length, to: sections[3].to },
  ]
  return (
    <AccountsFrame
      narrow
      toolbar={
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <nav className='flex max-w-full gap-1 overflow-x-auto'>
            {sections.map((s) => (
              <Link
                key={s.label}
                to={s.to}
                search={'section' in s ? { section: s.section } : {}}
                aria-current={tab === s ? 'page' : undefined}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 border-b-2 px-2 text-[13px] font-medium transition-colors ${
                  tab === s
                    ? 'border-primary text-primary'
                    : 'text-muted-foreground hover:text-foreground border-transparent'
                }`}
              >
                <s.icon className='size-4' />
                {t(s.label)}
              </Link>
            ))}
          </nav>
          {!extended && (
            <div className='flex items-center gap-2'>
              <label className='flex items-center gap-2 text-sm'>
                {t('Notifications')}
                <Switch
                  checked={settings?.enabled ?? false}
                  disabled={!settings?.recipient || save.isPending}
                  onCheckedChange={(enabled) =>
                    settings &&
                    save.mutate({
                      path: 'account-ops',
                      body: { ...settings, enabled },
                    })
                  }
                />
              </label>
              <Button
                size='sm'
                variant='outline'
                onClick={() => {
                  void query.refetch()
                  void monitor.refetch()
                }}
              >
                <RefreshCw />
                {t('Refresh')}
              </Button>
            </div>
          )}
        </div>
      }
    >
      {(query.isError || (!extended && monitor.isError)) && (
        <p role='alert'>{t('Failed to load')}</p>
      )}
      {tab !== sections[5] && query.isPending && (
        <p role='status'>{t('Loading…')}</p>
      )}
      {tab === sections[4] && (
        <OperationsAlerts
          emailAvailable={Boolean(settings?.enabled && settings?.recipient)}
        />
      )}
      {tab === sections[5] && <OperationsAutomation />}
      {query.data && tab === sections[0] && (
        <>
          <div className='grid gap-3 sm:grid-cols-3'>
            {stats.map((s) => (
              <Link
                key={s.to}
                to={s.to}
                className='bg-card hover:bg-muted/40 rounded-lg border p-4 transition-colors'
              >
                <p className='text-muted-foreground text-xs'>{t(s.label)}</p>
                <strong className='mt-1.5 block text-2xl font-semibold tabular-nums'>
                  {s.count ?? '—'}
                </strong>
              </Link>
            ))}
          </div>
          <div>
            <div className='mb-3 flex items-center justify-between'>
              <h2 className='font-semibold'>{t('Pending reminders')}</h2>
              <Link
                to='/admin/account-ops/records'
                className='text-primary text-sm hover:underline'
              >
                {t('View all')}
              </Link>
            </div>
            <Card className='divide-y rounded-md border py-0 shadow-none ring-0'>
              {pending.length ? (
                pending.slice(0, 5).map((r) => (
                  <div className='px-4 py-3' key={r.id}>
                    {r.name} · {r.amount} {r.unit}
                  </div>
                ))
              ) : (
                <p className='text-muted-foreground px-4 py-6 text-center text-sm'>
                  {t('No pending reminders.')}
                </p>
              )}
            </Card>
          </div>
        </>
      )}
      {settings && tab === sections[1] && (
        <Card className='p-6'>
          <h2 className='font-semibold'>{t('Notification channels')}</h2>
          <form
            key={settings.recipient}
            className='flex flex-wrap items-end gap-3'
            onSubmit={(e) => {
              e.preventDefault()
              const recipient = String(
                new FormData(e.currentTarget).get('email')
              ).trim()
              save.mutate({
                path: 'account-ops',
                body: { recipient, enabled: !!recipient && settings.enabled },
              })
            }}
          >
            <label className='grid w-full max-w-sm gap-2'>
              {t('Email')}
              <Input
                name='email'
                type='email'
                maxLength={254}
                defaultValue={settings.recipient}
              />
            </label>
            <Button disabled={save.isPending}>{t('Save')}</Button>
          </form>
        </Card>
      )}
      {monitor.data && tab === sections[2] && (
        <Card className='p-6'>
          <h2 className='font-semibold'>{t('Account rules')}</h2>
          <NativeSelect
            aria-label={t('Account')}
            value={account}
            onChange={(e) => setAccount(Number(e.target.value))}
          >
            <option value={0}>{t('Select account')}</option>
            {monitor.data.accounts.map((r) => (
              <option key={r.id} value={r.id}>
                #{r.id} · {r.name}
              </option>
            ))}
          </NativeSelect>
          {selected && (
            <form
              key={JSON.stringify([account, existing])}
              className='flex flex-wrap items-end gap-4'
              onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                rule.mutate({
                  path: 'upstream-monitor/alerts/rule',
                  body: {
                    channel_id: account,
                    threshold: Number(data.get('threshold')),
                    unit: selected.unit,
                    enabled: data.has('enabled'),
                  },
                })
              }}
            >
              <label>
                {t('Low balance')} ({selected.unit})
                <Input
                  name='threshold'
                  type='number'
                  min={0}
                  max={1000000000}
                  required
                  step='any'
                  defaultValue={existing?.threshold ?? 0}
                />
              </label>
              <label className='flex items-center gap-2'>
                <Switch name='enabled' defaultChecked={existing?.enabled} />
                {t('Enabled')}
              </label>
              <Button disabled={rule.isPending}>{t('Save')}</Button>
            </form>
          )}
        </Card>
      )}
      {query.data && tab === sections[3] && (
        <>
          <Input
            className='max-w-64'
            aria-label={t('Search')}
            placeholder={t('Search name, note, or ID')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <Table>
            <TableHeader>
              <TableRow>
                {['Account', 'Balance', 'Threshold', 'Time', 'Status'].map(
                  (s) => (
                    <TableHead key={s}>{t(s)}</TableHead>
                  )
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {records
                .filter((r) =>
                  `${r.name} ${r.channel_id}`
                    .toLowerCase()
                    .includes(filter.toLowerCase())
                )
                .map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{r.name}</TableCell>
                    <TableCell>
                      {r.amount} {r.unit}
                    </TableCell>
                    <TableCell>{r.threshold}</TableCell>
                    <TableCell>
                      {new Date(r.read_at * 1000).toLocaleString(
                        toIntlLocale(i18n.language)
                      )}
                    </TableCell>
                    <TableCell>
                      {t(r.state.charAt(0).toUpperCase() + r.state.slice(1))}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
          {!records.length && (
            <p className='text-muted-foreground py-6 text-center text-sm'>
              {t('No data')}
            </p>
          )}
        </>
      )}
    </AccountsFrame>
  )
}
