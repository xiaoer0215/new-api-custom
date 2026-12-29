import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import {
  MonitorSettingsGrid,
  MonitorSettingsSection,
} from '../monitor-settings-section'

it('keeps monitor controls grouped under accessible section headings', () => {
  render(
    <>
      <MonitorSettingsSection
        title='Routing and health'
        description='Health and priority controls.'
      >
        <MonitorSettingsGrid>
          <label>
            Window minutes
            <input aria-label='Window minutes' />
          </label>
        </MonitorSettingsGrid>
      </MonitorSettingsSection>
      <MonitorSettingsSection
        title='Balance protection'
        description='Balance pause and recovery controls.'
      >
        <input aria-label='Balance threshold' />
      </MonitorSettingsSection>
    </>
  )

  const routing = screen.getByRole('region', { name: 'Routing and health' })
  expect(
    within(routing).getByRole('textbox', { name: 'Window minutes' })
  ).toBeVisible()
  expect(
    screen.getByRole('region', { name: 'Balance protection' })
  ).toBeVisible()
  expect(screen.getAllByRole('region')).toHaveLength(2)
})

it('keeps monitor controls single-column on narrow screens and adds columns at wider breakpoints', () => {
  const { container } = render(
    <MonitorSettingsGrid>
      <label>
        First
        <input aria-label='First' />
      </label>
      <label>
        Second
        <input aria-label='Second' />
      </label>
    </MonitorSettingsGrid>
  )
  const grid = container.firstElementChild
  expect(grid).not.toBeNull()
  expect(grid).toHaveClass('grid-cols-1')
  expect(grid).toHaveClass('sm:grid-cols-2')
  expect(grid).toHaveClass('2xl:grid-cols-3')
})
