import {
  Bell,
  FileSpreadsheet,
  Globe,
  ShieldCheck,
  Workflow,
} from 'lucide-react'

export const accountPages = [
  {
    to: '/admin/upstream-monitor',
    label: 'Upstream assets and sites',
    icon: Globe,
  },
  { to: '/admin/account-ops', label: 'Account notifications', icon: Bell },
  { to: '/admin/ops-automation', label: 'Account automation', icon: Workflow },
  {
    to: '/admin/credential-guard',
    label: 'Credential inspection',
    icon: ShieldCheck,
  },
  {
    to: '/admin/excel-grants',
    label: 'Excel authorization',
    icon: FileSpreadsheet,
  },
] as const

export function currentAccountPage(pathname: string) {
  return accountPages.find(
    (page) => pathname === page.to || pathname.startsWith(`${page.to}/`)
  )
}
