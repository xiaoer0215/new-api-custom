import { renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import * as api from '../api'
import { useTopupInfo } from './use-topup-info'

it.each([
  { minimum: 75, expected: 75 },
  { minimum: undefined, expected: 10 },
])(
  'applies the returned Waffo minimum of $minimum to its separate payment buttons',
  async ({ minimum, expected }) => {
    vi.spyOn(api, 'getTopupInfo').mockResolvedValue({
      success: true,
      data: {
        enable_online_topup: false,
        enable_waffo_topup: true,
        waffo_min_topup: 10,
        pay_methods: [{ type: 'waffo', name: 'Waffo', min_topup: minimum }],
        waffo_pay_methods: [{ name: 'Card' }],
        min_topup: 100,
        stripe_min_topup: 50,
        amount_options: [],
        discount: {},
      },
    })
    const { result } = renderHook(() => useTopupInfo())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.topupInfo?.waffo_min_topup).toBe(expected)
    expect(result.current.topupInfo?.pay_methods).toEqual([])
  }
)
