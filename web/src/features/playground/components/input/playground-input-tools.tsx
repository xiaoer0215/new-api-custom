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
import { CameraIcon, GlobeIcon, PaperclipIcon, Trash2Icon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  PromptInputButton,
  PromptInputTools,
  usePromptInputAttachments,
} from '@/components/ai-elements/prompt-input'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

import { ATTACHMENT_ACTIONS, getSearchActionNotice } from '../../lib'
import type { ParameterEnabled, PlaygroundConfig } from '../../types'
import { PlaygroundParameterPanel } from './playground-parameter-panel'

type PlaygroundInputToolsProps = {
  config: PlaygroundConfig
  disabled?: boolean
  hasMessages?: boolean
  onClearMessages?: () => void
  onConfigChange: <K extends keyof PlaygroundConfig>(
    key: K,
    value: PlaygroundConfig[K]
  ) => void
  onParameterEnabledChange: (
    key: keyof ParameterEnabled,
    value: boolean
  ) => void
  parameterEnabled: ParameterEnabled
}

export function PlaygroundInputTools({
  config,
  disabled,
  hasMessages = false,
  onClearMessages,
  onConfigChange,
  onParameterEnabledChange,
  parameterEnabled,
}: PlaygroundInputToolsProps) {
  const { t } = useTranslation()
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraStarting, setCameraStarting] = useState(false)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const cameraVideoRef = useRef<HTMLVideoElement>(null)
  const cameraStreamRef = useRef<MediaStream | null>(null)
  const attachments = usePromptInputAttachments()

  const stopCamera = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
    cameraStreamRef.current = null
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null
    }
  }, [])

  useEffect(() => {
    if (!cameraOpen) {
      stopCamera()
      return
    }

    let active = true
    setCameraStarting(true)
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error(t('Camera access is not supported by this browser'))
      setCameraOpen(false)
      setCameraStarting(false)
      return
    }

    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user' }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        cameraStreamRef.current = stream
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream
        }
      })
      .catch(() => {
        if (active) {
          toast.error(t('Unable to access the camera'))
          setCameraOpen(false)
        }
      })
      .finally(() => {
        if (active) setCameraStarting(false)
      })

    return () => {
      active = false
      stopCamera()
    }
  }, [cameraOpen, stopCamera, t])

  useEffect(() => () => stopCamera(), [stopCamera])

  const addImageFiles = (files: File[] | FileList) => {
    const images = [...files].filter((file) => file.type.startsWith('image/'))
    if (images.length === 0) {
      toast.error(t('Only image files are supported'))
      return
    }
    attachments.add(images)
  }

  const takeScreenshot = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error(t('Screen capture is not supported by this browser'))
      return
    }

    let stream: MediaStream | null = null
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'monitor' },
        audio: false,
      })
      const video = document.createElement('video')
      video.muted = true
      video.srcObject = stream
      await new Promise<void>((resolve) => {
        video.addEventListener('loadedmetadata', () => resolve(), {
          once: true,
        })
      })
      await video.play()

      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth || 1920
      canvas.height = video.videoHeight || 1080
      canvas
        .getContext('2d')
        ?.drawImage(video, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png')
      )
      if (!blob) throw new Error('Screenshot conversion failed')
      attachments.add([
        new File([blob], `screenshot-${Date.now()}.png`, {
          type: 'image/png',
        }),
      ])
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      toast.error(t('Unable to capture the screen'))
    } finally {
      stream?.getTracks().forEach((track) => track.stop())
    }
  }

  const takePhoto = async () => {
    const video = cameraVideoRef.current
    if (!video || !cameraStreamRef.current || cameraStarting) return

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 1280
    canvas.height = video.videoHeight || 720
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    )
    if (!blob) {
      toast.error(t('Unable to capture the photo'))
      return
    }
    attachments.add([
      new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' }),
    ])
    setCameraOpen(false)
  }

  const handleFileAction = (action: string) => {
    if (action === 'upload-file') {
      attachments.openFileDialog()
      return
    }
    if (action === 'upload-photo') {
      cameraInputRef.current?.click()
      return
    }
    if (action === 'take-screenshot') {
      void takeScreenshot()
      return
    }
    if (action === 'take-photo') setCameraOpen(true)
  }

  const handleSearchAction = () => {
    const notice = getSearchActionNotice()
    toast.info(t(notice.title))
  }

  const handleClearMessages = () => {
    onClearMessages?.()
    setClearConfirmOpen(false)
    toast.success(t('Conversation cleared'))
  }

  return (
    <>
      <PromptInputTools className='gap-1'>
        <Tooltip>
          <DropdownMenu>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={
                    <PromptInputButton
                      aria-label={t('Attach')}
                      className='text-muted-foreground hover:text-foreground hover:bg-muted/70 font-medium'
                      disabled={disabled}
                      variant='ghost'
                    />
                  }
                >
                  <PaperclipIcon size={16} />
                </DropdownMenuTrigger>
              }
            />
            <TooltipContent>
              <p>{t('Attach')}</p>
            </TooltipContent>
            <DropdownMenuContent align='start'>
              {ATTACHMENT_ACTIONS.map(({ action, icon: Icon, label }) => (
                <DropdownMenuItem
                  key={action}
                  onClick={() => handleFileAction(action)}
                >
                  <Icon className='mr-2' size={16} />
                  {t(label)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </Tooltip>

        <input
          accept='image/*'
          className='hidden'
          onChange={(event) => {
            if (event.currentTarget.files) {
              addImageFiles(event.currentTarget.files)
            }
            event.currentTarget.value = ''
          }}
          ref={cameraInputRef}
          type='file'
        />

        <Tooltip>
          <TooltipTrigger
            render={
              <PromptInputButton
                aria-label={t('Search')}
                className='text-muted-foreground hover:text-foreground hover:bg-muted/70 font-medium'
                disabled={disabled}
                onClick={handleSearchAction}
                variant='ghost'
              >
                <GlobeIcon size={16} />
              </PromptInputButton>
            }
          />
          <TooltipContent>
            <p>{t('Search')}</p>
          </TooltipContent>
        </Tooltip>

        <PlaygroundParameterPanel
          config={config}
          disabled={disabled}
          onConfigChange={onConfigChange}
          onParameterEnabledChange={onParameterEnabledChange}
          parameterEnabled={parameterEnabled}
        />

        {hasMessages && (
          <Tooltip>
            <TooltipTrigger
              render={
                <PromptInputButton
                  aria-label={t('Clear chat history')}
                  className='text-muted-foreground hover:text-destructive hover:bg-destructive/10 font-medium'
                  disabled={disabled || !hasMessages || !onClearMessages}
                  onClick={() => setClearConfirmOpen(true)}
                  variant='ghost'
                >
                  <Trash2Icon size={16} />
                </PromptInputButton>
              }
            />
            <TooltipContent>
              <p>{t('Clear chat history')}</p>
            </TooltipContent>
          </Tooltip>
        )}
      </PromptInputTools>

      <ConfirmDialog
        destructive
        desc={t(
          'All playground messages saved in this browser will be removed. This cannot be undone.'
        )}
        confirmText={t('Clear')}
        handleConfirm={handleClearMessages}
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title={t('Clear chat history?')}
      />

      <Dialog open={cameraOpen} onOpenChange={setCameraOpen}>
        <DialogContent className='sm:max-w-lg'>
          <DialogHeader>
            <DialogTitle>{t('Take photo')}</DialogTitle>
          </DialogHeader>
          <div className='overflow-hidden rounded-lg bg-black'>
            <video
              autoPlay
              className='aspect-video w-full object-contain'
              muted
              playsInline
              ref={cameraVideoRef}
            />
          </div>
          <DialogFooter>
            <Button
              disabled={cameraStarting}
              onClick={() => void takePhoto()}
              type='button'
            >
              <CameraIcon size={16} />
              {t('Take photo')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
