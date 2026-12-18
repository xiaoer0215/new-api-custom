import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { AFFILIATE_CONTENT_FRAME_CLASS } from '../layout'

const affiliateStyles = readFileSync(
  'src/features/affiliate/affiliate.css',
  'utf8'
)

describe('affiliate page content frame', () => {
  it('uses a centered desktop width while remaining fluid on small screens', () => {
    expect(AFFILIATE_CONTENT_FRAME_CLASS).toContain('affiliate-page')
    expect(affiliateStyles).toMatch(
      /\.affiliate-page\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*1200px;[^}]*margin-inline:\s*auto;/s
    )
  })
})
