import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { beforeEach, expect, it, vi } from 'vitest'

import { GroupPicker } from '../../sketch-chrome'

const i18n = createInstance()

beforeEach(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
  })
})

it('shows each group multiplier in the picker and the selected multiplier in its trigger', async () => {
  const groups = [
    { key: 'default', name: 'Default group', ratio: 1 },
    { key: 'claude-max', name: 'Claude Max', ratio: 0.25 },
  ]
  const selectGroup = vi.fn()
  const { rerender } = render(
    <I18nextProvider i18n={i18n}>
      <GroupPicker groups={groups} group='all' selectGroup={selectGroup} />
    </I18nextProvider>
  )

  fireEvent.click(screen.getByRole('button', { name: /Group:.*All Groups/ }))
  await waitFor(() => expect(screen.getByText('×1.00')).toBeVisible())
  expect(screen.getByText('×0.25')).toBeVisible()

  fireEvent.click(screen.getByRole('button', { name: /Claude Max/ }))
  expect(selectGroup).toHaveBeenCalledWith('claude-max')
  rerender(
    <I18nextProvider i18n={i18n}>
      <GroupPicker
        groups={groups}
        group='claude-max'
        selectGroup={selectGroup}
      />
    </I18nextProvider>
  )
  expect(
    screen.getByRole('button', { name: /Group:.*Claude Max.*×0.25/ })
  ).toBeVisible()
})
