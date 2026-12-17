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
import type { FileUIPart } from 'ai'
import { BookOpen, Code2, PenLine, Wallet } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  PromptInput,
  PromptInputAttachment,
  PromptInputAttachments,
  PromptInputFooter,
  PromptInputTextarea,
  type PromptInputMessage,
} from '@/components/ai-elements/prompt-input'
import { Button } from '@/components/ui/button'

import { getSubmittableInputText } from '../../lib'
import type {
  ModelOption,
  GroupOption,
  ParameterEnabled,
  PlaygroundConfig,
} from '../../types'
import { PlaygroundInputControls } from './playground-input-controls'
import { PlaygroundInputTools } from './playground-input-tools'

interface PlaygroundInputProps {
  config: PlaygroundConfig
  onSubmit: (text: string, imageUrls?: string[]) => void
  onStop?: () => void
  disabled?: boolean
  isGenerating?: boolean
  models: ModelOption[]
  modelValue: string
  onModelChange: (value: string) => void
  isModelLoading?: boolean
  groups: GroupOption[]
  groupValue: string
  onGroupChange: (value: string) => void
  hasMessages?: boolean
  onConfigChange: <K extends keyof PlaygroundConfig>(
    key: K,
    value: PlaygroundConfig[K]
  ) => void
  onClearMessages?: () => void
  onParameterEnabledChange: (
    key: keyof ParameterEnabled,
    value: boolean
  ) => void
  parameterEnabled: ParameterEnabled
}

export function PlaygroundInput({
  config,
  onSubmit,
  onStop,
  disabled,
  isGenerating,
  models,
  modelValue,
  onModelChange,
  isModelLoading = false,
  groups,
  groupValue,
  onGroupChange,
  hasMessages = false,
  onConfigChange,
  onClearMessages,
  onParameterEnabledChange,
  parameterEnabled,
}: PlaygroundInputProps) {
  const { t } = useTranslation()
  const input = useRef<HTMLTextAreaElement>(null)
  const examples = [
    {
      icon: Wallet,
      label: t('Explain pricing'),
      prompt: t('Explain how token pricing and prompt caching work.'),
      color: 'text-blue-600',
    },
    {
      icon: Code2,
      label: t('Code'),
      prompt: t('Help me write a function that '),
      color: 'text-violet-600',
    },
    {
      icon: PenLine,
      label: t('Polish text'),
      prompt: t('Make this text clearer and more concise: '),
      color: 'text-emerald-600',
    },
    {
      icon: BookOpen,
      label: t('Translate'),
      prompt: t('Translate the following text: '),
      color: 'text-amber-600',
    },
  ]
  const [text, setText] = useState('')

  const handleSubmit = (message: PromptInputMessage) => {
    if (disabled || !models.length || !modelValue) return
    const imageUrls = (message.files ?? [])
      .filter(
        (file): file is FileUIPart =>
          file.mediaType?.startsWith('image/') === true
      )
      .map((file) => file.url)
    const submittableText = getSubmittableInputText(message, disabled)

    if (!submittableText && imageUrls.length === 0) return
    onSubmit(submittableText ?? '', imageUrls)
    setText('')
  }

  return (
    <div className='grid shrink-0 gap-3'>
      <PromptInput
        className='relative'
        groupClassName='bg-card border-border has-disabled:opacity-100 has-disabled:bg-card dark:has-disabled:bg-card overflow-hidden rounded-xl shadow-[0_6px_28px_-12px_rgba(20,40,80,0.18)] transition-colors focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10'
        onSubmit={handleSubmit}
      >
        <div className='flex flex-wrap gap-2 px-3 pt-3'>
          <PromptInputAttachments>
            {(attachment) => <PromptInputAttachment data={attachment} />}
          </PromptInputAttachments>
        </div>
        <PromptInputTextarea
          ref={input}
          autoComplete='off'
          autoCorrect='off'
          autoCapitalize='off'
          spellCheck={false}
          className='min-h-16 px-4 pt-3 pb-2 leading-6 md:min-h-20 md:text-base'
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          placeholder={t('Write a message or paste an image…')}
          value={text}
        />

        <PromptInputFooter className='px-3 pt-1 pb-3'>
          <PlaygroundInputControls
            disabled={disabled}
            groups={groups}
            groupValue={groupValue}
            isGenerating={isGenerating}
            isModelLoading={isModelLoading}
            models={models}
            modelValue={modelValue}
            onGroupChange={onGroupChange}
            onModelChange={onModelChange}
            onStop={onStop}
            text={text}
            tools={
              <PlaygroundInputTools
                config={config}
                disabled={disabled}
                hasMessages={hasMessages}
                onConfigChange={onConfigChange}
                onClearMessages={onClearMessages}
                onParameterEnabledChange={onParameterEnabledChange}
                parameterEnabled={parameterEnabled}
              />
            }
          />
        </PromptInputFooter>
      </PromptInput>
      {!hasMessages && (
        <div className='flex flex-wrap items-center justify-center gap-x-1 gap-y-1 sm:gap-x-4 sm:pt-2'>
          {examples.map(({ icon: Icon, label, prompt, color }) => (
            <Button
              key={label}
              size='sm'
              variant='ghost'
              onClick={() => {
                setText(prompt)
                input.current?.focus()
              }}
            >
              <Icon className={color} />
              {label}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
