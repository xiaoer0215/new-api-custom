import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'

import { TicketMessages } from '../ticket-messages'

it('separates system events from chat bubbles and labels the support reply', () => {
  const base = {
    sender_id: 1,
    sender_name: '',
    images: '',
    created_at: 1700000000,
  }
  render(
    <TicketMessages
      admin={false}
      messages={[
        { ...base, id: 1, sender_role: 'system', content: 'Ticket received' },
        { ...base, id: 2, sender_role: 'admin', content: 'Hello' },
      ]}
    />
  )
  const log = screen.getByRole('log')
  const notice = within(log).getByRole('note', { name: 'System message' })
  expect(notice).toHaveTextContent('Ticket received')
  expect(within(log).getByRole('article')).toHaveTextContent(
    'Technical support'
  )
  expect(within(log).getByRole('article')).toHaveTextContent('Hello')
})

it('localizes a historical ticket receipt without rewriting a customer message', () => {
  const legacy = '我们，已经收到您发起的工单，请耐心等待。我们会尽快答复您。'
  const base = {
    sender_id: 1,
    sender_name: '',
    images: '',
    created_at: 1700000000,
    content: legacy,
  }
  render(
    <TicketMessages
      admin={false}
      messages={[
        { ...base, id: 1, sender_role: 'system' },
        { ...base, id: 2, sender_role: 'user' },
      ]}
    />
  )
  expect(screen.getByRole('note')).toHaveTextContent(
    'Your ticket has been submitted. Our support team will reply soon.'
  )
  expect(screen.getByRole('article')).toHaveTextContent(legacy)
})
