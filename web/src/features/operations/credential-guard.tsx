import { useQuery } from '@tanstack/react-query'
import { Plus, RefreshCw, ScanSearch, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableHeader,
  TableRow,
  TableCell,
  TableHead,
  TableBody,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'

import { readAccountOps, useAccountMutation } from './account-api'
import { AccountsFrame } from './accounts-frame'
import { getMonitor } from './upstream-data'

interface Inspection {
  channel_id: number
  enabled: boolean
  interval_seconds: number
  last_checked: number
  state: string
}
const states: Record<string, string> = {
  disabled: 'Disabled',
  pending: 'Pending',
  checking: 'Checking',
  unavailable: 'Unavailable',
  healthy: 'Healthy',
  invalid: 'Expired',
  blocked: 'Operator required',
}
export function CredentialGuard() {
  const { t, i18n } = useTranslation()
  const query = useQuery({
    queryKey: ['credential-guard'],
    queryFn: () => readAccountOps<Inspection[]>('credential-guard'),
  })
  const accounts = useQuery({
    queryKey: ['account-rules'],
    queryFn: () => getMonitor(true),
  })
  const mutation = useAccountMutation('credential-guard')
  const [draft, setDraft] = useState<Partial<Inspection> | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const rows = query.data ?? []
  let emptyMessage = t(
    rows.length ? 'No results' : 'No accounts are being inspected'
  )
  if (query.isPending) emptyMessage = t('Loading…')
  if (query.isError) emptyMessage = '—'
  const name = (id: number) =>
    accounts.data?.accounts.find((a) => a.id === id)?.name ?? `#${id}`
  const state = (r: Inspection) => (r.enabled ? r.state : 'disabled')
  const visible = rows.filter(
    (r) =>
      (!filter || state(r) === filter) &&
      `${name(r.channel_id)} ${r.channel_id}`
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  )
  return (
    <AccountsFrame
      actions={
        <>
          <Button
            size='sm'
            variant='outline'
            onClick={() => void query.refetch()}
          >
            <RefreshCw />
            {t('Refresh')}
          </Button>
          <Button
            size='sm'
            onClick={() => setDraft({ enabled: false, interval_seconds: 1800 })}
          >
            <Plus />
            {t('Add account')}
          </Button>
        </>
      }
      toolbar={
        <div className='flex flex-wrap justify-between gap-2'>
          <Input
            className='w-64 max-w-full'
            placeholder={t('Search account name or ID')}
            aria-label={t('Search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <NativeSelect
            value={filter}
            aria-label={t('Status')}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value=''>{t('All statuses')}</option>
            {Object.entries(states).map(([v, l]) => (
              <option key={v} value={v}>
                {t(l)}
              </option>
            ))}
          </NativeSelect>
        </div>
      }
    >
      {query.isError && <p role='alert'>{t('Failed to load')}</p>}
      <Table>
        <TableHeader className='bg-muted/50'>
          <TableRow>
            {['Account', 'Status', 'Last checked', 'Actions'].map((l) => (
              <TableHead key={l} className='last:text-end'>
                {t(l)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row) => (
            <TableRow key={row.channel_id}>
              <TableCell>
                <strong>{name(row.channel_id)}</strong>
                <p className='text-muted-foreground text-xs'>
                  #{row.channel_id}
                </p>
              </TableCell>
              <TableCell>{t(states[state(row)] ?? 'Pending')}</TableCell>
              <TableCell>
                {row.last_checked
                  ? new Date(row.last_checked * 1000).toLocaleString(
                      toIntlLocale(i18n.language)
                    )
                  : '—'}
              </TableCell>
              <TableCell className='text-end'>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label={t('Inspect now')}
                  disabled={mutation.isPending}
                  onClick={() =>
                    mutation.mutate({
                      path: `credential-guard/${row.channel_id}/probe`,
                      method: 'post',
                    })
                  }
                >
                  <ScanSearch />
                </Button>
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label={t('Settings')}
                  onClick={() => setDraft(row)}
                >
                  <Settings2 />
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {!visible.length && (
            <TableRow>
              <TableCell colSpan={4} className='py-8 text-center'>
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <div className='text-muted-foreground border-t pt-4 text-sm'>
        {visible.length} / {rows.length} {t('Accounts')}
      </div>
      <Dialog open={!!draft} onOpenChange={(v) => !v && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Credential inspection')}</DialogTitle>
          </DialogHeader>
          {draft && (
            <form
              className='grid gap-4'
              onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                mutation.mutate(
                  {
                    path: 'credential-guard',
                    body: {
                      channel_id: Number(data.get('id')),
                      enabled: data.has('enabled'),
                      interval_seconds: Number(data.get('interval')),
                    },
                  },
                  { onSuccess: () => setDraft(null) }
                )
              }}
            >
              <label>
                {t('Account ID')}
                <Input
                  type='number'
                  name='id'
                  min={1}
                  defaultValue={draft.channel_id}
                  readOnly={!!draft.channel_id}
                  required
                />
              </label>
              <label className='flex gap-2'>
                <Switch name='enabled' defaultChecked={draft.enabled} />
                {t('Enable scheduled inspection')}
              </label>
              <label>
                {t('Interval (seconds)')}
                <Input
                  name='interval'
                  type='number'
                  min={60}
                  max={86400}
                  defaultValue={draft.interval_seconds}
                  required
                />
              </label>
              <Button disabled={mutation.isPending}>{t('Save')}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </AccountsFrame>
  )
}
