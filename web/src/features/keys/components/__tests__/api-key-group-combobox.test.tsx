/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import assert from 'node:assert/strict'

import { Window } from 'happy-dom'
import { afterAll, describe, test } from 'vitest'

const domWindow = new Window()
const domGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLButtonElement',
  'HTMLInputElement',
  'SVGElement',
  'Node',
  'Element',
  'Event',
  'KeyboardEvent',
  'PointerEvent',
  'CustomEvent',
  'MutationObserver',
  'ResizeObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
] as const

for (const key of domGlobals) {
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: domWindow[key],
  })
}

let shouldReduceMotion = false
const reducedMotionMediaQuery = domWindow.matchMedia('(prefers-reduced-motion)')
Object.defineProperty(reducedMotionMediaQuery, 'matches', {
  configurable: true,
  get: () => shouldReduceMotion,
})
Object.defineProperty(domWindow, 'matchMedia', {
  configurable: true,
  value: () => reducedMotionMediaQuery,
})

function setReducedMotion(value: boolean) {
  shouldReduceMotion = value
  reducedMotionMediaQuery.dispatchEvent(new domWindow.Event('change'))
}

const { act, useState } = await import('react')
const { createRoot } = await import('react-dom/client')
const { createInstance } = await import('i18next')
const { I18nextProvider, initReactI18next } = await import('react-i18next')
const { ApiKeyGroupCombobox } = await import('../api-key-group-combobox')
const { apiKeyGroupOption } = await import('../../lib/group-option')

const i18n = createInstance()
await i18n.use(initReactI18next).init({
  lng: 'en',
  resources: {
    en: {
      translation: {
        Auto: 'Auto',
        Ratio: 'Ratio',
        'Search...': 'Search...',
        'No group found.': 'No group found.',
        'Select a group': 'Select a group',
      },
    },
  },
})

const reactTestGlobals = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
reactTestGlobals.IS_REACT_ACT_ENVIRONMENT = true

const options = [
  {
    value: 'auto',
    label: 'auto',
    desc: 'Global automatic routing',
    ratio: '自动',
  },
  { value: 'default', label: 'default', desc: 'User group', ratio: 1 },
  { value: 'vip', label: 'vip', desc: 'Priority group', ratio: 3 },
]

function Harness(props: {
  initialValue: string
  selectionMode?: 'popover' | 'dialog'
  withCompensation?: boolean
}) {
  const [value, setValue] = useState(props.initialValue)

  return (
    <I18nextProvider i18n={i18n}>
      <ApiKeyGroupCombobox
        options={
          props.withCompensation
            ? [
                ...options,
                apiKeyGroupOption(
                  'CSD',
                  {
                    desc: '',
                    ratio: 0.01,
                    display_name_localized: { en: 'Codex Bundle' },
                    compensation_route: 'codex',
                    compensation_expires_at: 2000000000,
                  },
                  'en'
                ),
              ]
            : options
        }
        value={value}
        onValueChange={setValue}
        selectionMode={props.selectionMode}
      />
      <output data-testid='selected-group'>{value}</output>
    </I18nextProvider>
  )
}

function getTrigger(container: ParentNode): HTMLButtonElement {
  const trigger = container.querySelector<HTMLButtonElement>(
    'button[role="combobox"]'
  )
  assert.ok(trigger)
  return trigger
}

function getCommandItem(label: string): HTMLElement {
  const item = [
    ...document.querySelectorAll<HTMLElement>('[data-slot="command-item"]'),
  ].find((candidate) => candidate.textContent?.includes(label))
  assert.ok(item)
  return item
}

