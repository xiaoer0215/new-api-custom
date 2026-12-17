import { Orbit } from 'lucide-react'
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

import { cn } from '@/lib/utils'

import { ConversationToolbar } from './components/chat/conversation-toolbar'
import { PlaygroundChat } from './components/chat/playground-chat'
import { PlaygroundInput } from './components/input/playground-input'
import {
  useChatHandler,
  usePlaygroundConversation,
  usePlaygroundOptions,
  usePlaygroundState,
} from './hooks'
import { loadConversations, saveConversations } from './lib/storage/storage'

export function Playground() {
  const {
    config,
    parameterEnabled,
    messages,
    isLoadingMessages,
    models,
    groups,
    updateMessages,
    setModels,
    setGroups,
    updateConfig,
    updateParameterEnabled,
    clearMessages,
  } = usePlaygroundState()

  const { sendChat, stopGeneration, isGenerating } = useChatHandler({
    config,
    parameterEnabled,
    onMessageUpdate: updateMessages,
  })

  const {
    editingMessageKey,
    handleSendMessage,
    handleRegenerateMessage,
    handleEditMessage,
    handleEditOpenChange,
    applyEdit,
    handleDeleteMessage,
  } = usePlaygroundConversation({
    messages,
    updateMessages,
    sendChat,
  })

  const { t } = useTranslation()
  const [history, setHistory] = useState(loadConversations)
  const [revision, setRevision] = useState(0)
  const empty = !isLoadingMessages && !messages.length
  const handleClearMessages = () => {
    saveConversations([])
    setHistory([])
    handleEditOpenChange(false)
    clearMessages()
  }

  const { isLoadingModels } = usePlaygroundOptions({
    currentGroup: config.group,
    currentModel: config.model,
    setGroups,
    setModels,
    updateConfig,
  })

  return (
    <div className='console-workspace relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden'>
      <ConversationToolbar
        disabled={isLoadingMessages || isGenerating}
        messages={messages}
        history={history}
        onHistory={setHistory}
        replace={(rows) => {
          handleEditOpenChange(false)
          updateMessages(rows)
          setRevision((i) => i + 1)
        }}
      />
      <div
        className={cn('flex min-h-0 flex-1 flex-col', empty && 'overflow-auto')}
      >
        {/* Full-width scroll container: scrolling works even over side whitespace */}
        {!empty && (
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            <PlaygroundChat
              messages={messages}
              isLoadingMessages={isLoadingMessages}
              onRegenerateMessage={handleRegenerateMessage}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onSelectPrompt={handleSendMessage}
              isGenerating={isGenerating}
              editingKey={editingMessageKey}
              onCancelEdit={handleEditOpenChange}
              onSaveEdit={(newContent) => applyEdit(newContent, false)}
              onSaveEditAndSubmit={(newContent) => applyEdit(newContent, true)}
            />
          </div>
        )}

        {/* Input area: center content and constrain to the same container width */}
        <div
          className={cn(
            'mx-auto w-full max-w-[852px] shrink-0 px-3 pb-3 sm:px-4 sm:pb-4',
            empty && 'my-auto pt-5 sm:pb-[8vh]'
          )}
        >
          {empty && (
            <div className='mb-7 text-center'>
              <Orbit
                aria-hidden='true'
                className='text-primary mx-auto mb-5 size-11 sm:size-12'
                strokeWidth={1.55}
              />
              <h2 className='text-xl font-semibold tracking-tight sm:text-[26px]'>
                {t('What would you like to talk about?')}
              </h2>
            </div>
          )}
          <PlaygroundInput
            key={revision}
            config={config}
            disabled={isGenerating}
            groups={groups}
            groupValue={config.group}
            isGenerating={isGenerating}
            isModelLoading={isLoadingModels}
            modelValue={config.model}
            models={models}
            onGroupChange={(value) => updateConfig('group', value)}
            onConfigChange={updateConfig}
            onClearMessages={handleClearMessages}
            onModelChange={(value) => updateConfig('model', value)}
            onParameterEnabledChange={updateParameterEnabled}
            onStop={stopGeneration}
            onSubmit={handleSendMessage}
            parameterEnabled={parameterEnabled}
            hasMessages={messages.length > 0}
          />
        </div>
      </div>
    </div>
  )
}
