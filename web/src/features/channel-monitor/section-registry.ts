export const dispatchPages = [
  'policy',
  'channels',
  'pools',
  'load',
  'rates',
  'rejections',
  'traces',
  'health',
] as const
export type DispatchPage = (typeof dispatchPages)[number]

export type ChannelMonitorTabKey =
  | 'stability'
  | 'groups'
  | 'users'
  | 'failed'
  | 'priority'
  | 'diagnostics'
  | 'dispatch'
  | 'history'
  | 'settings'
  | 'code'

const CHANNEL_MONITOR_SECTION_TABS = {
  stability: 'stability',
  groups: 'groups',
  users: 'users',
  failed: 'failed',
  priority: 'priority',
  diagnostics: 'diagnostics',
  dispatch: 'dispatch',
  history: 'history',
  settings: 'settings',
  code: 'code',
} as const satisfies Record<string, ChannelMonitorTabKey>

export function getChannelMonitorTabForSection(
  section: string
): ChannelMonitorTabKey | null {
  return (
    CHANNEL_MONITOR_SECTION_TABS[
      section as keyof typeof CHANNEL_MONITOR_SECTION_TABS
    ] ?? null
  )
}
