import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import i18n from '@/i18n/config'

import { HomepageSketch } from '../homepage-sketch'

beforeEach(async () => {
  await act(async () => {
    await i18n.changeLanguage('zh')
  })
})

describe('HomepageSketch', () => {
  it('opens and closes the mobile navigation from its menu button', () => {
    render(<HomepageSketch />)

    const menuButton = screen.getByRole('button', { name: '打开导航菜单' })
    const navigation = screen.getByRole('navigation', { name: '主导航' })

    fireEvent.click(menuButton)
    expect(menuButton).toHaveAttribute('aria-expanded', 'true')
    expect(navigation.querySelector('#homepage-nav')).toHaveAttribute(
      'data-open',
      'true'
    )

    fireEvent.click(screen.getByRole('link', { name: '服务状态' }))
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows the design placeholder when a legal document link is selected', () => {
    render(<HomepageSketch />)

    fireEvent.click(screen.getByRole('button', { name: '用户协议' }))

    expect(screen.getByRole('dialog')).toBeVisible()
    expect(
      screen.getByText('此页面为首页设计草图，正式文件内容及链接待服务方确认。')
    ).toBeVisible()
  })
})
