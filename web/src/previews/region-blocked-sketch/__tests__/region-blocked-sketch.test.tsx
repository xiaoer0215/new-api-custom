import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import i18n from '@/i18n/config'

import { RegionBlockedSketch } from '../region-blocked-sketch'

afterEach(async () => {
  await i18n.changeLanguage('zh')
  window.history.replaceState(null, '', '/')
})

it('shows the original regional notice with three concise impact details', async () => {
  await i18n.changeLanguage('zh')
  const view = render(<RegionBlockedSketch />)

  expect(view.getByTestId('region-notice-list').children).toHaveLength(3)
  expect(view.getAllByTestId('region-notice-icon')).toHaveLength(3)
  expect(screen.getByText('HTTP 403')).toBeVisible()
  expect(
    screen.getByRole('heading', { name: '当前地区暂不支持访问 New API' })
  ).toBeVisible()
  expect(
    screen.getByText(
      '很抱歉，当前地区暂不支持访问本平台。区域访问限制不会影响你的账号状态、余额或已有数据。'
    )
  ).toBeVisible()
  expect(screen.getByText('账号状态')).toBeVisible()
  expect(screen.getByText('余额与已有数据')).toBeVisible()
  expect(screen.getByText(/你的余额和已有数据均保持不变/)).toBeVisible()
  expect(screen.getByRole('navigation', { name: '预览' })).toBeVisible()
  expect(view.getByTestId('access-layout')).toHaveAttribute(
    'data-layout',
    'map'
  )
  expect(view.getByTestId('design-map')).toBeVisible()

  fireEvent.click(screen.getByRole('button', { name: '预览方案 2' }))
  expect(view.getByTestId('access-layout')).toHaveAttribute(
    'data-layout',
    'notice'
  )
  expect(view.getByTestId('design-console')).toBeVisible()
  expect(window.location.search).toBe('?layout=notice')

  fireEvent.click(screen.getByRole('button', { name: '预览方案 3' }))
  expect(view.getByTestId('access-layout')).toHaveAttribute(
    'data-layout',
    'ledger'
  )
  expect(view.getByTestId('design-editorial')).toBeVisible()
})
