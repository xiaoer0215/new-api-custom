import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { DEFAULT_CONFIG, DEFAULT_PARAMETER_ENABLED } from '../constants'
import { useChatHandler } from '../hooks/use-chat-handler'
import { createStreamRequestController } from '../hooks/use-stream-request'
import { createUserMessage } from '../lib'

describe('conversation identity sent with chat requests', () => {
  test('non-streaming keeps the ID across turns and changes it for a new chat with identical content', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        choices: [{ message: { role: 'assistant', content: 'answer' } }],
      },
    })
    const { result } = renderHook(() =>
      useChatHandler({
        config: { ...DEFAULT_CONFIG, stream: false },
        parameterEnabled: DEFAULT_PARAMETER_ENABLED,
        onMessageUpdate: () => undefined,
      })
    )
    const opening = createUserMessage('identical content')
    const next = createUserMessage('next turn')
    const otherOpening = createUserMessage('identical content')

    for (const messages of [[opening], [opening, next], [otherOpening]]) {
      act(() => result.current.sendChat(messages))
      await waitFor(() => expect(result.current.isGenerating).toBe(false))
    }

    const headers = post.mock.calls.map((call) => call[2]?.headers)
    expect(headers).toEqual([
      { 'X-Session-ID': opening.key },
      { 'X-Session-ID': opening.key },
      { 'X-Session-ID': otherOpening.key },
    ])
    expect(otherOpening.key).not.toBe(opening.key)
  })

  test('streaming adds a per-conversation ID without losing authorization headers', async () => {
    const headers: Record<string, string>[] = []
    const controller = createStreamRequestController({
      getHeaders: async () => ({ Authorization: 'Bearer fixture-token' }),
      createSource: (_payload, requestHeaders) => {
        headers.push(requestHeaders)
        return {
          readyState: 0,
          addEventListener: () => undefined,
          close: () => undefined,
          stream: () => undefined,
        }
      },
      setStreaming: () => undefined,
    })
    const payload = {
      model: 'fixture-model',
      messages: [{ role: 'user' as const, content: 'identical content' }],
      stream: true,
    }
    const callbacks = {
      onUpdate: () => undefined,
      onComplete: () => undefined,
      onError: () => undefined,
    }
    await controller.send(payload, callbacks, 'first-conversation')
    await controller.send(payload, callbacks, 'first-conversation')
    await controller.send(payload, callbacks, 'second-conversation')
    expect(headers).toEqual([
      {
        Authorization: 'Bearer fixture-token',
        'X-Session-ID': 'first-conversation',
      },
      {
        Authorization: 'Bearer fixture-token',
        'X-Session-ID': 'first-conversation',
      },
      {
        Authorization: 'Bearer fixture-token',
        'X-Session-ID': 'second-conversation',
      },
    ])
    controller.dispose()
  })
})
