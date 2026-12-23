/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { ModelRatioForm } from '../model-ratio-form'
import { fillModelsDevExpression } from '../models-dev-price'
import type { ModelPricingIssue } from '../pricing-issues'

let client: QueryClient | undefined

afterEach(() => {
  client?.clear()
  localStorage.clear()
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

// deepseek-v4 input $0.27, output $1.08, cache read $0.027; gpt-image-2 $0.04
// per request.
const saved = {
  ModelPrice: '{"gpt-image-2":0.04}',
  ModelRatio: '{"deepseek-v4":0.135}',
  CacheRatio: '{"deepseek-v4":0.1}',
  CreateCacheRatio: '{}',
  CompletionRatio: '{"deepseek-v4":4}',
  ImageRatio: '{}',
  AudioRatio: '{}',
  AudioCompletionRatio: '{}',
  BillingMode: '{}',
  BillingExpr: '{}',
  PluginBillingExpr: '{}',
  ExposeRatioEnabled: false,
}

// deepseek-v4 input $0.3, output $1.2, cache read $0.03.
const raisedDeepseek = { ModelRatio: '{"deepseek-v4":0.15}' }

function PriceChangesFixture(props: {
  unset?: boolean
  draft?: Partial<typeof saved>
  onSave: (values: typeof saved) => Promise<void>
}) {
  const [actions, setActions] = useState<HTMLDivElement | null>(null)
  const [titleStatus, setTitleStatus] = useState<HTMLSpanElement | null>(null)
  const form = useForm({ defaultValues: { ...saved, ...props.draft } })
  return (
    <SettingsPageProvider
      actionsContainer={actions}
      titleStatusContainer={titleStatus}
    >
      <header>
        <span ref={setTitleStatus} />
        <div ref={setActions} />
      </header>
      <ModelRatioForm
        variant={props.unset ? 'unset' : 'default'}
        form={form}
        savedValues={saved}
        onSave={props.onSave}
        onReset={() => undefined}
        isSaving={false}
        isResetting={false}
      />
    </SettingsPageProvider>
  )
}

async function renderForm(
  fixture: {
    draft?: Partial<typeof saved>
    issues?: ModelPricingIssue[]
    unset?: boolean
  } = {}
) {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/models_enabled') {
      return {
        data: { success: true, data: ['gpt-5.4-mini', 'other', 'deepseek-v4'] },
      }
    }
    if (url === '/api/option/model_pricing/issues') {
      return { data: { success: true, data: fixture.issues ?? [] } }
    }
    if (url === '/api/option/model_pricing') {
      return {
        data: {
          success: true,
          data: { entries: [], options: {}, empty_version: '' },
        },
      }
    }
    return { data: { success: true, data: [], vendors: [] } }
  })
  vi.spyOn(api, 'post').mockResolvedValue({
    data: { success: true, data: { effective: {} } },
  })
  if (fixture.issues) {
    useAuthStore
      .getState()
      .auth.setUser({ id: 1, username: 'root', role: ROLE.SUPER_ADMIN })
  }
  const onSave = vi.fn(async (_values: typeof saved) => undefined)
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const queryClient = client
  render(
    <QueryClientProvider client={queryClient}>
      <PriceChangesFixture
        draft={fixture.draft}
        onSave={onSave}
        unset={fixture.unset}
      />
    </QueryClientProvider>
  )
  await waitFor(() => expect(queryClient.isFetching()).toBe(0))
  return { onSave }
}

