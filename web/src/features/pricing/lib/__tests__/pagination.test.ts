import { describe, expect, it } from 'vitest'

import { paginate } from '../pagination'

describe('pricing catalog pagination', () => {
  it('returns non-overlapping pages and the correct visible range', () => {
    const models = Array.from(
      { length: 31 },
      (_, index) => `model-${index + 1}`
    )

    const first = paginate(models, 1, 15)
    const second = paginate(models, 2, 15)
    const last = paginate(models, 3, 15)

    expect(first.pageItems).toHaveLength(15)
    expect(first.startIndex).toBe(0)
    expect(first.endIndex).toBe(15)
    expect(second.pageItems[0]).toBe('model-16')
    expect(second.endIndex).toBe(30)
    expect(last.pageItems).toEqual(['model-31'])
    expect(last.currentPage).toBe(3)
    expect(last.totalPages).toBe(3)
  })

  it('clamps requested pages and keeps an empty catalog on page one', () => {
    expect(paginate(['only'], 9, 15)).toMatchObject({
      currentPage: 1,
      totalPages: 1,
      startIndex: 0,
      endIndex: 1,
      pageItems: ['only'],
    })
    expect(paginate([], 4, 15)).toMatchObject({
      currentPage: 1,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
      pageItems: [],
    })
  })
})
