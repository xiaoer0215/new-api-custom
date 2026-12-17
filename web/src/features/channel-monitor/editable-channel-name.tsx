import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function EditableChannelName(props: {
  name: string
  onEdit: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type='button'
      aria-haspopup='dialog'
      title={[props.name, t('Double-click to edit channel name')]
        .filter(Boolean)
        .join('\n')}
      className='max-w-full min-w-0 truncate text-center font-medium hover:underline'
      onDoubleClick={props.onEdit}
      onClick={(event) => {
        if (event.detail === 0) props.onEdit()
      }}
    >
      {props.name || '-'}
    </button>
  )
}

export function RenameChannelDialog(props: {
  name: string
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(props.name)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const name = draft.trim()
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) props.onClose()
      }}
    >
      <DialogContent initialFocus={input} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t('Edit channel name')}</DialogTitle>
        </DialogHeader>
        <form
          className='grid gap-4'
          onSubmit={async (event) => {
            event.preventDefault()
            if (!name || saving) return
            setSaving(true)
            setError('')
            try {
              await props.onSave(name)
              props.onClose()
            } catch (err) {
              setError(
                err instanceof Error ? err.message : t('Operation failed')
              )
            } finally {
              setSaving(false)
            }
          }}
        >
          <div className='grid gap-2'>
            <Label htmlFor={id}>{t('Channel name')}</Label>
            <Input
              id={id}
              ref={input}
              value={draft}
              disabled={saving}
              onFocus={(event) => event.target.select()}
              onChange={(event) => {
                setDraft(event.target.value)
                setError('')
              }}
            />
            {error && (
              <p role='alert' className='text-destructive text-sm'>
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              disabled={saving}
              onClick={props.onClose}
            >
              {t('Cancel')}
            </Button>
            <Button type='submit' disabled={!name || saving}>
              {t('Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
