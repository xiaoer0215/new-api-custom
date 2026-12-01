import assert from 'node:assert/strict'

import { describe, test } from 'vitest'

import type { TopupInfo } from '../types'
import {
  estimateProcessingFeeFromTotal,
  getProcessingFeeForAmount,
} from './processing-fee'

const topupInfo = {
  processing_fee_threshold: 100,
  processing_fee_amount: 1,
  processing_fee_rate: 5,
  processing_fee_methods: ['alipay'],
  processing_fee_tiers: [],
} as unknown as TopupInfo

describe('wallet processing fee display', () => {
  test('calculates fixed and percentage fees only for configured methods', () => {
    assert.equal(getProcessingFeeForAmount(20, 'alipay', topupInfo), 2)
    assert.equal(getProcessingFeeForAmount(20, 'wxpay', topupInfo), 0)
  })

  test('recovers the fee from the server total', () => {
    assert.equal(estimateProcessingFeeFromTotal(22, 'alipay', topupInfo), 2)
  })
})
