/*
Copyright (C) 2023-2026 QuantumNous
*/
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { StreamTpsCell } from '../timing-metrics-cell'

it('uses a high-contrast blue for compact streaming logs and keeps throughput neutral', () => {
  render(<StreamTpsCell compact isStream tokensPerSecond={40} />)
  expect(screen.getByText('Stream')).toHaveClass(
    'text-blue-700',
    'dark:text-blue-300'
  )
  expect(screen.getByText('40 t/s')).toHaveClass('text-muted-foreground')
})

it('keeps non-streaming logs muted without showing throughput', () => {
  render(<StreamTpsCell compact isStream={false} tokensPerSecond={40} />)
  expect(screen.getByText('Non-stream')).toHaveClass('text-muted-foreground')
  expect(screen.queryByText('40 t/s')).toBeNull()
})
