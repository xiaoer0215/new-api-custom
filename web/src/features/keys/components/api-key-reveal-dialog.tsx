/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { Check, Copy, KeyRound, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { useMediaQuery } from '@/hooks/use-media-query'
import { copyToClipboard } from '@/lib/copy-to-clipboard'

import type { ApiKey } from '../types'

type ApiKeyRevealDialogProps = {
  open: boolean
  token: ApiKey | null
  secret: string
  showImport: boolean
  importLabel: string
  onImport: () => void
  onOpenChange: (open: boolean) => void
}

export function ApiKeyRevealDialog(props: ApiKeyRevealDialogProps) {
  const { t } = useTranslation()
  const isMobile = useMediaQuery('(max-width: 640px)')
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    const ok = await copyToClipboard(props.secret)
    if (ok) {
      setCopied(true)
      toast.success(t('Copied!'))
      return
    }
    toast.error(t('Failed to copy API key'))
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-xl'>
        <DialogHeader className='border-b pb-4'>
          <div className='flex items-start gap-3'>
            <span className='bg-primary/10 text-primary mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md'>
              <KeyRound className='size-4' aria-hidden='true' />
            </span>
            <div className='space-y-1'>
              <DialogTitle>{t('Save your API key')}</DialogTitle>
              <DialogDescription className='leading-relaxed'>
                {t('Copy and save this key before the reveal window expires.')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className='bg-muted/20 space-y-3 rounded-lg border p-4'>
          <div className='flex items-start justify-between gap-4'>
            <div className='space-y-1'>
              <div className='text-sm font-semibold'>
                {t('Allow later key retrieval')}
              </div>
              <p className='text-muted-foreground max-w-md text-xs leading-relaxed'>
                {t(
                  'Retrieving this key later requires your account login password. The password is never stored here.'
                )}
              </p>
            </div>
            <Switch
              checked
              disabled
              aria-label={t('Allow later key retrieval')}
            />
          </div>
        </div>

        <div className='bg-background space-y-3 rounded-md border p-3'>
          <div className='flex min-w-0 items-start justify-between gap-3'>
            <div className='min-w-0 space-y-0.5'>
              <div className='text-muted-foreground text-xs'>{t('Name')}</div>
              <div className='flex min-w-0 flex-wrap items-center gap-2'>
                <span className='min-w-0 truncate text-sm font-medium'>
                  {props.token?.name}
                </span>
                <Badge variant='success' className='h-6'>
                  <ShieldCheck aria-hidden='true' />
                  {t('Protected')}
                </Badge>
              </div>
            </div>
          </div>

          <div className='bg-muted/30 min-w-0 space-y-1.5 rounded-md border p-2.5'>
            <div className='text-muted-foreground flex items-center gap-1.5 text-xs font-medium'>
              <KeyRound className='size-3.5' aria-hidden='true' />
              {t('API Key')}
            </div>
            <code className='bg-background block w-full min-w-0 overflow-x-auto rounded border px-2.5 py-2 text-xs whitespace-nowrap'>
              {props.secret}
            </code>
          </div>

          <div className='flex min-w-0 items-stretch gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='h-9 min-w-0 flex-1 whitespace-nowrap'
              onClick={() => void handleCopy()}
            >
              {copied ? (
                <Check className='text-success size-3.5' />
              ) : (
                <Copy className='size-3.5' />
              )}
              {t('Copy')}
            </Button>
            {props.showImport && !isMobile && (
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='h-9 min-w-0 flex-1 whitespace-nowrap'
                onClick={props.onImport}
              >
                {props.importLabel}
              </Button>
            )}
          </div>
        </div>

        <DialogFooter className='gap-2 sm:justify-between'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='h-8 min-w-24'
            onClick={() => props.onOpenChange(false)}
          >
            {t('Later')}
          </Button>
          <Button
            type='button'
            size='sm'
            className='h-8 min-w-24'
            onClick={() => props.onOpenChange(false)}
          >
            <Check className='size-4' />
            {t('I have saved it')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