it('fills only the chosen unpriced model in the expression editor before confirmation', async () => {
  const user = userEvent.setup()
  const { onSave } = await renderForm({ unset: true })
  const model = 'gpt-5.4-mini'
  await user.click(await screen.findByText(model))
  const read = screen.getByRole('button', { name: 'Read models.dev prices' })
  const patch = vi.spyOn(api, 'patch')
  vi.mocked(api.post).mockResolvedValueOnce({
    data: {
      success: true,
      data: {
        test_results: [{ status: 'success' }],
        models_dev_model: model,
        models_dev_provider: 'openai',
        models_dev_cost: {
          input: 0.75,
          output: 4.5,
          cache_read: 0,
          cache_write: 0.9,
        },
        prices: {
          [model]: {
            upstreams: {
              'models.dev 价格预设(-101)': {
                model_ratio: 0.375,
                completion_ratio: 6,
                cache_ratio: 0,
                create_cache_ratio: 1.2,
              },
            },
          },
          other: {
            upstreams: { 'models.dev 价格预设(-101)': { model_ratio: 3 } },
          },
        },
      },
    },
  })
  await user.click(read)
  const field = (name: string) => screen.getByRole('textbox', { name })
  await waitFor(() => expect(field('Input price')).toHaveValue('0.75'))
  expect(field('Output price')).toHaveValue('4.5')
  expect(
    screen.getByText(/Filled base prices.*openai.*gpt-5\.4-mini/)
  ).toBeVisible()
  expect(field('Cache read price')).toHaveValue('0')
  expect(field('Cache read price')).toBeEnabled()
  expect(field('Cache create (30m) price')).toHaveValue('0.9')
  expect(api.post).toHaveBeenCalledWith(
    '/api/ratio_sync/fetch',
    expect.objectContaining({ model_name: model, include_unchanged: true })
  )
  expect(patch).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Save model prices' }))
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Confirm price changes',
  })
  expect(within(dialog).getAllByText(model)[0]).toBeVisible()
  expect(within(dialog).queryByText('other')).not.toBeInTheDocument()
  expect(onSave).not.toHaveBeenCalled()
  await user.click(
    within(dialog).getByRole('button', { name: 'Confirm and save' })
  )
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
  const values = onSave.mock.calls[0][0]
  expect(JSON.parse(values.BillingExpr)).toEqual({
    [model]: 'tier("base", p * 0.75 + c * 4.5 + cr * 0 + cc * 0.9)',
  })
  expect(JSON.parse(values.ModelRatio)).toEqual({ 'deepseek-v4': 0.135 })
})

it('keeps both context prices in the draft when reading from legacy token mode', async () => {
  const user = userEvent.setup()
  const { onSave } = await renderForm()
  await user.click(await screen.findByText('deepseek-v4'))
  expect(
    screen.getByRole('tab', { name: 'Per-token (deprecated)' })
  ).toHaveAttribute('aria-selected', 'true')
  vi.mocked(api.post).mockImplementation(async (url) => {
    if (url !== '/api/ratio_sync/fetch') {
      return { data: { success: true, data: { effective: {} } } }
    }
    return {
      data: {
        success: true,
        data: {
          test_results: [{ status: 'success' }],
          models_dev_cost: {
            input: 1,
            output: 5,
            cache_read: 0.05,
            tiers: [
              {
                tier: { type: 'context', size: 272000 },
                input: 2,
                output: 7.5,
                cache_read: 0.1,
              },
            ],
          },
        },
      },
    }
  })
  await user.click(
    screen.getByRole('button', { name: 'Read models.dev prices' })
  )
  await waitFor(() =>
    expect(screen.getByRole('tab', { name: 'Expression' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  )
  expect(screen.getByRole('textbox', { name: 'Input price' })).toHaveValue('1')
  await user.click(saveButton())
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Confirm price changes',
  })
  expect(onSave).not.toHaveBeenCalled()
  await user.click(
    within(dialog).getByRole('button', { name: 'Confirm and save' })
  )
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
  expect(JSON.parse(onSave.mock.calls[0][0].BillingExpr)['deepseek-v4']).toBe(
    'len <= 272000 ? tier("base", p * 1 + c * 5 + cr * 0.05) : tier("context_over_272000", p * 2 + c * 7.5 + cr * 0.1)'
  )
})

it('clears and disables token lanes missing from a models.dev quote', async () => {
  const user = userEvent.setup()
  await renderForm({ unset: true })
  await user.click(await screen.findByText('gpt-5.4-mini'))
  await user.click(screen.getByRole('tab', { name: 'Per-token (deprecated)' }))
  await user.click(screen.getByRole('switch', { name: 'Completion price' }))
  await user.type(
    screen.getByRole('textbox', { name: 'Completion price' }),
    '3'
  )
  await user.click(screen.getByRole('switch', { name: 'Cache read price' }))
  await user.type(
    screen.getByRole('textbox', { name: 'Cache read price' }),
    '2'
  )
  await user.click(screen.getByRole('switch', { name: 'Cache write price' }))
  await user.type(
    screen.getByRole('textbox', { name: 'Cache write price' }),
    '1'
  )
  vi.mocked(api.post).mockImplementation(async (url) => {
    if (url !== '/api/ratio_sync/fetch') {
      return { data: { success: true, data: { effective: {} } } }
    }
    return {
      data: {
        success: true,
        data: {
          test_results: [{ status: 'success' }],
          models_dev_model: 'gpt-5.4-mini',
          models_dev_provider: 'openai',
          models_dev_cost: { input: 0.75 },
          prices: {
            'gpt-5.4-mini': {
              upstreams: {
                'models.dev 价格预设(-101)': { model_ratio: 0.375 },
              },
            },
          },
        },
      },
    }
  })

  await user.click(
    screen.getByRole('button', { name: 'Read models.dev prices' })
  )

  const priceField = (name: string) => screen.getByRole('textbox', { name })
  await waitFor(() => expect(priceField('Input price')).toHaveValue('0.75'))
  expect(priceField('Completion price')).toHaveValue('')
  expect(priceField('Completion price')).toBeDisabled()
  expect(priceField('Cache read price')).toHaveValue('')
  expect(priceField('Cache read price')).toBeDisabled()
  expect(priceField('Cache write price')).toHaveValue('')
  expect(priceField('Cache write price')).toBeDisabled()
})

it('keeps explicit zero token prices enabled in a models.dev quote', async () => {
  const user = userEvent.setup()
  await renderForm({ unset: true })
  await user.click(await screen.findByText('gpt-5.4-mini'))
  await user.click(screen.getByRole('tab', { name: 'Per-token (deprecated)' }))
  vi.mocked(api.post).mockImplementation(async (url) => {
    if (url !== '/api/ratio_sync/fetch') {
      return { data: { success: true, data: { effective: {} } } }
    }
    return {
      data: {
        success: true,
        data: {
          test_results: [{ status: 'success' }],
          models_dev_cost: {
            input: 0.75,
            output: 0,
            cache_read: 0,
            cache_write: 0,
          },
        },
      },
    }
  })

  await user.click(
    screen.getByRole('button', { name: 'Read models.dev prices' })
  )
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'Input price' })).toHaveValue(
      '0.75'
    )
  )
  for (const name of [
    'Completion price',
    'Cache read price',
    'Cache write price',
  ]) {
    expect(screen.getByRole('textbox', { name })).toHaveValue('0')
    expect(screen.getByRole('textbox', { name })).toBeEnabled()
    expect(screen.getByRole('switch', { name })).toBeChecked()
  }
})

