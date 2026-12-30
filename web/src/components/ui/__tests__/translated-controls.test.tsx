import { render, screen } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { expect, it } from 'vitest'

import { Button } from '../button'
import { Tabs, TabsList, TabsTrigger } from '../tabs'

function translateLabel(control: HTMLElement, mode: 'wrap' | 'replace') {
  const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT)
  const label = walker.nextNode()
  if (!(label instanceof Text)) throw new Error('Missing control text')
  const wrapper = document.createElement(mode === 'wrap' ? 'span' : 'font')
  wrapper.className = 'immersive-translate-target-wrapper'
  label.replaceWith(wrapper)
  if (mode === 'wrap') {
    label.data = '译文'
    wrapper.append(label)
  } else {
    wrapper.textContent = '译文'
  }
}

it.each(['wrap', 'replace'] as const)(
  'keeps a translated action usable when a progress icon appears after a %s',
  (mode) => {
    function Action({ pending }: { pending: boolean }) {
      return (
        <Button disabled={pending}>
          {pending && <i role='status' />}
          {pending ? 'Saving' : 'Save'}
        </Button>
      )
    }
    const { rerender } = render(<Action pending={false} />)
    const control = screen.getByRole('button', { name: 'Save' })
    control.focus()
    translateLabel(control, mode)
    rerender(<Action pending />)
    expect(screen.getByRole('status')).toBeVisible()
    expect(control).toHaveAccessibleName('Saving')
    expect(control).toBeDisabled()
    rerender(<Action pending={false} />)
    expect(control).toHaveAccessibleName('Save')
  }
)

it('removes a translated conditional label without losing the button in a portal', () => {
  function Popup({ expanded }: { expanded: boolean }) {
    return createPortal(
      <Button aria-label='Options'>
        <i aria-hidden />
        {expanded && 'Options'}
      </Button>,
      document.body
    )
  }
  const { rerender } = render(<Popup expanded />)
  const control = screen.getByRole('button', { name: 'Options' })
  translateLabel(control, 'wrap')
  rerender(<Popup expanded={false} />)
  expect(control).toBeVisible()
  expect(control).not.toHaveTextContent('译文')
})

it('keeps the active tab and its translation when a leading badge appears', () => {
  function Navigation({ badge }: { badge: boolean }) {
    return (
      <Tabs defaultValue='wallet'>
        <TabsList>
          <TabsTrigger value='wallet'>
            {badge && <i role='status' />}
            Wallet
          </TabsTrigger>
        </TabsList>
      </Tabs>
    )
  }
  const { rerender } = render(<Navigation badge={false} />)
  const tab = screen.getByRole('tab')
  translateLabel(tab, 'replace')
  rerender(<Navigation badge />)
  expect(tab).toHaveAccessibleName('译文')
  expect(tab).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('status')).toBeVisible()
})
