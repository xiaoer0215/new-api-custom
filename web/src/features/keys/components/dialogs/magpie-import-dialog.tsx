import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import downloads from '@/lib/client-downloads.json'

import type { ApiKey } from '../../types'

export function MagpieImportDialog({
  token,
  secret,
  onClose,
}: {
  token: ApiKey
  secret: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const { systemName } = useSystemConfig()
  const { origin, hostname } = window.location
  const name = systemName?.trim() || hostname
  const id =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || hostname
  const params = new URLSearchParams({
    id,
    name,
    key: secret,
    chat: origin + '/v1',
    responses: origin + '/v1',
    anthropic: origin,
    gemini: origin + '/v1beta',
  })
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Import to magpie')}</DialogTitle>
          <DialogDescription>
            {name} · {token.name || '#' + token.id}
          </DialogDescription>
        </DialogHeader>
        <div className='text-sm break-all'>{origin}</div>
        <DialogFooter>
          {status?.show_client_downloads && (
            <Button
              tone='info'
              variant='ghost'
              render={
                <a
                  href={downloads.magpie}
                  target='_blank'
                  rel='noopener noreferrer'
                />
              }
            >
              {t('Download')} magpie
            </Button>
          )}
          <Button variant='outline' onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button render={<a href={'magpie://import?' + params.toString()} />}>
            {t('Import to magpie')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
