import { Bell, Globe } from 'lucide-react'

export const accountPages = [
  {
    to: '/admin/upstream-monitor',
    label: 'Upstream assets and sites',
    icon: Globe,
  },
  { to: '/admin/account-ops', label: 'Account notifications', icon: Bell },
] as const

export function currentAccountPage(pathname: string) {
  return accountPages.find(
    (page) => pathname === page.to || pathname.startsWith(`${page.to}/`)
  )
}
