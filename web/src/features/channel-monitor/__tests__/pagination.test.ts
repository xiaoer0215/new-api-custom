import { describe, expect, it } from 'vitest'

import { getPageCount, getPageRows } from '../pagination'

describe('channel monitor pagination', () => {
  it('uses the selected page size to determine visible rows and page count', () => {
    const rows = Array.from({ length: 29 }, (_, index) => index + 1)

    expect(getPageCount(rows.length, 20)).toBe(2)
    expect(getPageRows(rows, 1, 20)).toEqual(rows.slice(0, 20))
    expect(getPageRows(rows, 2, 20)).toEqual(rows.slice(20))
  })

  it('clamps a stale page after filtering reduces the result count', () => {
    expect(getPageRows(['kept'], 3, 10)).toEqual(['kept'])
  })
})
