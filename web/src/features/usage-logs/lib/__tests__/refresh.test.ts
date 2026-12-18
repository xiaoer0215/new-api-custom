/*
Copyright (C) 2023-2026 QuantumNous
*/
import { expect, it } from 'vitest'

import { commonLogRefresh } from '../refresh'

it('refreshes today and a live selected interval once per minute', () => {
  const now = Date.now()
  expect(commonLogRefresh({}).refetchInterval).toBe(60_000)
  expect(
    commonLogRefresh({ startTime: now - 1000, endTime: now + 60000 })
      .refetchInterval
  ).toBe(60_000)
  expect(commonLogRefresh({}).refetchIntervalInBackground).toBe(false)
})

it('keeps completed and future ranges still', () => {
  expect(commonLogRefresh({ endTime: Date.now() - 1 }).refetchInterval).toBe(
    false
  )
  expect(
    commonLogRefresh({ startTime: Date.now() + 60000 }).refetchInterval
  ).toBe(false)
})
