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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { handleServerError } from '@/lib/handle-server-error'

import { updateUser } from '../../api'
import type { User } from '../../types'

interface UserRestrictionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: User | null
  onSuccess?: () => void
}

interface RestrictionDraft {
  concurrencyLimit: number
  rateLimitRpm: number
  accessRestricted: boolean
  blockTokenCreate: boolean
  blockTopup: boolean
  blockRedPackets: boolean
  messageZh: string
  messageZhTW: string
  messageEn: string
  affiliateCommissionPercentage: number
}

const EMPTY_DRAFT: RestrictionDraft = {
  concurrencyLimit: 0,
  rateLimitRpm: 0,
  accessRestricted: false,
  blockTokenCreate: false,
  blockTopup: false,
  blockRedPackets: false,
  messageZh: '',
  messageZhTW: '',
  messageEn: '',
  affiliateCommissionPercentage: 0,
}

function draftFromUser(user: User | null): RestrictionDraft {
  if (!user) return { ...EMPTY_DRAFT }
  return {
    concurrencyLimit: user.concurrency_limit ?? 0,
    rateLimitRpm: user.rate_limit_rpm ?? 0,
    accessRestricted: user.access_restricted ?? false,
    blockTokenCreate: user.block_token_create ?? false,
    blockTopup: user.block_topup ?? false,
    blockRedPackets: user.block_red_packets ?? false,
    messageZh: user.restriction_message_zh ?? '',
    messageZhTW: user.restriction_message_zh_tw ?? '',
    messageEn: user.restriction_message_en ?? '',
    affiliateCommissionPercentage: user.affiliate_commission_percentage ?? 0,
  }
}

/**
 * `PUT /api/user/` replaces the editable user record, so the restriction
 * payload must carry the identifying fields the backend validates.
 */
function buildPayload(user: User, draft: RestrictionDraft) {
  return {
    id: user.id,
    username: user.username,
    display_name: user.display_name || user.username,
    group: user.group,
    remark: user.remark,
    concurrency_limit: draft.concurrencyLimit,
    rate_limit_rpm: draft.rateLimitRpm,
    access_restricted: draft.accessRestricted,
    block_token_create: draft.blockTokenCreate,
    block_topup: draft.blockTopup,
    block_red_packets: draft.blockRedPackets,
    restriction_message_zh: draft.messageZh,
    restriction_message_zh_tw: draft.messageZhTW,
    restriction_message_en: draft.messageEn,
    affiliate_commission_percentage: draft.affiliateCommissionPercentage,
  }
}