describe('API key group combobox Auto effect', () => {
  afterAll(() => {
    domWindow.close()
  })

  test('shows the selected Auto group and localized ratio without a moving border', async () => {
    setReducedMotion(false)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    await act(async () => root.render(<Harness initialValue='auto' />))

    const trigger = getTrigger(container)
    assert.equal(trigger.getAttribute('aria-expanded'), 'false')
    assert.equal(trigger.dataset.autoGroupEffect, undefined)
    assert.equal(trigger.classList.contains('bg-linear-to-r'), false)
    assert.equal(trigger.classList.contains('overflow-hidden'), false)
    assert.equal(trigger.classList.contains('selected-group-edge-glow'), false)

    assert.ok(trigger.querySelector('[data-auto-group-icon="true"]'))
    assert.equal(trigger.querySelector('[data-auto-group-flow-border]'), null)

    assert.ok(trigger.textContent?.includes('Auto Ratio'))
    assert.equal(trigger.textContent?.includes('自动'), false)
    assert.equal(
      trigger.querySelector('[data-auto-group-effect="ratio"]'),
      null
    )

    await act(async () => trigger.click())
    assert.equal(trigger.getAttribute('aria-expanded'), 'true')

    const autoOption = getCommandItem('auto')
    assert.equal(autoOption.dataset.autoGroupEffect, undefined)
    assert.equal(autoOption.getAttribute('aria-selected'), 'true')
    assert.equal(autoOption.classList.contains('bg-linear-to-r'), false)
    assert.ok(autoOption.querySelector('[data-auto-group-icon="true"]'))
    assert.equal(
      autoOption.querySelector('[data-auto-group-flow-border]'),
      null
    )
    assert.ok(autoOption.textContent?.includes('Auto Ratio'))
    assert.equal(
      autoOption.querySelector('[data-auto-group-effect="ratio"]'),
      null
    )

    const defaultOption = getCommandItem('default')
    assert.equal(defaultOption.hasAttribute('data-auto-group-effect'), false)
    assert.equal(
      defaultOption.querySelector('[data-auto-group-flow-border]'),
      null
    )
    assert.equal(defaultOption.textContent?.includes('1x Ratio'), true)
    assert.equal(
      defaultOption.querySelector('[data-auto-group-effect="ratio"]'),
      null
    )

    await act(async () => root.unmount())
    container.remove()
  })

  test('keeps search and selection behavior while leaving normal groups unstyled', async () => {
    setReducedMotion(false)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    await act(async () => root.render(<Harness initialValue='auto' />))

    const trigger = getTrigger(container)
    await act(async () => trigger.click())

    const searchInput = document.querySelector<HTMLInputElement>(
      'input[placeholder="Search..."]'
    )
    assert.ok(searchInput)
    await act(async () => {
      const valueSetter = Object.getOwnPropertyDescriptor(
        domWindow.HTMLInputElement.prototype,
        'value'
      )?.set
      assert.ok(valueSetter)
      valueSetter.call(searchInput, 'vip')
      searchInput.dispatchEvent(
        new domWindow.Event('input', { bubbles: true }) as unknown as Event
      )
    })

    const visibleOptions = [
      ...document.querySelectorAll<HTMLElement>('[data-slot="command-item"]'),
    ]
    assert.equal(
      visibleOptions.some((option) => option.textContent?.includes('auto')),
      false
    )
    const vipOption = getCommandItem('vip')
    await act(async () => vipOption.click())

    assert.equal(
      container.querySelector('[data-testid="selected-group"]')?.textContent,
      'vip'
    )
    assert.equal(trigger.getAttribute('aria-expanded'), 'false')
    assert.equal(trigger.dataset.autoGroupEffect, undefined)
    assert.equal(trigger.querySelector('[data-auto-group-flow-border]'), null)

    await act(async () => root.unmount())
    container.remove()
  })

  test('does not highlight an unselected Auto option or overlap the selected group icon', async () => {
    setReducedMotion(false)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    await act(async () => root.render(<Harness initialValue='default' />))
    await act(async () => getTrigger(container).click())

    const autoOption = getCommandItem('auto')
    assert.equal(autoOption.hasAttribute('data-auto-group-effect'), false)
    assert.equal(
      autoOption.querySelector('[data-auto-group-flow-border]'),
      null
    )

    const selectedOption = getCommandItem('default')
    assert.equal(
      selectedOption
        .querySelector('svg.lucide-check')
        ?.classList.contains('absolute'),
      false
    )
    assert.ok(selectedOption.querySelector('svg.lucide-check'))
    assert.equal(
      selectedOption.querySelector('[data-auto-group-flow-border]'),
      null
    )

    await act(async () => root.unmount())
    container.remove()
  })

  test('preserves the static Auto treatment but omits moving layers for reduced motion', async () => {
    setReducedMotion(true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    await act(async () => root.render(<Harness initialValue='auto' />))

    const trigger = getTrigger(container)
    assert.equal(trigger.dataset.autoGroupEffect, undefined)
    assert.equal(trigger.querySelector('[data-auto-group-flow-border]'), null)
    assert.ok(trigger.querySelector('[data-auto-group-icon="true"]'))
    assert.ok(trigger.textContent?.includes('Auto Ratio'))

    await act(async () => trigger.click())
    const autoOption = getCommandItem('auto')
    assert.equal(autoOption.dataset.autoGroupEffect, undefined)
    assert.equal(
      autoOption.querySelector('[data-auto-group-flow-border]'),
      null
    )
    assert.ok(autoOption.querySelector('[data-auto-group-icon="true"]'))
    assert.ok(autoOption.textContent?.includes('Auto Ratio'))

    await act(async () => root.unmount())
    container.remove()
    setReducedMotion(false)
  })

  test('commits a dialog group selection only after confirmation', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    await act(async () =>
      root.render(<Harness initialValue='auto' selectionMode='dialog' />)
    )
    const trigger = getTrigger(container)
    await act(async () => trigger.click())

    const dialog = document.querySelector('[role="dialog"]')
    assert.ok(dialog)
    assert.ok(dialog.className.includes('sm:w-[min(760px,calc(100vw-2rem))]'))
    assert.ok(dialog.className.includes('h-[min(840px,calc(100dvh-3rem))]'))
    const vipOption = [
      ...dialog.querySelectorAll<HTMLButtonElement>('button'),
    ].find((button) => button.textContent?.includes('vip'))
    assert.ok(vipOption)
    await act(async () => vipOption.click())
    assert.equal(
      container.querySelector('[data-testid="selected-group"]')?.textContent,
      'auto'
    )

    const confirmButton = [
      ...dialog.querySelectorAll<HTMLButtonElement>('button'),
    ].find((button) => button.textContent?.includes('Confirm'))
    assert.ok(confirmButton)
    await act(async () => confirmButton.click())
    assert.equal(
      container.querySelector('[data-testid="selected-group"]')?.textContent,
      'vip'
    )

    await act(async () => root.unmount())
    container.remove()
  })

  test('discards a dialog draft when canceled', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    await act(async () =>
      root.render(<Harness initialValue='auto' selectionMode='dialog' />)
    )
    await act(async () => getTrigger(container).click())

    const dialog = document.querySelector('[role="dialog"]')
    assert.ok(dialog)
    const vipOption = [
      ...dialog.querySelectorAll<HTMLButtonElement>('button'),
    ].find((button) => button.textContent?.includes('vip'))
    assert.ok(vipOption)
    await act(async () => vipOption.click())
    const cancelButton = [
      ...dialog.querySelectorAll<HTMLButtonElement>('button'),
    ].find((button) => button.textContent?.includes('Cancel'))
    assert.ok(cancelButton)
    await act(async () => cancelButton.click())

    assert.equal(
      container.querySelector('[data-testid="selected-group"]')?.textContent,
      'auto'
    )

    await act(async () => root.unmount())
    container.remove()
  })

  test('shows the custom compensation shortcut before All and confirms its own route', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () =>
        root.render(
          <Harness
            initialValue='auto'
            selectionMode='dialog'
            withCompensation
          />
        )
      )
      await act(async () => getTrigger(container).click())
      const buttons = [
        ...document.querySelectorAll<HTMLButtonElement>(
          '[role="dialog"] button'
        ),
      ]
      const shortcut = buttons.find((button) => button.textContent === 'CSD')
      const all = buttons.find((button) =>
        button.textContent?.startsWith('All')
      )
      assert.ok(shortcut && all)
      assert.ok(buttons.indexOf(shortcut) < buttons.indexOf(all))
      await act(async () => shortcut.click())
      assert.equal(shortcut.getAttribute('aria-pressed'), 'true')
      assert.equal(container.querySelector('output')?.textContent, 'auto')
      const confirm = buttons.find((button) => button.textContent === 'Confirm')
      assert.ok(confirm)
      await act(async () => confirm.click())
      assert.equal(container.querySelector('output')?.textContent, 'CSD')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })
})
