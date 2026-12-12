import { useQuery } from '@tanstack/react-query'
import { Plus, RefreshCw } from 'lucide-react'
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
import {
  Table,
  TableHeader,
  TableRow,
  TableCell,
  TableHead,
  TableBody,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

import { readAccountOps, useAccountMutation } from './account-api'
import { AccountsFrame } from './accounts-frame'
import { getMonitor } from './upstream-data'

interface Grant {
  channel_id: number
  models: string[]
}
export function ExcelGrants() {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: ['excel-grants'],
    queryFn: () => readAccountOps<Grant[]>('excel-grants'),
  })
  const accounts = useQuery({
    queryKey: ['account-rules'],
    queryFn: () => getMonitor(true),
  })
  const save = useAccountMutation('excel-grants')
  const [draft, setDraft] = useState<Partial<Grant> | null>(null)
  return (
    <AccountsFrame
      actions={
        <>
          <Button
            size='sm'
            variant='outline'
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw />
            {t('Refresh')}
          </Button>
          <Button size='sm' onClick={() => setDraft({})}>
            <Plus />
            {t('Add account')}
          </Button>
        </>
      }
    >
      <p className='text-muted-foreground text-xs'>
        {t(
          'Model selection is saved separately from the primary Codex credential.'
        )}
      </p>
      {query.isError && <p role='alert'>{t('Failed to load')}</p>}
      {query.isPending && <p>{t('Loading…')}</p>}
      {query.data?.length === 0 && (
        <div className='py-10 text-center'>
          <p className='font-medium'>{t('No BPS accounts configured')}</p>
          <p className='text-muted-foreground mt-2 text-sm'>
            {t('Add an existing account and select exact model names.')}
          </p>
        </div>
      )}
      {!!query.data?.length && (
        <Table>
          <TableHeader>
            <TableRow>
              {['Account', 'Channel', 'Models', 'Authorization', 'Actions'].map(
                (k) => (
                  <TableHead key={k}>{t(k)}</TableHead>
                )
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.data.map((row) => (
              <TableRow key={row.channel_id}>
                <TableCell>
                  {
                    accounts.data?.accounts.find((a) => a.id === row.channel_id)
                      ?.name
                  }
                  <p className='text-muted-foreground text-xs'>
                    #{row.channel_id}
                  </p>
                </TableCell>
                <TableCell>{t('Disabled')}</TableCell>
                <TableCell>{row.models.join(', ')}</TableCell>
                <TableCell>{t('Pending')}</TableCell>
                <TableCell>
                  <Button
                    size='sm'
                    variant='outline'
                    onClick={() => setDraft(row)}
                  >
                    {t('Model settings')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!draft} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('BPS model settings')}</DialogTitle>
          </DialogHeader>
          {draft && (
            <form
              className='grid gap-4'
              onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                save.mutate(
                  {
                    path: 'excel-grants',
                    body: {
                      channel_id: Number(data.get('id')),
                      models: String(data.get('models'))
                        .split(/\r?\n/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  },
                  { onSuccess: () => setDraft(null) }
                )
              }}
            >
              <label>
                {t('Account ID')}
                <Input
                  name='id'
                  type='number'
                  min={1}
                  readOnly={!!draft.channel_id}
                  defaultValue={draft.channel_id}
                  required
                />
              </label>
              <label>
                {t('Exact model names (one per line)')}
                <Textarea
                  name='models'
                  rows={5}
                  defaultValue={draft.models?.join('\n')}
                />
              </label>
              <Button disabled={save.isPending}>{t('Save')}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </AccountsFrame>
  )
}
