import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import { readAccountOps, useAccountMutation } from './account-api'
import { AccountsFrame } from './accounts-frame'

interface Defaults {
  enabled: boolean
  priority: number
  weight: number
  groups: string
}
export function AccountAutomation() {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: ['ops-automation'],
    queryFn: () => readAccountOps<Defaults>('ops-automation'),
  })
  const save = useAccountMutation('ops-automation')
  const config = query.data
  return (
    <AccountsFrame
      narrow
      actions={
        <Button
          size='sm'
          variant='outline'
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw />
          {t('Refresh')}
        </Button>
      }
    >
      {query.isError && <p role='alert'>{t('Failed to load')}</p>}
      {query.isPending && <p>{t('Loading…')}</p>}
      {config && (
        <form
          className='space-y-4'
          key={JSON.stringify(config)}
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            save.mutate({
              path: 'ops-automation',
              body: {
                enabled: data.has('enabled'),
                priority: Number(data.get('priority')),
                weight: Number(data.get('weight')),
                groups: data.get('groups'),
              },
            })
          }}
        >
          <Card className='min-w-0 gap-5 rounded-md border p-6 shadow-none ring-0'>
            <header>
              <h2 className='font-semibold'>{t('OAuth account defaults')}</h2>
              <p className='text-muted-foreground mt-1 text-sm'>
                {t(
                  'Applies to newly created OAuth accounts. Rates, model mappings and credentials keep their original settings.'
                )}
              </p>
            </header>
            <Table>
              <TableHeader>
                <TableRow>
                  {['Enabled', 'Platform', 'Priority', 'Weight', 'Groups'].map(
                    (label) => (
                      <TableHead key={label}>{t(label)}</TableHead>
                    )
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>
                    <Switch
                      name='enabled'
                      aria-label={t('Enabled')}
                      defaultChecked={config.enabled}
                    />
                  </TableCell>
                  <TableCell>OpenAI</TableCell>
                  <TableCell>
                    <Input
                      className='w-24'
                      name='priority'
                      aria-label={t('Priority')}
                      type='number'
                      min={0}
                      max={10000}
                      required
                      defaultValue={config.priority}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      className='w-24'
                      name='weight'
                      aria-label={t('Weight')}
                      type='number'
                      min={0}
                      max={10000}
                      required
                      defaultValue={config.weight}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      className='min-w-32'
                      name='groups'
                      aria-label={t('Groups')}
                      maxLength={64}
                      required
                      defaultValue={config.groups}
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </Card>
          <div className='flex justify-end'>
            <Button disabled={save.isPending}>{t('Save')}</Button>
          </div>
        </form>
      )}
    </AccountsFrame>
  )
}
