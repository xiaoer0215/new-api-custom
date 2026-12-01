import { createFileRoute } from '@tanstack/react-router'

import { RegionRestricted } from '@/features/errors/region-restricted'
import { safeRegionReturnTo } from '@/lib/web-region'

export const Route = createFileRoute('/region-blocked')({
  validateSearch: (search: Record<string, unknown>) => ({
    returnTo: safeRegionReturnTo(search.returnTo),
  }),
  component: RegionBlockedPage,
})

function RegionBlockedPage() {
  const { returnTo } = Route.useSearch()
  return <RegionRestricted returnTo={returnTo} />
}
