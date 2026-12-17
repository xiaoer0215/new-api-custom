/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { InboxSelect } from '@/components/console/inbox'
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
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  CATEGORY_OPTIONS,
  PRIORITY_OPTIONS,
  getRef,
  isMeaningful,
  type TicketDetail,
} from './ticket'
import { ImageUploader, type TicketImageInput } from './ticket-images'

type Recipient = {
  id: number
  role: number
  username: string
  display_name: string
  email: string
}
export function TicketCreate(props: {
  admin: boolean
  onClose: () => void
  onCreated: (ref: string) => void
}) {
  const { t } = useTranslation()
  const role = useAuthStore((s) => s.auth.user?.role ?? 0)
  const [recipient, setRecipient] = useState<Recipient>()
  const [q, setQ] = useState('')
  const [keyword, setKeyword] = useState('')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('general')
  const [priority, setPriority] = useState('normal')
  const [content, setContent] = useState('')
  const [images, setImages] = useState<string[]>([])
  const imageInput = useRef<TicketImageInput>(null)
  const [uploading, setUploading] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setKeyword(q.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [q])
  const recipients = useQuery({
    queryKey: ['ticket', 'recipients', role, keyword],
    enabled: props.admin && !!keyword && !recipient,
    queryFn: async ({ signal }) => {
      const { data } = await api.get('/api/user/search', {
        params: { keyword, p: 1, page_size: 8 },
        signal,
        disableDuplicate: true,
      })
      if (!data.success) throw new Error(data.message || t('Request failed'))
      const users: Recipient[] = data.data?.items || []
      return users.filter((u) => role === ROLE.SUPER_ADMIN || u.role < role)
    },
  })
  const create = useMutation({
    mutationFn: async () => {
      const { data } = await api.post(
        props.admin ? '/api/ticket/admin/' : '/api/ticket/self',
        {
          title: title.trim(),
          content: content.trim(),
          category,
          priority,
          images,
          ...(props.admin ? { user_id: recipient?.id } : {}),
        }
      )
      if (!data.success || !data.data?.ticket) {
        throw new Error(data.message || t('Request failed'))
      }
      return data.data as TicketDetail
    },
    onSuccess: (data) => {
      toast.success(t('工单已创建'))
      props.onCreated(getRef(data.ticket))
    },
  })
  const submit = () => {
    if (props.admin && !recipient) return toast.error(t('Select a user first'))
    if (!title.trim()) return toast.error(t('请输入标题'))
    if (!content.trim()) return toast.error(t('请输入问题描述'))
    if (!isMeaningful(content)) {
      return toast.error(
        t(
          '工单内容至少 15 个有效字符，请描述清楚问题，不能使用纯数字、重复字符或占位内容'
        )
      )
    }
    create.mutate()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !create.isPending) props.onClose()
      }}
    >
      <DialogContent className='max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-lg sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>{t('新建工单')}</DialogTitle>
        </DialogHeader>
        <div className='space-y-3 overflow-auto px-1 py-1'>
          {props.admin && (
            <div className='space-y-2'>
              <Label htmlFor='ticket-recipient'>{t('User')}</Label>
              {recipient ? (
                <div className='bg-muted flex items-center justify-between gap-1 rounded-md px-3 py-1'>
                  <span className='truncate'>
                    #{recipient.id} {recipient.username} · {recipient.email}
                  </span>
                  <Button
                    size='sm'
                    variant='ghost'
                    onClick={() => setRecipient(undefined)}
                  >
                    {t('Change')}
                  </Button>
                </div>
              ) : (
                <>
                  <Input
                    id='ticket-recipient'
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t('Search a user by ID, username or email')}
                  />
                  {q.trim() && (
                    <div className='max-h-36 overflow-auto rounded border p-1 text-xs'>
                      {keyword !== q.trim() || recipients.isLoading
                        ? t('Loading...')
                        : null}
                      {recipients.isError && (
                        <p role='alert'>{recipients.error.message}</p>
                      )}
                      {keyword === q.trim() &&
                        recipients.data?.length === 0 &&
                        t('No matching users')}
                      {keyword === q.trim() &&
                        recipients.data?.map((u) => (
                          <button
                            type='button'
                            key={u.id}
                            className='hover:bg-muted flex w-full items-center justify-between gap-2 rounded px-2 py-2'
                            onClick={() => setRecipient(u)}
                          >
                            <span className='truncate'>
                              {u.username || u.display_name}
                            </span>
                            <span className='text-muted-foreground truncate'>
                              #{u.id} {u.email}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          <Label htmlFor='ticket-title'>{t('Title')}</Label>
          <Input
            id='ticket-title'
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('请简短描述你的问题')}
          />
          <div className='grid grid-cols-2 gap-3'>
            <div className='grid min-w-0 gap-2 text-sm'>
              <span>{t('Category')}</span>
              <InboxSelect
                label={t('Category')}
                value={category}
                options={CATEGORY_OPTIONS.map((item) => ({
                  value: item.value,
                  label: t(item.label),
                }))}
                onChange={setCategory}
                className='w-full text-sm data-[size=default]:h-9'
              />
            </div>
            <div className='grid min-w-0 gap-2 text-sm'>
              <span>{t('Priority')}</span>
              <InboxSelect
                label={t('Priority')}
                value={priority}
                options={PRIORITY_OPTIONS.map((item) => ({
                  value: item.value,
                  label: t(item.label),
                }))}
                onChange={setPriority}
                className='w-full text-sm data-[size=default]:h-9'
              />
            </div>
          </div>
          <Label htmlFor='ticket-body'>{t('Description')}</Label>
          <Textarea
            onPaste={(event) => imageInput.current?.paste(event)}
            className='h-36 resize-none'
            id='ticket-body'
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={t(
              '请写清楚出现问题的页面、操作步骤、报错信息。可以上传截图。'
            )}
          />
          <ImageUploader
            ref={imageInput}
            value={images}
            onChange={setImages}
            disabled={create.isPending}
            onUploadingChange={setUploading}
          />
          <p className='text-muted-foreground text-xs'>
            {t('请勿上传任何隐私、密钥截图，图片上传至公共图床。')}
          </p>
          {create.isError && (
            <p className='text-destructive' role='alert'>
              {create.error.message}
            </p>
          )}
        </div>
        <DialogFooter className='flex-row justify-end'>
          <Button
            variant='outline'
            disabled={create.isPending}
            onClick={props.onClose}
          >
            {t('Cancel')}
          </Button>
          <Button disabled={uploading || create.isPending} onClick={submit}>
            {uploading ? t('图片上传中') : t('提交工单')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
