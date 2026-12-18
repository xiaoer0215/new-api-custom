import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { SectionPageLayout } from '../section-page-layout'

function renderSectionPage(className?: string) {
  const root = createRootRoute()
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => (
      <SectionPageLayout className={className}>
        <SectionPageLayout.Title>Member upgrade</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <p>Upgrade details</p>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    ),
  })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  return render(<RouterProvider router={router} />)
}

afterEach(() => cleanup())

it('applies the optional centered frame to the page header and content', async () => {
  renderSectionPage('mx-auto w-full min-w-0 max-w-[1200px]')

  const heading = await screen.findByRole('heading', { name: 'Member upgrade' })
  const content = screen.getByText('Upgrade details')
  const frame = heading.closest('.mx-auto')

  expect(frame).not.toBeNull()
  expect(frame).toHaveClass('w-full', 'min-w-0', 'max-w-[1200px]')
  expect(content.closest('.mx-auto')).toBe(frame)
})

it('leaves the page width unchanged when no frame class is provided', async () => {
  renderSectionPage()

  const heading = await screen.findByRole('heading', { name: 'Member upgrade' })

  expect(heading.closest('.mx-auto')).toBeNull()
})
