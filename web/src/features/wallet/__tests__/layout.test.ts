import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { WALLET_CONTENT_FRAME_CLASS } from '../layout'

const walletTheme = readFileSync('src/styles/wallet-theme.css', 'utf8')

describe('wallet page content frame', () => {
  it('uses a centered desktop width while remaining fluid on small screens', () => {
    expect(WALLET_CONTENT_FRAME_CLASS).toBe('wallet-content-frame')
    expect(walletTheme).toMatch(
      /\.wallet-content-frame\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*1200px;[^}]*margin-inline:\s*auto;/s
    )
  })
})
