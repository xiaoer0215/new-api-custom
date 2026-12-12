import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { Tabs, TabsList, TabsTrigger } from '../tabs'

it('lets a horizontal tab list grow to contain wrapped rows when wrapping is enabled', () => {
  render(
    <Tabs defaultValue='first'>
      <TabsList wrap>
        <TabsTrigger value='first'>First</TabsTrigger>
        <TabsTrigger value='second'>Second</TabsTrigger>
      </TabsList>
    </Tabs>
  )

  expect(screen.getByRole('tablist')).toHaveClass(
    'flex-wrap',
    'group-data-horizontal/tabs:h-auto'
  )
  expect(screen.getByRole('tablist')).not.toHaveClass('group-data-horizontal/tabs:h-8')
})
