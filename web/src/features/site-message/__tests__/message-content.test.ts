/*
Copyright (C) 2023-2026 QuantumNous
*/
import { expect, test } from 'vitest'

import {
  displayParts,
  fieldText,
  historyList,
  htmlFromText,
  interpolateDisplayName,
  plainText,
  matchesMessage,
  messageCategory,
  messageListTime,
  messageRef,
  messageSenderKey,
  signInNotice,
  subscriptionNotice,
} from '../message-content'
import type { SiteMessage } from '../types'

const message: SiteMessage = {
  id: 8,
  user_id: 9,
  public_id: 'M8',
  source: 'mail_broadcast',
  title_zh: '功能更新',
  title_en: 'Feature release',
  content_zh: '<h2>功能更新</h2><p>新版日志已上线</p><p>可查看模型费用</p>',
  content_en: '',
  is_read: false,
  read_at: 0,
  updated_at: 0,
  created_at: 0,
  update_history: '[]',
}

test('shows the responsible service for the sender, including legacy topics', () => {
  expect(messageSenderKey({ ...message, category: 'billing' })).toBe(
    'Billing center'
  )
  expect(messageSenderKey({ ...message, category: 'security' })).toBe(
    'Account security'
  )
  expect(messageSenderKey({ ...message, category: 'service' })).toBe(
    'Technical support'
  )
  expect(messageSenderKey(message)).toBe('Product team')
})

test('separates wallet and PRO receipts while retaining rendered plan names and costs', () => {
  const t = (key: string, options?: Record<string, string>) =>
    key.replaceAll(/\{\{(\w+)\}\}/g, (_, name) => options?.[name] ?? '')
  const pro = {
    ...message,
    category: 'billing',
    source: 'membership.purchase',
    content_en:
      '<p>Your PRO membership is active on the Monthly &lt;A&amp;B&gt; plan. Wallet payment: $9.99.</p>',
  }
  expect(messageSenderKey(pro)).toBe('PRO membership')
  expect(subscriptionNotice(pro, t)).toEqual({
    title: 'PRO membership activated',
    summary: 'Your PRO membership is active on the Monthly <A&B> plan.',
    payment: 'Paid from your wallet balance: $9.99.',
  })
  const wallet = {
    ...pro,
    source: 'subscription.purchase',
    content_en: '<p>Your wallet subscription to Monthly is active.</p>',
  }
  expect(messageSenderKey(wallet)).toBe('Billing center')
  expect(subscriptionNotice(wallet, t)).toEqual({
    title: 'Wallet subscription activated',
    summary: 'Your wallet subscription to Monthly is active.',
    payment: '',
  })
  expect(
    subscriptionNotice(
      {
        ...wallet,
        content_en: '<p>Your subscription to Monthly is active.</p>',
      },
      t
    )
  ).toBeNull()
  expect(subscriptionNotice({ ...pro, source: 'mail_broadcast' }, t)).toBeNull()
})

test('shows the exact login address and keeps historical or unrelated messages untouched', () => {
  const t = (key: string) => key
  const event = {
    ...message,
    source: 'account.login',
    content_en:
      '<p>Your account was accessed from a new IP address using a passkey.\nSign-in IP: 2001:db8::42\nIf this wasn&#39;t you, sign out of other devices and change your password in Security settings.</p>',
  }
  expect(signInNotice(event, t)).toMatchObject({
    ip: '2001:db8::42',
    summary: 'Your account was accessed from a new IP address using a passkey.',
    advice:
      "If this wasn't you, sign out of other devices and change your password in Security settings.",
  })
  expect(
    signInNotice({ ...event, content_en: '<p>Login successful.</p>' }, t)
  ).toBeNull()
  expect(signInNotice({ ...event, source: 'mail_broadcast' }, t)).toBeNull()
})

test('reader avoids repeating a title and falls back when a translation is absent', () => {
  expect(fieldText(message, 'en', 'content')).toBe(message.content_zh)
  expect(fieldText(message, 'zh-TW', 'title')).toBe('功能更新')
  expect(messageRef(message)).toBe('M8')
  expect(messageRef({ ...message, public_id: '' })).toBe('8')
  expect(displayParts(message.content_zh, message.title_zh)).toEqual({
    subtitle: '新版日志已上线',
    body: '<p>可查看模型费用</p>',
  })
  expect(historyList('[0,"22",null,-2,"invalid",30]')).toEqual([22, 30])
  expect(historyList('malformed')).toEqual([])
})

test('filters combine unread, category, and both language versions without matching markup', () => {
  expect(matchesMessage(message, true, 'feature', '  费用 ')).toBe(true)
  expect(matchesMessage(message, true, 'feature', 'RELEASE')).toBe(true)
  expect(matchesMessage(message, false, '', '<p>')).toBe(false)
  expect(
    matchesMessage({ ...message, is_read: true }, true, 'feature', '')
  ).toBe(false)
  expect(matchesMessage(message, false, 'security', '')).toBe(false)
  expect(messageCategory({ ...message, title_zh: '新设备登录' })).toBe(
    'security'
  )
  expect(messageCategory({ ...message, title_zh: '账户充值到账' })).toBe(
    'billing'
  )
  expect(messageCategory({ ...message, title_zh: '通知', title_en: '' })).toBe(
    'announcement'
  )
})

test('explicit categories take priority over wording and unsupported categories fall back', () => {
  expect(messageCategory({ ...message, category: 'billing' })).toBe('billing')
  expect(messageCategory({ ...message, category: 'unknown' })).toBe('feature')
  expect(
    matchesMessage({ ...message, category: 'security' }, false, 'feature', '')
  ).toBe(false)
})

test('account notices display wallet and plan text once, without treating it as markup', () => {
  const content = '<p>A &amp; B &lt;Pro&gt; &#34;Premium&#34; &#39;x&#39;</p>'
  const text = 'A & B <Pro> "Premium" \'x\''
  expect(displayParts(content)).toEqual({ subtitle: text, body: '' })
  expect(
    matchesMessage({ ...message, content_en: content }, false, '', 'A & B')
  ).toBe(true)
  expect(plainText(htmlFromText(text))).toBe(text)
  expect(displayParts('Summary<br>&lt;Pro&gt; &amp; More')).toEqual({
    subtitle: 'Summary',
    body: '&lt;Pro&gt; &amp; More',
  })
  const greeting = interpolateDisplayName('<p>Hello {{name}}</p>', 'A & <B> $&')
  expect(greeting).toBe('<p>Hello A &amp; &lt;B&gt; $&amp;</p>')
  expect(displayParts(greeting).subtitle).toBe('Hello A & <B> $&')
})

test('list stamps follow the Shanghai calendar across midnight', () => {
  const midnight = Date.parse('2026-12-14T16:00:00Z') / 1000
  expect(messageListTime(midnight + 61, midnight + 180)).toBe('00:01')
  expect(messageListTime(midnight - 60, midnight + 180)).toBe('12-14')
})
