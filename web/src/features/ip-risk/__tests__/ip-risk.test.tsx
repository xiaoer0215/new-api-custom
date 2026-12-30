import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { getRiskData, type RuleUpdate } from '../api'
import { Records } from '../records'
import { RiskRules } from '../rules'

vi.mock('@/lib/api', () => ({ api: { get: vi.fn() } }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}))

const rules: RuleUpdate = {
  revision: 'original',
  config: {
    enabled: true,
    observe_only: true,
    login_attempts: 60,
    login_failures: 10,
    account_failures: 10,
    account_lock_seconds: 900,
    account_window_seconds: 900,
    attempt_window_seconds: 60,
    failure_window_seconds: 900,
    ban_seconds: 3600,
    allowlist: [],
    blocklist: [],
    blocked_countries: [],
  },
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('IP risk administration', () => {
  it('recognizes the legacy gateway response without falling back for a disabled page or denied access', async () => {
    const signal = new AbortController().signal
    const missing = {
      type: 'invalid_request_error',
      message: 'Invalid URL (GET /api/admin/ip-risk)',
    }
    vi.mocked(api.get).mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 404, data: { error: missing } },
    })
    await expect(getRiskData(signal)).resolves.toBeNull()
    for (const response of [
      { status: 404, data: { success: false, message: 'Not found' } },
      { status: 403, data: { error: missing } },
    ]) {
      const denied = { isAxiosError: true, response }
      vi.mocked(api.get).mockRejectedValueOnce(denied)
      await expect(getRiskData(signal)).rejects.toBe(denied)
    }
  })

  it('uses a fresh request after the previous screen cancels its fetch', async () => {
    const signal = new AbortController().signal
    vi.mocked(api.get).mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          config: rules.config,
          runtime: { events: [], bans: [] },
          hosts: [],
        },
      },
    })
    await getRiskData(signal)
    expect(api.get).toHaveBeenCalledWith('/api/admin/ip-risk', {
      signal,
      disableDuplicate: true,
    })
  })
  it('keeps existing rules and requires confirmation before enforcement', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    render(<RiskRules value={rules} busy={false} writable onSave={save} />)
    await user.click(screen.getByLabelText('IP blocklist'))
    await user.paste('192.0.2.1\n192.0.2.1')
    await user.click(screen.getByRole('switch', { name: 'Observe only' }))
    await user.click(screen.getByRole('button', { name: 'Save rules' }))
    expect(save).not.toHaveBeenCalled()
    const dialog = screen.getByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Save rules' }))
    expect(save).toHaveBeenCalledWith({
      ...rules,
      config: {
        ...rules.config,
        observe_only: false,
        blocklist: ['192.0.2.1'],
      },
    })
  })
  it('prevents read-only administrators from editing the policy', () => {
    render(
      <RiskRules value={rules} busy={false} writable={false} onSave={vi.fn()} />
    )
    expect(screen.getByLabelText('IP blocklist')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save rules' })).toBeNull()
  })
  it('releases the selected ban by its opaque ID only after confirmation', async () => {
    const user = userEvent.setup()
    const release = vi.fn()
    const runtime = {
      attempts: 10,
      failures: 1,
      blocked: 1,
      observed: 0,
      events: [],
      bans: [
        {
          id: 'ban-1',
          kind: 'ip' as const,
          target: '192.0.2.1',
          reason: 'attempts' as const,
          created_at: 1,
          expires_at: 600,
        },
      ],
    }
    render(<Records view='bans' runtime={runtime} onRelease={release} />)
    await user.click(screen.getByRole('button', { name: 'Release ban' }))
    expect(release).not.toHaveBeenCalled()
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Release ban',
      })
    )
    expect(release).toHaveBeenCalledWith('ban-1')
  })
})
