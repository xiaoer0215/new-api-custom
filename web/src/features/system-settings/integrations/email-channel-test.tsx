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
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { handleServerError } from '@/lib/handle-server-error'

import { testEmailChannel } from './email-pool-api'

type Props = {
  channel: { id: string; name: string; revision: number }
  onClose: () => void
  onFinish: () => void
}
export function EmailChannelTest(props: Props) {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const test = useMutation({
    mutationFn: testEmailChannel,
    retry: false,
    gcTime: 0,
    onSuccess: () => {
      toast.success(t('Channel test succeeded'))
      props.onClose()
    },
    onError: (error) => handleServerError(error, t('Failed to send email')),
    onSettled: props.onFinish,
  })
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !test.isPending) props.onClose()
      }}
    >
      <DialogContent className='wrap-anywhere'>
        <DialogHeader>
          <DialogTitle>
            {t('Send email')} · {t('Test')}
          </DialogTitle>
          <DialogDescription>{props.channel.name}</DialogDescription>
        </DialogHeader>
        <form
          className='grid gap-4'
          onSubmit={(event) => {
            event.preventDefault()
            if (!test.isPending) {
              test.mutate({
                id: props.channel.id,
                revision: props.channel.revision,
                email: email.trim(),
              })
            }
          }}
        >
          <div className='grid gap-2'>
            <Label htmlFor='email-channel-test-target'>
              {t('Email address')}
            </Label>
            <Input
              id='email-channel-test-target'
              type='email'
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder='name@example.com'
              disabled={test.isPending}
            />
          </div>
          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              disabled={test.isPending}
              onClick={props.onClose}
            >
              {t('Cancel')}
            </Button>
            <Button type='submit' disabled={test.isPending || !email.trim()}>
              {test.isPending ? t('Sending...') : t('Send email')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
