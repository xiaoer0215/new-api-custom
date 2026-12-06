import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { resolveSidebarView } from '@/components/layout/lib/sidebar-view-registry'
import { ROLE } from '@/lib/roles'

import { ContentRiskControl, PromptAudit } from '..'
import {
  auditRequest,
  getAuditConfig,
  getAuditEvents,
  saveAuditConfig,
} from '../api'
import type { AuditConfig, AuditEvent } from '../types'

vi.mock('../api', () => ({
  auditRequest: vi.fn(),
  getAuditConfig: vi.fn(),
  getAuditEvents: vi.fn(),
  saveAuditConfig: vi.fn(),
  probeAuditNode: vi.fn(),
}))
vi.mock('@/features/auth/secure-verification', () => ({
  useSecureVerification: () => ({
    requestVerification: vi.fn(),
    dialogProps: {},
  }),
  SecureVerificationDialog: () => null,
}))
vi.mock('@/lib/handle-server-error', () => ({ handleServerError: vi.fn() }))

const fixture = (): AuditConfig => ({
  enabled: false,
  mode: 'off',
  engine: 'openai',
  blocking_latest_turn_only: false,
  store_pass_events: false,
  all_groups: true,
  groups: [],
  allow_user_ids: [],
  model_filter: 'all',
  models: [],
  model_groups: [],
  violation_extra_amount: 0,
  worker_count: 4,
  queue_capacity: 100,
  retry_count: 2,
  sample_rate: 1,
  hit_retention_days: 30,
  pass_retention_days: 7,
  scanners: ['violent', 'pii'],
  thresholds: {},
  blocked_keywords: [],
  keyword_blocking_mode: 'keyword_and_api',
  pre_hash_check_enabled: false,
  block_status: 403,
  block_message: '',
  auto_ban_enabled: false,
  ban_threshold: 3,
  violation_window_hours: 24,
  email_on_hit: false,
  email_admin_on_hit: false,
  cyber_policy_exclude_from_ban_count: false,
  endpoints: [
    {
      id: 'node',
      name: 'Guard',
      base_url: 'http://localhost:9999',
      model: 'guard',
      has_token: true,
      token_status: 'configured',
      enabled: true,
      timeout_ms: 1000,
      input_limit: 16000,
      proxy: '',
    },
  ],
  config_version: 3,
})
function mount(prompt = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      {prompt ? <PromptAudit /> : <ContentRiskControl />}
    </QueryClientProvider>
  )
  return client
}
beforeEach(() => {
  vi.mocked(getAuditConfig).mockResolvedValue(fixture())
  vi.mocked(getAuditEvents).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(auditRequest).mockResolvedValue({ queued: 0 })
  vi.mocked(saveAuditConfig).mockImplementation(async (_module, cfg) => ({
    ...cfg,
    config_version: cfg.config_version + 1,
    endpoints: cfg.endpoints.map(({ token: _token, ...node }) => node),
  }))
})

