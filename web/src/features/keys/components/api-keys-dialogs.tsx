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
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { handleServerError } from '@/lib/handle-server-error'

import { rotateExpiredApiKey } from '../api'
import { ApiKeysDeleteDialog } from './api-keys-delete-dialog'
import { ApiKeysMutateDrawer } from './api-keys-mutate-drawer'
import { useApiKeys } from './api-keys-provider'
import { ApiKeyRevealDialog } from './api-key-reveal-dialog'
import { AIHelperImportDialog } from './dialogs/ai-helper-import-dialog'
import { CCSwitchDialog } from './dialogs/cc-switch-dialog'
import { MagpieImportDialog } from './dialogs/magpie-import-dialog'

export function ApiKeysDialogs({
  onCreated,
}: {
  onCreated?: (
    secret: string,
    importToCcs: boolean,
    token: { id: number; name: string }
  ) => void
} = {}) {
  const { t } = useTranslation()
  const {
    open,
    showAIHelper,
    showMagpie,
    setOpen,
    currentRow,
    resolvedKey,
    setResolvedKey,
    expiredRevealTokenId,
    setExpiredRevealTokenId,
    rotatedSecret,
    setRotatedSecret,
    revealedKey,
    setRevealedKey,
    setCurrentRow,
    triggerRefresh,
  } = useApiKeys()

  return (
    <>
      <ApiKeysMutateDrawer
        onCreated={onCreated}
        open={open === 'create' || open === 'update'}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        currentRow={open === 'update' ? currentRow || undefined : undefined}
      />
      <ApiKeysDeleteDialog />
      <ApiKeyRevealDialog
        open={revealedKey !== null}
        token={revealedKey?.token ?? null}
        secret={revealedKey?.secret ?? ''}
        showImport
        importLabel={
          showAIHelper ? t('Import to AI Helper') : t('Import to CC Switch')
        }
        onImport={() => {
          if (!revealedKey) return
          setResolvedKey(revealedKey.secret)
          setCurrentRow(revealedKey.token)
          setRevealedKey(null)
          setOpen(showAIHelper ? 'ai-helper' : 'cc-switch')
        }}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRevealedKey(null)
        }}
      />
      {showMagpie && open === 'magpie' && currentRow && resolvedKey && (
        <MagpieImportDialog
          token={currentRow}
          secret={resolvedKey}
          onClose={() => {
            setOpen(null)
            setResolvedKey('')
          }}
        />
      )}
      <CCSwitchDialog
        open={open === 'cc-switch'}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        tokenKey={resolvedKey}
        token={currentRow}
      />
      <AIHelperImportDialog
        open={showAIHelper && open === 'ai-helper'}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        tokenKey={resolvedKey}
        token={currentRow}
      />
      <Dialog
        open={expiredRevealTokenId !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setExpiredRevealTokenId(null)
            setRotatedSecret('')
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Unable to retrieve this API key')}</DialogTitle>
            <DialogDescription>
              {rotatedSecret
                ? t('A new key was generated. The previous key is now invalid.')
                : t('The re-copy window has expired.')}
            </DialogDescription>
          </DialogHeader>
          {rotatedSecret && (
            <div className='bg-muted max-w-full overflow-x-auto rounded-md border p-3 font-mono text-xs whitespace-nowrap'>
              {rotatedSecret}
            </div>
          )}
          <DialogFooter>
            {rotatedSecret ? (
              <Button
                onClick={async () => {
                  if (await copyToClipboard(rotatedSecret)) {
                    toast.success(t('Copied!'))
                  } else {
                    toast.error(t('Failed to copy API key'))
                  }
                }}
              >
                {t('Copy new API key')}
              </Button>
            ) : (
              <>
                <Button
                  variant='outline'
                  onClick={() => setExpiredRevealTokenId(null)}
                >
                  {t('Cancel')}
                </Button>
                <Button
                  variant='warning'
                  onClick={async () => {
                    if (expiredRevealTokenId === null) return
                    const result =
                      await rotateExpiredApiKey(expiredRevealTokenId)
                    if (result.success && result.data?.key) {
                      setRotatedSecret(
                        result.data.key.startsWith('sk-')
                          ? result.data.key
                          : `sk-${result.data.key}`
                      )
                      triggerRefresh()
                    } else {
                      handleServerError(
                        result,
                        t('Unable to generate a new API key')
                      )
                    }
                  }}
                >
                  {t('Generate new key')}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