it('keeps manual prices when models.dev has no exact match', async () => {
  const user = userEvent.setup()
  await renderForm({ unset: true })
  await user.click(await screen.findByText('other'))
  const input = screen.getByRole('textbox', { name: 'Input price' })
  await user.clear(input)
  await user.type(input, '7')
  vi.mocked(api.post).mockResolvedValueOnce({
    data: {
      success: true,
      data: {
        test_results: [{ status: 'success' }],
        prices: {
          'other-pro': {
            upstreams: { 'models.dev 价格预设(-101)': { model_ratio: 5 } },
          },
        },
      },
    },
  })
  const read = screen.getByRole('button', { name: 'Read models.dev prices' })
  await user.click(read)
  await waitFor(() => expect(read).toBeEnabled())
  expect(input).toHaveValue('7')
})

it('ignores a late price response after switching to another model', async () => {
  const user = userEvent.setup()
  await renderForm({ unset: true })
  await user.click(await screen.findByText('gpt-5.4-mini'))
  let finish!: () => void
  vi.mocked(api.post).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () =>
          resolve({
            data: {
              success: true,
              data: {
                test_results: [{ status: 'success' }],
                models_dev_cost: { input: 4, output: 12 },
                prices: {
                  'gpt-5.4-mini': {
                    upstreams: {
                      'models.dev 价格预设(-101)': {
                        model_ratio: 2,
                        completion_ratio: 3,
                      },
                    },
                  },
                },
              },
            },
          })
      })
  )
  const button = () =>
    screen.getByRole('button', { name: 'Read models.dev prices' })
  await user.click(button())
  expect(button()).toBeDisabled()
  await user.click(screen.getByText('other'))
  await act(async () => finish())
  await waitFor(() => expect(client?.isMutating()).toBe(0))
  expect(screen.getByRole('textbox', { name: 'Model name' })).toHaveValue(
    'other'
  )
  expect(screen.getByRole('textbox', { name: 'Input price' })).toHaveValue('0')
})

