import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getCoreRowModel, useReactTable } from '@tanstack/react-table'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { subscriptionPlanSchema, type PlanRecord } from '../../types'
import { DataTableRowActions } from '../data-table-row-actions'
import { DeletePlanDialog } from '../dialogs/delete-plan-dialog'
import { SubscriptionsProvider } from '../subscriptions-provider'

const language = createInstance()
await language.init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: {} } },
})
const plan = subscriptionPlanSchema.parse({
  id: 4,
  title: 'Pro',
  price_amount: 10,
  duration_unit: 'month',
  duration_value: 1,
  quota_reset_period: 'never',
  enabled: true,
  sort_order: 0,
  max_purchase_per_user: 0,
  total_amount: 0,
})
let client: QueryClient
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['system-options'], { success: true, data: [] })
})
afterEach(() => {
  cleanup()
  client.clear()
  vi.restoreAllMocks()
})

function Actions(props: { active: number }) {
  const table = useReactTable<PlanRecord>({
    data: [{ plan, active_subscriptions: props.active }],
    columns: [],
    getCoreRowModel: getCoreRowModel(),
  })
  return (
    <>
      <DataTableRowActions row={table.getRowModel().rows[0]} />
      <DeletePlanDialog />
    </>
  )
}
function mountActions(active: number) {
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={language}>
        <SubscriptionsProvider>
          <Actions active={active} />
        </SubscriptionsProvider>
      </I18nextProvider>
    </QueryClientProvider>
  )
}

it('disables deletion while a plan has active subscriptions', () => {
  const remove = vi.spyOn(api, 'delete')
  mountActions(1)
  const button = screen.getByRole('button', { name: 'Delete plan' })
  expect(button.hasAttribute('disabled')).toBe(true)
  fireEvent.click(button)
  expect(remove).not.toHaveBeenCalled()
})

it('requires confirmation before deleting an eligible plan', async () => {
  const remove = vi
    .spyOn(api, 'delete')
    .mockResolvedValue({ data: { success: true } })
  mountActions(0)
  fireEvent.click(screen.getByRole('button', { name: 'Delete plan' }))
  expect(await screen.findByRole('alertdialog')).toBeTruthy()
  expect(remove).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() =>
    expect(remove).toHaveBeenCalledWith('/api/subscription/admin/plans/4')
  )
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
})

it('keeps confirmation open when a concurrent subscription prevents deletion', async () => {
  vi.spyOn(api, 'delete').mockResolvedValue({
    data: {
      success: false,
      message: 'This plan has active subscriptions and cannot be deleted',
    },
  })
  mountActions(0)
  fireEvent.click(screen.getByRole('button', { name: 'Delete plan' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Delete' }).hasAttribute('disabled')
    ).toBe(false)
  )
  expect(screen.getByRole('alertdialog')).toBeTruthy()
})
