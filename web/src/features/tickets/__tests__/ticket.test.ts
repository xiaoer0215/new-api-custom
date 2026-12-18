/*
Copyright (C) 2023-2026 QuantumNous
*/
import { expect, test } from 'vitest'

import {
  getRef,
  isMeaningful,
  isUnread,
  STATUS_META,
  ticketImages,
  ticketSearch,
  type Ticket,
} from '../ticket'

const item: Ticket = {
  id: 42,
  ticket_no: 'QA42',
  user_id: 123,
  username: 'QA',
  title: 'Service status',
  category: 'api',
  priority: 'normal',
  status: 'open',
  user_unread: false,
  admin_unread: true,
  last_reply_at: 0,
  created_at: 0,
  updated_at: 0,
  closed_at: 0,
}

test('ticket references and unread flags respect the selected view and closed status', () => {
  expect(getRef(item)).toBe('QA42')
  expect(getRef({ ...item, ticket_no: '' })).toBe('42')
  expect(isUnread(item, true)).toBe(true)
  expect(isUnread(item, false)).toBe(false)
  const closed = { ...item, status: 'closed', user_unread: true }
  expect(isUnread(closed, true)).toBe(false)
  expect(isUnread(closed, false)).toBe(true)
  expect(
    ticketSearch.parse({ status: 'missing', page: -1, ticketView: 'xyz' })
  ).toEqual({ status: undefined, page: undefined, ticketView: undefined })
})

test('the editor accepts usable descriptions and filters invalid attachments from the thread', () => {
  expect(
    isMeaningful('调用文本模型时返回请求超时，请帮忙检查一下这条记录。')
  ).toBe(true)
  expect(isMeaningful('12345678901234567')).toBe(false)
  expect(isMeaningful('很短')).toBe(false)
  expect(
    ticketImages(
      '["/uploads/photo.png",null,"https://example.test/sample.png","//invalid","data:invalid"]'
    )
  ).toEqual(['/uploads/photo.png', 'https://example.test/sample.png'])
  expect(ticketImages('invalid')).toEqual([])
})

test('ticket status badges use crisp semantic colors independent of the theme accent', () => {
  expect(STATUS_META.replied.cls).toContain('bg-sky-100')
  expect(STATUS_META.replied.cls).toContain('text-sky-800')
  expect(STATUS_META.resolved.cls).toContain('bg-emerald-100')
  expect(STATUS_META.closed.cls).toContain('border-slate-200')
  expect(
    Object.values(STATUS_META).every(({ cls }) => !cls.includes('primary'))
  ).toBe(true)
})
