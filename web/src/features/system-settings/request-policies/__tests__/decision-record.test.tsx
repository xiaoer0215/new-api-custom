import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { PolicyDecisionRecord } from '../decision-record'

it('explains a protocol mismatch retry and the related dispatch pause', () => {
  render(
    <PolicyDecisionRecord
      events={[
        {
          attempt: 1,
          channel_id: 3,
          status: 400,
          elapsed_ms: 30,
          decision: {
            action: 'retry',
            reason: 'upstream_tool_output_mismatch',
            source: 'upstream',
          },
          health: 'request_error_circuit',
        },
      ]}
    />
  )
  const row = screen.getByRole('listitem')
  expect(row).toHaveTextContent(
    'Retry on another channel · Unsupported upstream protocol · #3'
  )
  expect(row).toHaveTextContent(
    'Upstream response · Paused due to an upstream error'
  )
})
