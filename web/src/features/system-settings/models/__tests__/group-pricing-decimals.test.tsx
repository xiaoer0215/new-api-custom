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
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { assert, expect, test } from 'vitest'

import { GroupRatioVisualEditor } from '../group-ratio-visual-editor'

function PricingFixture() {
  const [settings, setSettings] = useState<Record<string, string>>({
    GroupRatio: '{"default":1}',
    TopupGroupRatio: '{}',
    UserUsableGroups: '{}',
    GroupRatioDiscounts: '{}',
    UserGroupDisplayNames: '{}',
  })
  return (
    <>
      <GroupRatioVisualEditor
        section='pricing'
        onSectionChange={() => {}}
        defaultUseAutoGroupField={null}
        groupRatio={settings.GroupRatio}
        groupRatioDiscounts={settings.GroupRatioDiscounts}
        topupGroupRatio={settings.TopupGroupRatio}
        userUsableGroups={settings.UserUsableGroups}
        userGroupDisplayNames={settings.UserGroupDisplayNames}
        groupGroupRatio='{}'
        autoGroups='[]'
        maxTokenAutoGroupsField={null}
        groupSpecialUsableGroup='{}'
        onChange={(field, value) =>
          setSettings((current) => ({ ...current, [field]: value }))
        }
      />
      <output aria-label='Saved ratios'>{JSON.stringify(settings)}</output>
    </>
  )
}

test.each([
  ['GroupRatio', 0],
  ['TopupGroupRatio', 1],
] as const)(
  '%s preserves typed decimals and accepts them as valid numeric ratios',
  async (key, index) => {
    const user = userEvent.setup()
    render(<PricingFixture />)
    const row = screen.getByDisplayValue('default').closest('tr')
    assert(row)
    const input = within(row).getAllByRole('spinbutton')[
      index
    ] as HTMLInputElement
    fireEvent.change(input, { target: { value: '0.0' } })
    expect(input.value).toBe('0.0')
    await user.clear(input)
    await user.type(input, '0.04')
    expect(input).toHaveValue(0.04)
    await user.tab()
    expect(input.checkValidity()).toBe(true)
    const saved = JSON.parse(
      screen.getByRole('status', { name: 'Saved ratios' }).textContent ?? '{}'
    )
    expect(JSON.parse(saved[key])).toEqual({ default: 0.04 })
    await user.clear(input)
    await user.type(input, '0.0001')
    expect(input).toHaveValue(0.0001)
    expect(input.checkValidity()).toBe(true)
    await user.clear(input)
    await user.type(input, '0.00001')
    expect(input.validity.stepMismatch).toBe(true)
    await user.clear(input)
    await user.type(input, '-0.04')
    expect(input.validity.rangeUnderflow).toBe(true)
  }
)

test('keeps pricing input drafts stable and commits them only after blur', async () => {
  const user = userEvent.setup()
  render(<PricingFixture />)
  const input = screen.getByRole('textbox', { name: 'Group name' })

  await user.clear(input)
  await user.type(input, 'standard')

  expect(input).toHaveValue('standard')
  let saved = JSON.parse(
    screen.getByRole('status', { name: 'Saved ratios' }).textContent ?? '{}'
  )
  expect(JSON.parse(saved.GroupRatio)).toEqual({ default: 1 })

  await user.tab()
  saved = JSON.parse(
    screen.getByRole('status', { name: 'Saved ratios' }).textContent ?? '{}'
  )
  expect(JSON.parse(saved.GroupRatio)).toEqual({ standard: 1 })
  expect(input).toHaveValue('standard')
})

test('preserves multilingual labels and limited-time discounts in the rc40 pricing table', () => {
  render(<PricingFixture />)
  const row = screen.getByDisplayValue('default').closest('tr')
  assert(row)

  fireEvent.change(
    within(row).getByRole('textbox', { name: 'English display name' }),
    { target: { value: 'Standard' } }
  )
  fireEvent.change(
    within(row).getByRole('textbox', {
      name: 'Traditional Chinese display name',
    }),
    { target: { value: '標準' } }
  )
  fireEvent.click(
    within(row).getByRole('checkbox', { name: 'Limited-time promotion' })
  )
  const numberInputs = within(row).getAllByRole('spinbutton')
  fireEvent.change(numberInputs.at(-1) as HTMLInputElement, {
    target: { value: '0.8' },
  })
  fireEvent.blur(numberInputs.at(-1) as HTMLInputElement)

  const saved = JSON.parse(
    screen.getByRole('status', { name: 'Saved ratios' }).textContent ?? '{}'
  )
  expect(JSON.parse(saved.UserGroupDisplayNames)).toEqual({
    default: {
      en: 'Standard',
      zh_tw: '標準',
      description_en: '',
    },
  })
  expect(JSON.parse(saved.GroupRatioDiscounts)).toEqual({
    default: { enabled: true, ratio: 0.8, end_at: 0 },
  })
})