it('replaces omitted source prices and refuses to flatten conditional pricing', () => {
  const original =
    'tier("base", p * 2 + c * 3 + cr * 0.4 + cc * 1.5 + cc1h * 2)'
  expect(fillModelsDevExpression(original, { input: 1.2, cache_read: 0 })).toBe(
    'tier("base", p * 1.2 + cr * 0)'
  )
  expect(
    fillModelsDevExpression(`len > 5000 ? tier("long", p * 4) : ${original}`, {
      input: 1.2,
    })
  ).toBeNull()
})

it('keeps a price typed while a models.dev read is pending', async () => {
  const user = userEvent.setup()
  await renderForm({ unset: true })
  await user.click(await screen.findByText('gpt-5.4-mini'))
  let finish!: () => void
  vi.mocked(api.post).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () =>
          resolve({
            data: {
              success: true,
              data: {
                models_dev_cost: { input: 4, output: 12 },
                test_results: [{ status: 'success' }],
              },
            },
          })
      })
  )
  await user.click(
    screen.getByRole('button', { name: 'Read models.dev prices' })
  )
  const input = screen.getByRole('textbox', { name: 'Input price' })
  await user.clear(input)
  await user.type(input, '8')
  await act(async () => finish())
  await waitFor(() => expect(client?.isMutating()).toBe(0))
  expect(screen.getByRole('textbox', { name: 'Input price' })).toHaveValue('8')
})

// The editor panel has its own Save; the page action bar's sits outside it.
const topBar = () => {
  const save = screen
    .getAllByRole('button', { name: /Save model prices/ })
    .find((button) => !button.closest('form'))
  if (!save?.parentElement) throw new Error('Page action bar not found')
  return within(save.parentElement)
}
const saveButton = () =>
  topBar().getByRole('button', { name: /Save model prices/ })

