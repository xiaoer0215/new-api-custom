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
import { Check, Copy } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import { AUTH_ARTWORK_DESIGN_BRIEF } from './auth-artwork-design-brief'

export function AuthArtworkGuide() {
  const { t } = useTranslation()
  const id = useId()
  const { copiedText, copyToClipboard } = useCopyToClipboard()
  const copied = copiedText === AUTH_ARTWORK_DESIGN_BRIEF

  return (
    <details className='bg-muted/40 rounded-lg border p-4 text-sm' open>
      <summary className='cursor-pointer font-medium'>
        {t('AI design brief')}
      </summary>
      <p className='text-muted-foreground mt-3'>
        {t(
          'Copy this complete Chinese brief to another AI. It includes all seven SVG languages, the system integration, logo spacing and maintenance rules. Copying does not save or change your artwork.'
        )}
      </p>
      <div className='mt-4 flex flex-wrap items-center justify-between gap-3'>
        <label htmlFor={id} className='font-medium'>
          {t('Complete design brief (Chinese)')}
        </label>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => void copyToClipboard(AUTH_ARTWORK_DESIGN_BRIEF)}
        >
          {copied ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
          {copied ? t('Copied') : t('Copy design brief')}
        </Button>
      </div>
      <Textarea
        id={id}
        className='mt-3 max-h-96 resize-y overflow-auto font-mono text-xs'
        rows={12}
        readOnly
        spellCheck={false}
        value={AUTH_ARTWORK_DESIGN_BRIEF}
        onFocus={(event) => event.currentTarget.select()}
      />
    </details>
  )
}
