/*
Copyright (C) 2023-2026 QuantumNous
*/
import { History, MessageCirclePlus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { toIntlLocale } from '@/i18n/languages'

import {
  saveConversations,
  type SavedConversation,
} from '../../lib/storage/storage'
import type { Message } from '../../types'

export function ConversationToolbar(props: {
  messages: Message[]
  disabled: boolean
  history: SavedConversation[]
  onHistory: (history: SavedConversation[]) => void
  replace: (rows: Message[]) => void
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  function store(next: SavedConversation[]) {
    if (!saveConversations(next)) {
      toast.error(
        t(
          'Not enough browser storage. Delete an older conversation and try again.'
        )
      )
      return false
    }
    props.onHistory(next.slice(0, 20))
    return true
  }
  function switchTo(target?: SavedConversation) {
    const next = props.history.filter((item) => item !== target)
    if (props.messages.length) {
      next.unshift({ at: Date.now(), messages: props.messages })
    }
    if (!store(next)) return
    props.replace(target?.messages || [])
    setOpen(false)
  }
  return (
    <header className='flex shrink-0 items-center justify-between gap-3 px-3 py-3 sm:px-5 sm:py-5'>
      <h1 className='text-xl font-semibold tracking-tight sm:text-[23px] sm:leading-8'>
        {t('Playground')}
      </h1>
      <div className='flex gap-2'>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger
            render={
              <Button
                size='icon-lg'
                variant='ghost'
                disabled={props.disabled}
                aria-label={t('Chat history')}
                title={t('Chat history')}
              />
            }
          >
            <History />
          </DialogTrigger>
          <DialogContent className='sm:max-w-md'>
            <DialogHeader>
              <DialogTitle>{t('Chat history')}</DialogTitle>
            </DialogHeader>
            <div className='max-h-[60dvh] divide-y overflow-auto'>
              {!props.history.length && (
                <p className='text-muted-foreground py-8 text-center text-sm'>
                  {t('No saved conversations')}
                </p>
              )}
              {props.history.map((item, i) => (
                <div className='flex items-center gap-2' key={item.at}>
                  <button
                    type='button'
                    className='hover:bg-muted min-w-0 flex-1 rounded-md px-2 py-3 text-start'
                    onClick={() => switchTo(item)}
                  >
                    <strong className='block truncate font-medium'>
                      {item.messages
                        .find((m) => m.from === 'user')
                        ?.versions.at(-1)?.content || t('Conversation')}
                    </strong>
                    <time className='text-muted-foreground text-xs'>
                      {new Date(item.at).toLocaleString(
                        toIntlLocale(i18n.language)
                      )}
                    </time>
                  </button>
                  <Button
                    tone='danger'
                    aria-label={t('Delete')}
                    variant='ghost'
                    size='icon-sm'
                    onClick={() =>
                      store(props.history.filter((_, j) => j !== i))
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
        <Button
          size='lg'
          variant='outline'
          disabled={props.disabled}
          onClick={() => switchTo()}
        >
          <MessageCirclePlus />
          {t('New chat')}
        </Button>
      </div>
    </header>
  )
}
