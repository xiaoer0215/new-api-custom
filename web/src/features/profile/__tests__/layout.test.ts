import { describe, expect, it } from 'vitest'

import { PROFILE_CONTENT_FRAME_CLASS } from '../layout'

describe('profile page content frame', () => {
  it('stays full-width on small screens and centers within a desktop maximum', () => {
    const classes = PROFILE_CONTENT_FRAME_CLASS.split(' ')

    expect(classes).toContain('w-full')
    expect(classes).toContain('min-w-0')
    expect(classes).toContain('mx-auto')
    expect(classes).toContain('max-w-[1200px]')
  })
})