async function deleteRow(
  user: ReturnType<typeof userEvent.setup>,
  name: string
) {
  const row = screen.getByRole('row', { name: new RegExp(name) })
  await user.click(within(row).getByRole('button', { name: 'Open menu' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
}

it('keeps a deleted saved price listed as pending deletion with an undo action', async () => {
  const user = userEvent.setup()
  const { onSave } = await renderForm()

  await deleteRow(user, 'gpt-image-2')

  const row = screen.getByRole('row', { name: /gpt-image-2/ })
  expect(within(row).getByText('Pending deletion')).toBeVisible()
  expect(within(row).getByRole('button', { name: 'Undo' })).toBeVisible()
  expect(
    within(row).queryByRole('button', { name: 'Open menu' })
  ).not.toBeInTheDocument()
  expect(onSave).not.toHaveBeenCalled()
})

it('restores the saved price into the draft when a pending deletion is undone', async () => {
  const user = userEvent.setup()
  await renderForm()
  await deleteRow(user, 'gpt-image-2')

  const row = screen.getByRole('row', { name: /gpt-image-2/ })
  await user.click(within(row).getByRole('button', { name: 'Undo' }))

  expect(within(row).queryByText('Pending deletion')).not.toBeInTheDocument()
  expect(within(row).getByRole('button', { name: 'Open menu' })).toBeVisible()
  expect(saveButton()).toBeDisabled()
})

it('offers only the edit action for a model without a saved price', async () => {
  await renderForm({
    issues: [
      {
        model_name: 'kling-v3',
        plugin_key: 'kling',
        plugin_name: 'Kling',
        reason: 'unconfigured',
      },
    ],
  })

  const row = await screen.findByRole('row', { name: /kling-v3/ })

  expect(within(row).getByRole('button', { name: 'Edit' })).toBeVisible()
  expect(
    within(row).queryByRole('button', { name: 'Open menu' })
  ).not.toBeInTheDocument()
})

it('shows each changed price of a modified model as a complete old → new line', async () => {
  await renderForm({ draft: raisedDeepseek })

  const row = screen.getByRole('row', { name: /deepseek-v4/ })
  expect(within(row).getByText('Modified')).toBeVisible()
  const changes = within(
    within(row).getByRole('list', { name: 'Unsaved price changes' })
  ).getAllByRole('listitem')

  expect(changes).toHaveLength(2)
  expect(changes[0]).toHaveTextContent('Input $0.27 → $0.3')
  expect(changes[1]).toHaveTextContent('Output $1.08 → $1.2 +1 more')
})

it('counts unsaved models on the save button and in the page status', async () => {
  await renderForm({
    draft: { ...raisedDeepseek, ModelPrice: '{}' },
  })

  expect(saveButton()).toBeEnabled()
  expect(saveButton()).toHaveTextContent('2')
  expect(screen.getByText('2 unsaved price changes')).toBeVisible()
})

it('lists every change in the confirmation and saves only after confirming', async () => {
  const user = userEvent.setup()
  const { onSave } = await renderForm({ draft: raisedDeepseek })
  await deleteRow(user, 'gpt-image-2')

  await user.click(saveButton())

  const dialog = await screen.findByRole('alertdialog', {
    name: 'Confirm price changes',
  })
  expect(
    within(dialog).getAllByRole('row', { name: /deepseek-v4|gpt-image-2/ })
  ).toHaveLength(2)
  const deleted = within(dialog).getByRole('row', { name: /gpt-image-2/ })
  expect(within(deleted).getByText('Remove saved price')).toBeVisible()
  expect(onSave).not.toHaveBeenCalled()

  await user.click(
    within(dialog).getByRole('button', { name: 'Confirm and save' })
  )

  await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
  expect(JSON.parse(onSave.mock.calls[0][0].ModelPrice)).toEqual({})
  expect(JSON.parse(onSave.mock.calls[0][0].ModelRatio)).toEqual({
    'deepseek-v4': 0.15,
  })
})

it('enables save for an edit still open in the editor and confirms it', async () => {
  const user = userEvent.setup()
  const { onSave } = await renderForm()
  expect(saveButton()).toBeDisabled()

  await user.click(screen.getByText('gpt-image-2'))
  const price = await screen.findByRole('textbox', { name: 'Fixed price' })
  await user.clear(price)
  await user.type(price, '0.05')

  await waitFor(() => expect(saveButton()).toBeEnabled())
  await user.click(saveButton())
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Confirm price changes',
  })
  expect(within(dialog).getByRole('row', { name: /gpt-image-2/ })).toBeVisible()
  expect(onSave).not.toHaveBeenCalled()
})

it('resets the draft to the saved prices when changes are discarded', async () => {
  const user = userEvent.setup()
  await renderForm({ draft: raisedDeepseek })

  await user.click(topBar().getByRole('button', { name: 'Discard changes' }))

  const row = screen.getByRole('row', { name: /deepseek-v4/ })
  expect(within(row).queryByText('Modified')).not.toBeInTheDocument()
  expect(saveButton()).toBeDisabled()
  expect(screen.queryByText(/unsaved price changes/)).not.toBeInTheDocument()
  expect(
    topBar().queryByRole('button', { name: 'Discard changes' })
  ).not.toBeInTheDocument()
})

it('shows the saved and draft prices above the editor and undoes them from there', async () => {
  const user = userEvent.setup()
  await renderForm({ draft: raisedDeepseek })

  await user.click(screen.getByText('deepseek-v4'))
  const card = await screen.findByRole('region', {
    name: 'Unsaved price changes',
  })
  expect(within(card).getByText('Saved price')).toBeVisible()
  expect(within(card).getByText('Price after saving')).toBeVisible()
  expect(within(card).getByText('$0.3').tagName).toBe('MARK')

  await user.click(within(card).getByRole('button', { name: 'Undo changes' }))

  expect(
    screen.queryByRole('region', { name: 'Unsaved price changes' })
  ).not.toBeInTheDocument()
  const row = screen.getByRole('row', { name: /deepseek-v4/ })
  expect(within(row).queryByText('Modified')).not.toBeInTheDocument()
})

it('keeps save in the phone top bar and moves the other actions into a menu', async () => {
  const user = userEvent.setup()
  const originalMatchMedia = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...originalMatchMedia(query),
    matches: query.includes('max-width') || originalMatchMedia(query).matches,
  }))
  await renderForm({ draft: raisedDeepseek })

  expect(saveButton()).toBeVisible()
  expect(
    topBar().queryByRole('button', { name: 'Reset prices' })
  ).not.toBeInTheDocument()
  await user.click(topBar().getByRole('button', { name: 'More actions' }))

  const menu = await screen.findByRole('menu')
  expect(
    within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent)
  ).toEqual(['Reset prices', 'Switch to JSON', 'Discard changes'])
})
