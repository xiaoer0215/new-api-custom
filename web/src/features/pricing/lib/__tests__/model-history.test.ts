import { describe, expect, it } from 'vitest'

import { getRecentModelNames } from '../model-history'

const now = Date.parse('2026-11-26T14:00:00+08:00')

describe('getRecentModelNames', () => {
  it('hides badges for bulk additions but keeps a later single addition visible', () => {
    const bulkTime = '2026-11-26T11:35:52.708+08:00'
    const bulk = Array.from({ length: 10 }, (_, index) => ({
      at: bulkTime,
      kind: 'model',
      name: `bulk-model-${index}`,
      field: 'Model',
    }))

    const result = getRecentModelNames(
      [
        ...bulk,
        {
          at: '2026-11-26T13:07:54.258+08:00',
          kind: 'model',
          name: 'claude-opus-5-5',
          field: 'Model',
        },
      ],
      now
    )

    expect(result).toEqual(new Set(['claude-opus-5-5']))
  })

  it('ignores markers outside the last 30 days and duplicate price-field events', () => {
    const result = getRecentModelNames(
      [
        {
          at: '2026-10-26T13:59:59+08:00',
          kind: 'model',
          name: 'old-model',
          field: 'Model',
        },
        {
          at: '2026-11-26T13:59:00+08:00',
          kind: 'model',
          name: 'new-model',
          field: 'Model',
        },
        {
          at: '2026-11-26T13:59:00+08:00',
          kind: 'model',
          name: 'new-model',
          field: 'Input',
        },
      ],
      now
    )

    expect(result).toEqual(new Set(['new-model']))
  })
})
