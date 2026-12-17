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

import { describe, test } from 'vitest'

import {
  modelGroupSelectorLayoutClasses,
  scrollSelectedOptionIntoView,
} from '../layout'

describe('model group selector layout', () => {
  test('limits the desktop menu to the space above or below its trigger', () => {
    assert.match(
      modelGroupSelectorLayoutClasses.desktopPanel,
      /var\(--available-height\)/
    )
    assert.match(modelGroupSelectorLayoutClasses.desktopContent, /h-full/)
  })

  test('keeps group options at a fixed height and aligned to the top', () => {
    const groupScrollClasses =
      modelGroupSelectorLayoutClasses.groupScroll.split(' ')

    assert.ok(groupScrollClasses.includes('auto-rows-[2rem]'))
    assert.ok(groupScrollClasses.includes('content-start'))
  })

  test('keeps whole model rows visible when the menu can fit an even number of rows', () => {
    const viewport = { clientHeight: 320, scrollTop: 0 }
    const selected = { offsetHeight: 32, offsetTop: 160, scrollIntoView() {} }

    scrollSelectedOptionIntoView(selected, viewport, 'row')

    assert.equal(viewport.scrollTop, 0)
    assert.match(modelGroupSelectorLayoutClasses.modelList, /snap-y/)
    assert.match(modelGroupSelectorLayoutClasses.modelItem, /snap-start/)
  })

  test('aligns the top model to a whole row after opening on a distant selection', () => {
    const viewport = { clientHeight: 298, scrollTop: 0 }
    const selected = { offsetHeight: 32, offsetTop: 640, scrollIntoView() {} }

    scrollSelectedOptionIntoView(selected, viewport, 'row')

    assert.equal(viewport.scrollTop, 512)
  })

  test('centers the selected group inside its own scroll container', () => {
    const scrollCalls: ScrollToOptions[] = []
    const selectedOption = {
      offsetHeight: 32,
      offsetTop: 160,
      scrollIntoView() {},
    }
    const scrollContainer = {
      clientHeight: 200,
      scrollTop: 0,
      scrollTo(options: ScrollToOptions) {
        scrollCalls.push(options)
      },
    }

    scrollSelectedOptionIntoView(selectedOption, scrollContainer)

    assert.deepEqual(scrollCalls, [{ top: 76, behavior: 'auto' }])
  })

  test('falls back to scrollIntoView when no group container is provided', () => {
    const scrollCalls: ScrollIntoViewOptions[] = []
    const selectedOption = {
      scrollIntoView(options?: ScrollIntoViewOptions) {
        scrollCalls.push(options ?? {})
      },
    }

    scrollSelectedOptionIntoView(selectedOption)

    assert.deepEqual(scrollCalls, [{ block: 'center', inline: 'nearest' }])
  })
})
