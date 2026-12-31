import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { CapabilityChecks } from '../capability-checks'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (value: string) => value }),
}))
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: () => ({
    data: { models: ['gpt-test'], checks: [] },
    isPending: false,
    isError: false,
  }),
  useMutation: () => ({ isPending: false, mutate: vi.fn() }),
}))
vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))
vi.mock('@/lib/server-error-message', () => ({
  requireServerSuccess: (value: unknown) => value,
}))

describe('CapabilityChecks', () => {
  it('renders model selection and all supported probes', () => {
    render(<CapabilityChecks channelId={1} canTest />)
    expect(screen.getByRole('combobox')).toHaveValue('gpt-test')
    expect(screen.getAllByRole('button', { name: 'Run' })).toHaveLength(9)
  })
})
