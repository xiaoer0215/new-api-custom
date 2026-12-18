import { describe, expect, it } from 'vitest'

import {
  DEFAULT_TOP_NOTICE_ROUTES,
  buildTopNoticeRoutePickerSelection,
  getTopNoticeEndAtPreset,
  normalizeTopNoticeRouteSelection,
  TOP_NOTICE_ALL_ROUTES_VALUE,
} from '@/lib/top-notice'

describe('top notice route and date presets', () => {
  it('selects every display page from the All option', () => {
    expect(
      normalizeTopNoticeRouteSelection([], [TOP_NOTICE_ALL_ROUTES_VALUE])
    ).toHaveLength(DEFAULT_TOP_NOTICE_ROUTES.length)
  })

  it('clears every display page when All is deselected', () => {
    const allRoutes = buildTopNoticeRoutePickerSelection([
      ...DEFAULT_TOP_NOTICE_ROUTES,
    ])
    expect(
      normalizeTopNoticeRouteSelection(allRoutes, allRoutes.slice(1))
    ).toEqual([])
  })

  it('keeps remaining pages when one page is removed from an All selection', () => {
    const allRoutes = buildTopNoticeRoutePickerSelection([
      ...DEFAULT_TOP_NOTICE_ROUTES,
    ])
    const next = allRoutes.filter((route) => route !== '/keys')
    expect(normalizeTopNoticeRouteSelection(allRoutes, next)).not.toContain(
      '/keys'
    )
    expect(normalizeTopNoticeRouteSelection(allRoutes, next)).toEqual(
      DEFAULT_TOP_NOTICE_ROUTES.filter((route) => route !== '/keys')
    )
  })

  it('adds calendar days to the notice start time and preserves its time of day', () => {
    expect(getTopNoticeEndAtPreset('2026-11-28T13:30:00.000Z', 7)).toBe(
      '2026-12-05T13:30:00.000Z'
    )
  })
})