describe('Security audit workspace', () => {
  it('keeps ordered nodes and credentials out of the saved query cache', async () => {
    const client = mount()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Content audit settings' })
    )
    const input = await screen.findByLabelText('New API keys, one per line')
    expect(input).toHaveValue('')
    fireEvent.change(input, { target: { value: 'private-new-key' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Violation handling' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Keyword policy' }))
    fireEvent.change(screen.getByLabelText('Blocked keywords, one per line'), {
      target: { value: 'first\nsecond' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Save audit configuration' })
    )
    await waitFor(() => expect(saveAuditConfig).toHaveBeenCalled())
    const submitted = vi.mocked(saveAuditConfig).mock.calls[0][1]
    expect(submitted.blocked_keywords).toEqual(['first', 'second'])
    expect(submitted.endpoints[1].token).toBe('private-new-key')
    expect(submitted.config_version).toBe(3)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(
      JSON.stringify(
        client.getQueryData(['security-audit', 'risk-control', 'config'])
      )
    ).not.toContain('private-new-key')
  })
  it('edits prompt guard mode and scanners separately from content moderation', async () => {
    mount(true)
    fireEvent.click(
      await screen.findByRole('tab', { name: 'Audit configuration' })
    )
    const mode = await screen.findByLabelText('Audit mode')
    fireEvent.change(mode, { target: { value: 'blocking' } })
    fireEvent.click(
      screen.getByRole('button', { name: 'Enable blocking audit' })
    )
    fireEvent.click(screen.getByLabelText('Personal information'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Save audit configuration' })
    )
    await waitFor(() => expect(saveAuditConfig).toHaveBeenCalled())
    expect(vi.mocked(saveAuditConfig).mock.calls[0][0]).toBe('prompt-audit')
    expect(vi.mocked(saveAuditConfig).mock.calls[0][1]).toMatchObject({
      mode: 'blocking',
      scanners: ['violent'],
    })
    expect(
      screen.queryByLabelText('Blocked keywords, one per line')
    ).not.toBeInTheDocument()
  })
  it('only loads stored full prompts when the administrator opens a detail', async () => {
    const event = {
      id: 1,
      created_at: 1,
      decision: 'critical',
      model: 'chat',
      request_id: 'request',
      result: JSON.stringify({
        decision: 'critical',
        risk_level: 'high',
        action: 'Block',
        categories: ['illicit'],
        scores: { illicit: 0.92, violence: 0 },
        engine: 'chat',
        model: 'guard-model',
        latency_ms: 6079,
        chunks: 1,
        skipped_images: 0,
      }),
      user_id: 1,
      api_key_id: 7,
      api_key_name: '********',
      prompt_full: 'private full prompt',
    } as AuditEvent
    vi.mocked(getAuditEvents).mockResolvedValue({
      items: [{ ...event, prompt_full: undefined }],
      total: 1,
    })
    vi.mocked(auditRequest).mockImplementation(async (_module, path) =>
      path === 'events/1' ? event : { queued: 0 }
    )
    mount(true)
    const button = await screen.findByRole('button', { name: 'Details' })
    expect(screen.queryByText('private full prompt')).not.toBeInTheDocument()
    fireEvent.click(button)
    expect(await screen.findByText('private full prompt')).toBeInTheDocument()
    expect(screen.getByText('Illegal activities')).toBeInTheDocument()
    expect(screen.getByText('92.0%')).toBeInTheDocument()
    expect(screen.getByText('guard-model')).toBeInTheDocument()
    expect(auditRequest).toHaveBeenCalledWith('prompt-audit', 'events/1')
  })
  it('keeps historical audit scores visible when a corrupted score is unavailable', async () => {
    const event = {
      id: 3,
      created_at: 1,
      decision: 'critical',
      request_id: 'old-request',
      user_id: 1,
      result: JSON.stringify({
        decision: 'critical',
        categories: ['illicit'],
        scores: { illicit: null, violence: 0.25 },
      }),
    } as AuditEvent
    vi.mocked(getAuditEvents).mockResolvedValue({ items: [event], total: 1 })
    vi.mocked(auditRequest).mockImplementation(async (_module, path) =>
      path === 'events/3' ? event : { queued: 0 }
    )
    mount(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }))
    expect(await screen.findByText('Unavailable')).toBeInTheDocument()
    expect(screen.getByText('25.0%')).toBeInTheDocument()
    expect(screen.getByText('Illegal activities')).toBeInTheDocument()
  })
  it('shows the full prompt in risk-control event details too', async () => {
    const event = {
      id: 2,
      created_at: 1,
      decision: 'critical',
      model: 'chat',
      request_id: 'risk-request',
      result: JSON.stringify({ decision: 'critical', categories: ['illicit'] }),
      user_id: 1,
      prompt_full: 'risk-control private full prompt',
    } as AuditEvent
    vi.mocked(getAuditEvents).mockResolvedValue({
      items: [{ ...event, prompt_full: undefined }],
      total: 1,
    })
    vi.mocked(auditRequest).mockImplementation(async (_module, path) =>
      path === 'events/2' ? event : { queued: 0 }
    )
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }))
    expect(
      await screen.findByText('risk-control private full prompt')
    ).toBeInTheDocument()
    expect(auditRequest).toHaveBeenCalledWith('risk-control', 'events/2')
  })
  it('provides a separate sidebar with two administrator entries', () => {
    const view = resolveSidebarView('/admin/prompt-audit')
    expect(view?.id).toBe('security-audit')
    const groups = view?.getNavGroups(((value: string) => value) as never, {})
    expect(
      groups?.[0].items.map((item) => [item.url, item.requiredRole])
    ).toEqual([
      ['/admin/risk-control', ROLE.ADMIN],
      ['/admin/prompt-audit', ROLE.ADMIN],
    ])
    expect(resolveSidebarView('/admin/risk-control-lookalike')).toBeNull()
  })
  it('cancels a settings draft without saving credentials', async () => {
    mount()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Content audit settings' })
    )
    expect(screen.getAllByRole('tab')).toHaveLength(7)
    fireEvent.change(screen.getByLabelText('New API keys, one per line'), {
      target: { value: 'discard-this-key' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(saveAuditConfig).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Content audit settings' })
    )
    expect(
      await screen.findByLabelText('New API keys, one per line')
    ).toHaveValue('')
  })
  it('converts local time filters to seconds and resets pagination when page size changes', async () => {
    mount(true)
    fireEvent.change(await screen.findByLabelText('Start time'), {
      target: { value: '2026-10-09T10:00' },
    })
    fireEvent.change(screen.getByLabelText('Filter by audit mode'), {
      target: { value: 'blocking' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    await waitFor(() =>
      expect(getAuditEvents).toHaveBeenLastCalledWith(
        'prompt-audit',
        {
          start_time: String(new Date('2026-10-09T10:00').getTime() / 1000),
          mode: 'blocking',
        },
        1,
        20
      )
    )
    fireEvent.change(screen.getByLabelText('Events per page'), {
      target: { value: '100' },
    })
    await waitFor(() =>
      expect(getAuditEvents).toHaveBeenLastCalledWith(
        'prompt-audit',
        expect.objectContaining({ mode: 'blocking' }),
        1,
        100
      )
    )
  })
})
