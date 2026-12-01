import i18next from 'i18next'
import { expect, test } from 'vitest'

import zh from '@/i18n/locales/zh.json'

import { renderAuditContent } from '../format'

test('maintenance audit logs translate operation and review values without modifying stored parameters', async () => {
  const language = i18next.createInstance()
  await language.init({ lng: 'zh', resources: { zh } })
  const operation = {
    op: {
      action: 'channel.models.batch',
      params: { mode: 'move', added: 2, removed: 2 },
    },
  }
  const text = renderAuditContent(operation, language.t.bind(language))
  expect(text).toContain(language.t('Move from source to target channels'))
  expect(operation.op.params.mode).toBe('move')
  expect(
    renderAuditContent(
      {
        op: {
          action: 'channel.models.review',
          params: { count: 2, status: 'ignored' },
        },
      },
      language.t.bind(language)
    )
  ).toContain(language.t('Ignored'))
})