export function UserRestrictionDialog(props: UserRestrictionDialogProps) {
  const { t } = useTranslation()
  const activeUser = props.open ? props.user : null
  const [draftUser, setDraftUser] = useState(activeUser)
  const [draft, setDraft] = useState(() => draftFromUser(activeUser))
  const [saving, setSaving] = useState(false)

  if (draftUser !== activeUser) {
    setDraftUser(activeUser)
    setDraft(draftFromUser(activeUser))
  }

  const patch = (next: Partial<RestrictionDraft>) =>
    setDraft((current) => ({ ...current, ...next }))

  const handleSave = async () => {
    if (!props.user) return
    setSaving(true)
    try {
      const result = await updateUser(buildPayload(props.user, draft))
      if (!result.success) {
        handleServerError(result, t('Failed to update user limits'))
        return
      }
      toast.success(t('User limits updated'))
      props.onOpenChange(false)
      props.onSuccess?.()
    } catch (error) {
      handleServerError(error, t('Failed to update user limits'))
    } finally {
      setSaving(false)
    }
  }

  const toggleRow = (
    label: string,
    description: string,
    checked: boolean,
    onChange: (next: boolean) => void
  ) => (
    <label className='flex cursor-pointer items-start justify-between gap-4 rounded-md border p-3'>
      <span className='min-w-0'>
        <span className='block text-sm font-medium'>{label}</span>
        <span className='text-muted-foreground mt-1 block text-xs leading-relaxed'>
          {description}
        </span>
      </span>
      <Checkbox
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
        className='mt-0.5 shrink-0'
      />
    </label>
  )

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Restriction settings')}
      description={
        props.user
          ? t(
              'Control how {{username}} may call the API and top up the account.',
              { username: props.user.username }
            )
          : undefined
      }
      contentClassName='sm:max-w-2xl'
      footer={
        <>
          <Button
            variant='outline'
            onClick={() => props.onOpenChange(false)}
            disabled={saving}
          >
            {t('Cancel')}
          </Button>
          <Button onClick={handleSave} disabled={saving || !props.user}>
            {saving ? t('Saving...') : t('Save')}
          </Button>
        </>
      }
    >
      <div className='grid gap-5'>
        <div className='grid gap-4 sm:grid-cols-2'>
          <div className='grid gap-2'>
            <Label htmlFor='restriction-concurrency'>
              {t('Concurrent requests')}
            </Label>
            <Input
              id='restriction-concurrency'
              type='number'
              min={0}
              value={draft.concurrencyLimit}
              onChange={(event) =>
                patch({ concurrencyLimit: Number(event.target.value) || 0 })
              }
            />
            <p className='text-muted-foreground text-xs'>
              {t('Maximum simultaneous requests. 0 means unlimited.')}
            </p>
          </div>
          <div className='grid gap-2'>
            <Label htmlFor='restriction-rpm'>{t('Requests per minute')}</Label>
            <Input
              id='restriction-rpm'
              type='number'
              min={0}
              value={draft.rateLimitRpm}
              onChange={(event) =>
                patch({ rateLimitRpm: Number(event.target.value) || 0 })
              }
            />
            <p className='text-muted-foreground text-xs'>
              {t('Maximum requests per minute. 0 means unlimited.')}
            </p>
          </div>
        </div>

        <div className='grid gap-2 sm:max-w-sm'>
          <Label htmlFor='restriction-affiliate-commission'>
            {t('Repeat recharge commission')}
          </Label>
          <div className='relative'>
            <Input
              id='restriction-affiliate-commission'
              type='number'
              min={0}
              max={100}
              step='0.01'
              value={draft.affiliateCommissionPercentage}
              onChange={(event) => {
                const value = Number(event.target.value)
                patch({
                  affiliateCommissionPercentage:
                    Number.isFinite(value) && value >= 0
                      ? Math.min(value, 100)
                      : 0,
                })
              }}
              aria-describedby='restriction-affiliate-commission-help'
            />
            <span className='text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm'>
              %
            </span>
          </div>
          <p
            id='restriction-affiliate-commission-help'
            className='text-muted-foreground text-xs'
          >
            {t(
              'First recharges earn 10%. Enter 0 to use the default 5% for repeat recharges.'
            )}
          </p>
        </div>

        <div className='grid gap-2'>
          {toggleRow(
            t('Restrict account access'),
            t(
              'Blocks all API calls, token creation, and top-ups for this user.'
            ),
            draft.accessRestricted,
            (next) => patch({ accessRestricted: next })
          )}
          {toggleRow(
            t('Block token creation'),
            t('This user cannot create new API keys.'),
            draft.blockTokenCreate,
            (next) => patch({ blockTokenCreate: next })
          )}
          {toggleRow(
            t('Block top-ups'),
            t('This user cannot start a top-up or redeem codes.'),
            draft.blockTopup,
            (next) => patch({ blockTopup: next })
          )}
          {toggleRow(
            t('Block red packets'),
            t('This user cannot send or claim red packets.'),
            draft.blockRedPackets,
            (next) => patch({ blockRedPackets: next })
          )}
        </div>

        <div className='grid gap-4'>
          <div className='grid gap-2'>
            <Label htmlFor='restriction-zh'>
              {t('Notice (Simplified Chinese)')}
            </Label>
            <Textarea
              id='restriction-zh'
              rows={2}
              value={draft.messageZh}
              onChange={(event) => patch({ messageZh: event.target.value })}
              placeholder={t(
                'Leave blank to use the default notice. Shown to Chinese users.'
              )}
            />
          </div>
          <div className='grid gap-2'>
            <Label htmlFor='restriction-zh-tw'>
              {t('Notice (Traditional Chinese)')}
            </Label>
            <Textarea
              id='restriction-zh-tw'
              rows={2}
              value={draft.messageZhTW}
              onChange={(event) => patch({ messageZhTW: event.target.value })}
              placeholder={t(
                'Leave blank to fall back to the Simplified Chinese notice.'
              )}
            />
          </div>
          <div className='grid gap-2'>
            <Label htmlFor='restriction-en'>{t('Notice (English)')}</Label>
            <Textarea
              id='restriction-en'
              rows={2}
              value={draft.messageEn}
              onChange={(event) => patch({ messageEn: event.target.value })}
              placeholder={t(
                'Shown to all other languages, and returned to API callers.'
              )}
            />
          </div>
        </div>
      </div>
    </Dialog>
  )
}
