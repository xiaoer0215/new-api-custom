/*
Copyright (C) 2023-2026 QuantumNous
*/
import z from 'zod'

export const inboxSearch = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  unread: z.boolean().optional().catch(undefined),
  category: z
    .enum(['announcement', 'feature', 'billing', 'security', 'service'])
    .optional()
    .catch(undefined),
  q: z.string().max(250).optional().catch(undefined),
})
export type InboxSearch = z.infer<typeof inboxSearch>
