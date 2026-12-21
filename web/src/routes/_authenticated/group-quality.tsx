/*
Copyright (C) 2023-2026 QuantumNous
*/
import { createFileRoute } from '@tanstack/react-router'

import { qualitySearch } from '@/features/group-quality/quality'
import { lazyFeatureComponent } from '@/lib/lazy-route'

export const Route = createFileRoute('/_authenticated/group-quality')({
  validateSearch: qualitySearch,
  component: lazyFeatureComponent(
    () => import('@/features/group-quality'),
    'GroupQuality'
  ),
})
