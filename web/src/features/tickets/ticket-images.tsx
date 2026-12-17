/*
Copyright (C) 2023-2026 QuantumNous
*/
import { ImagePlus, X } from 'lucide-react'
import {
  type ClipboardEvent,
  type Ref,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

const MAX_IMAGE_COUNT = 6
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const readFileAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener(
      'load',
      () => resolve(String(reader.result || '')),
      { once: true }
    )
    reader.addEventListener('error', () => reject(new Error(file.name)), {
      once: true,
    })
    reader.readAsDataURL(file)
  })

export type TicketImageInput = {
  paste: (event: ClipboardEvent<HTMLTextAreaElement>) => void
}

export function ImageUploader({
  ref,
  value,
  onChange,
  disabled,
  onUploadingChange,
  compact,
}: {
  ref?: Ref<TicketImageInput>
  value: string[]
  onChange: (images: string[]) => void
  disabled: boolean
  onUploadingChange: (pending: boolean) => void
  compact?: boolean
}) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const images = Array.isArray(value) ? value : []
  const busy = useRef(false)
  const uploadFiles = async (list: File[]) => {
    if (!list.length || disabled || busy.current) return
    const remain = MAX_IMAGE_COUNT - images.length
    if (list.length > remain) return toast.error(t('最多只能上传 6 张图片'))
    busy.current = true
    setUploading(true)
    onUploadingChange?.(true)
    const uploaded = []
    try {
      for (const file of list) {
        if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
          toast.error(`${file.name} ${t('不是图片文件')}`)
          continue
        }
        if (file.size > MAX_IMAGE_BYTES) {
          toast.error(`${file.name} ${t('超过 5MB 限制')}`)
          continue
        }
        const dataUrl = await readFileAsDataUrl(file)
        const res = await api.post(
          '/api/ticket/upload',
          { image: dataUrl, filename: file.name || `ticket-${Date.now()}.png` },
          { skipErrorHandler: true }
        )
        if (!res.data?.success || !res.data?.data?.url) {
          throw new Error(res.data?.message || t('图片上传失败'))
        }
        uploaded.push(res.data.data.url)
      }
      if (uploaded.length) {
        onChange([...images, ...uploaded].slice(0, MAX_IMAGE_COUNT))
        toast.success(t('图片已上传'))
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('图片上传失败'))
    } finally {
      busy.current = false
      setUploading(false)
      onUploadingChange?.(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }
  useImperativeHandle(ref, () => ({
    paste(event) {
      const files = [...event.clipboardData.files].filter((file) =>
        file.type.startsWith('image/')
      )
      if (!files.length) return
      event.preventDefault()
      void uploadFiles(files)
    },
  }))
  const [showUpload, setShowUpload] = useState(false)
  const unavailable = disabled || uploading || images.length >= MAX_IMAGE_COUNT
  return (
    <div className={cn('min-w-0 space-y-2', compact && 'shrink')}>
      <input
        ref={inputRef}
        type='file'
        accept='image/png,image/jpeg,image/webp,image/gif'
        multiple
        className='hidden'
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          void uploadFiles(files)
        }}
      />
      <div className='flex flex-wrap items-center gap-2'>
        {compact ? (
          <Popover open={showUpload} onOpenChange={setShowUpload}>
            <PopoverTrigger
              render={
                <Button
                  variant='ghost'
                  size='sm'
                  disabled={unavailable}
                  aria-label={t('上传图片')}
                />
              }
            >
              <ImagePlus aria-hidden />
              <span className='max-sm:sr-only'>
                {uploading ? t('上传中...') : t('上传图片')}
              </span>
            </PopoverTrigger>
            <PopoverContent
              align='start'
              side='top'
              className='w-72 max-w-[90vw] gap-2 text-xs leading-5'
            >
              <p>{t('Paste an image with Ctrl+V or ⌘V')}</p>
              <p>{t('请勿上传任何隐私、密钥截图，图片上传至公共图床。')}</p>
              <span className='text-muted-foreground'>
                {t('单张最大 5MB，最多 6 张。')}
              </span>
              <Button
                size='sm'
                type='button'
                disabled={unavailable}
                onClick={() => {
                  inputRef.current?.click()
                  setShowUpload(false)
                }}
              >
                <ImagePlus aria-hidden />
                {t('上传图片')}
              </Button>
            </PopoverContent>
          </Popover>
        ) : (
          <>
            <Button
              variant='ghost'
              size='sm'
              type='button'
              disabled={unavailable}
              onClick={() => inputRef.current?.click()}
              className='px-1'
            >
              <ImagePlus aria-hidden />
              {uploading ? t('上传中...') : t('上传图片')}
            </Button>
            <span className='text-muted-foreground text-xs'>
              {t('单张最大 5MB，最多 6 张。')}{' '}
              {t('Paste an image with Ctrl+V or ⌘V')}
            </span>
          </>
        )}
      </div>
      {images.length > 0 && (
        <div className='flex max-h-24 flex-wrap gap-1 overflow-auto'>
          {images.map((url) => (
            <div
              key={url}
              className='bg-muted relative overflow-hidden rounded-md border'
            >
              <a href={url} target='_blank' rel='noreferrer'>
                <img
                  alt={t('Attachment')}
                  src={url}
                  className='size-14 object-cover'
                />
              </a>
              <button
                disabled={uploading || disabled}
                type='button'
                aria-label={t('Remove')}
                className='bg-background/85 absolute top-1 right-1 rounded-md p-1'
                onClick={() => onChange(images.filter((x) => x !== url))}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
