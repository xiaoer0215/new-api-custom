/*
Copyright (C) 2023-2026 QuantumNous
*/
import { expect, it } from 'vitest'

import { keySearchFilter } from '../key-search'

const row = {
  name: 'Claude_Code-生产',
  group: 'Codex-Pro',
  key: 'not-searchable-2743',
}
const labels = new Map([['Codex-Pro', '高速分组']])

it.each([
  'claude code',
  'CLAUDEcode',
  '生产 ２７４３',
  '高速 pro',
  'cdoex',
  'claud',
  'claudez',
  'cloude',
])('finds partial, normalized or mistyped terms in %s', (query) => {
  expect(keySearchFilter(query, labels)(row)).toBe(true)
})

it.each(['2744', 'cdx', 'clute', 'not-searchable', 'claude other'])(
  'does not guess short tokens, digits or hidden key data for %s',
  (query) => {
    expect(keySearchFilter(query, labels)(row)).toBe(false)
  }
)
