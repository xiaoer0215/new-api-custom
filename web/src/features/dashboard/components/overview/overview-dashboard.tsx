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
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  FileText,
  KeyRound,
  RadioTower,
  ShieldCheck,
  TerminalSquare,
  Timer,
  type LucideIcon,
} from 'lucide-react'
import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout'
import {
  CardStaggerContainer,
  CardStaggerItem,
} from '@/components/page-transition'
import { Button } from '@/components/ui/button'
import type { IconBadgeTone } from '@/components/ui/icon-badge'
import { fetchTokenKey, getApiKeys } from '@/features/keys/api'
import type { ApiKey } from '@/features/keys/types'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { getUserModels } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { ROLE } from '@/lib/roles'
import { requireServerSuccess } from '@/lib/server-error-message'

import { useOverviewAccount } from '../../hooks/use-overview-data'
import {
  useApiInfo,
  useDashboardContentVisibility,
} from '../../hooks/use-status-data'
import { AnnouncementsPanel } from './announcements-panel'
import { ApiInfoPanel } from './api-info-panel'
import { ContactPanel } from './contact-panel'
import { DashboardAnnouncementController } from './dashboard-announcement-controller'
import { FAQPanel } from './faq-panel'
import { PerformanceHealthPanel } from './performance-health-panel'
import { SummaryCards } from './summary-cards'
import { UptimePanel } from './uptime-panel'

const SETUP_GUIDE_VISIBILITY_STORAGE_KEY =
  'dashboard_overview_setup_guide_expanded'

type DashboardActionPath =
  | '/keys'
  | '/wallet'
  | '/playground'
  | '/channels'
  | '/usage-logs'
  | '/pricing'

interface StartStep {
  title: string
  description: string
  to: DashboardActionPath
  icon: LucideIcon
  completed: boolean
}

interface QuickAction {
  title: string
  description: string
  to: DashboardActionPath
  icon: LucideIcon
  adminOnly?: boolean
}

interface RequestExample {
  endpoint: string
  model: string
  keyName: string
  keyId?: number
  displayKey: string
  ready: boolean
}

interface HeroSignal {
  label: string
  value: string
  icon: LucideIcon
  tone: IconBadgeTone
}

function getSavedSetupGuideExpanded(): boolean | null {
  if (typeof window === 'undefined') return null
  const saved = window.localStorage.getItem(SETUP_GUIDE_VISIBILITY_STORAGE_KEY)
  if (saved === 'expanded') return true
  if (saved === 'collapsed') return false
  return null
}

function saveSetupGuideExpanded(expanded: boolean): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(
    SETUP_GUIDE_VISIBILITY_STORAGE_KEY,
    expanded ? 'expanded' : 'collapsed'
  )
}

function getCurrentOrigin(): string {
  if (typeof window === 'undefined') return ''
  return window.location.origin
}

function normalizeEndpoint(sourceUrl?: string): string {
  const fallback = `${getCurrentOrigin()}/v1/chat/completions`
  const trimmed = sourceUrl?.trim()
  if (!trimmed) return fallback

  const withoutTrailingSlash = trimmed.replace(/\/+$/, '')
  if (withoutTrailingSlash.endsWith('/v1/chat/completions')) {
    return withoutTrailingSlash
  }
  if (withoutTrailingSlash.endsWith('/v1')) {
    return `${withoutTrailingSlash}/chat/completions`
  }
  return `${withoutTrailingSlash}/v1/chat/completions`
}

function getPreferredKey(keys: ApiKey[]): ApiKey | null {
  return keys.find((item) => item.status === 1) ?? keys[0] ?? null
}

function formatDisplayKey(key?: string): string {
  if (!key) return 'sk-...'
  if (key.length <= 14) return key
  return `${key.slice(0, 7)}...${key.slice(-4)}`
}

function buildCurlCommand(args: {
  endpoint: string
  apiKey: string
  model: string
}): string {
  return [
    `curl ${args.endpoint} \\`,
    '  -H "Content-Type: application/json" \\',
    `  -H "Authorization: Bearer ${args.apiKey}" \\`,
    `  -d '{"model":"${args.model}","messages":[{"role":"user","content":"Say hello in one sentence."}]}'`,
  ].join('\n')
}

function StartStepItem(props: {
  step: StartStep
  index: number
  isLast: boolean
}) {
  const Icon = props.step.icon
  return (
    <li>
      <Button
        variant='ghost'
        className='bg-muted/50 hover:border-primary/20 hover:bg-primary/5 h-auto w-full justify-start gap-3 rounded-sm border border-transparent px-3 py-3 text-left'
        render={<Link to={props.step.to} />}
      >
        <span className='flex w-7 shrink-0 flex-col items-center gap-1'>
          <span className='text-muted-foreground text-[10px]'>
            0{props.index + 1}
          </span>
          <Icon className='text-primary size-4' />
        </span>
        <span className='min-w-0 flex-1 whitespace-normal'>
          <strong className='block text-sm font-semibold'>
            {props.step.title}
          </strong>
          <span className='text-muted-foreground mt-1 block text-xs leading-5 font-normal'>
            {props.step.description}
          </span>
        </span>
        {props.step.completed && (
          <Check className='size-3.5 shrink-0 text-emerald-500' />
        )}
      </Button>
    </li>
  )
}
function RequestPreview(props: {
  example: RequestExample
  signals: HeroSignal[]
}) {
  const { t } = useTranslation()
  const [isCopying, setIsCopying] = useState(false)
  const { copyToClipboard } = useCopyToClipboard({ notify: false })
  const previewCurl = buildCurlCommand({
    endpoint: props.example.endpoint,
    apiKey: props.example.displayKey,
    model: props.example.model,
  })
  const previewLines = previewCurl.split('\n')
  const handleCopyRequest = async () => {
    if (!props.example.keyId || isCopying) return

    setIsCopying(true)
    try {
      const result = await fetchTokenKey(props.example.keyId)
      const key = result.success && result.data?.key ? result.data.key : ''
      if (!key) {
        handleServerError(result, t('Failed to copy to clipboard'))
        return
      }

      const realCurl = buildCurlCommand({
        endpoint: props.example.endpoint,
        apiKey: `sk-${key}`,
        model: props.example.model,
      })
      const copied = await copyToClipboard(realCurl)
      if (copied) {
        toast.success(t('Copied to clipboard'))
      } else {
        toast.error(t('Failed to copy to clipboard'))
      }
    } catch (error) {
      handleServerError(error, t('Failed to copy to clipboard'))
    } finally {
      setIsCopying(false)
    }
  }

  return (
    <div className='min-w-0 overflow-hidden rounded-md bg-[#182235] text-slate-200'>
      <div className='flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3'>
        <span className='flex items-center gap-2 text-xs'>
          <TerminalSquare className='size-4 text-sky-300' />
          <strong>{t('First API request')}</strong>
          <span className='border-l border-white/15 pl-2 text-slate-400'>
            cURL
          </span>
        </span>
        {props.example.ready ? (
          <Button
            variant='ghost'
            size='xs'
            className='text-slate-300 hover:bg-white/10 hover:text-white'
            disabled={isCopying}
            onClick={handleCopyRequest}
            aria-label={t('Copy ready-to-run curl')}
          >
            <Copy />
            {t('Copy')}
          </Button>
        ) : (
          <Button
            size='xs'
            variant='ghost'
            className='text-slate-300 hover:bg-white/10 hover:text-white'
            render={<Link to='/keys' />}
          >
            {t('Create API Key')}
          </Button>
        )}
      </div>
      <div
        className='[scrollbar-width:thin] overflow-x-auto py-4'
        tabIndex={0}
        role='region'
        aria-label={t('First API request')}
      >
        <pre className='w-max min-w-full font-mono text-xs leading-7'>
          <code>
            {previewLines.map((line, i) => (
              <span className='block pr-4' key={line}>
                <span
                  aria-hidden='true'
                  className='inline-block w-10 pr-3 text-right text-slate-500 select-none'
                >
                  {i + 1}
                </span>
                <span className={i === 0 ? 'text-sky-300' : 'text-emerald-300'}>
                  {line}
                </span>
                {'\n'}
              </span>
            ))}
          </code>
        </pre>
      </div>
      <div className='flex flex-wrap gap-x-4 gap-y-1 border-t border-white/10 px-4 py-2.5 text-[11px] text-slate-400'>
        {props.signals.map((signal) => (
          <span key={signal.label}>
            {signal.label}: {signal.value}
          </span>
        ))}
      </div>
    </div>
  )
}

function CompactQuickAction(props: { action: QuickAction }) {
  const Icon = props.action.icon

  return (
    <Button
      variant='outline'
      size='sm'
      className='bg-background/70 h-8 min-w-24 gap-1.5 px-2.5'
      render={<Link to={props.action.to} />}
    >
      <Icon data-icon='inline-start' />
      <span>{props.action.title}</span>
    </Button>
  )
}

export function OverviewDashboard(props: { navigation?: ReactNode } = {}) {
  const { t } = useTranslation()
  const setupGuideId = useId()
  const setupGuideToggleRef = useRef<HTMLButtonElement>(null)
  const user = useOverviewAccount()
  const { items: apiInfoItems } = useApiInfo()
  const {
    apiInfo: showApiInfoPanel,
    announcements: showAnnouncementsPanel,
    contact: showContactPanel,
    faq: showFAQPanel,
    uptimeKuma: showUptimePanel,
  } = useDashboardContentVisibility()
  const [manualSetupGuideExpanded, setManualSetupGuideExpanded] = useState<
    boolean | null
  >(() => getSavedSetupGuideExpanded())

  const requestCount = Number(user?.request_count ?? 0)
  const remainQuota = Number(user?.quota ?? 0)
  const usedQuota = Number(user?.used_quota ?? 0)
  const isAdmin = Boolean(user?.role && user.role >= ROLE.ADMIN)

  const apiKeysQuery = useQuery({
    queryKey: ['dashboard', 'overview', 'api-keys', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const result = requireServerSuccess(await getApiKeys({ p: 1, size: 10 }))
      return result.success ? (result.data?.items ?? []) : []
    },
    staleTime: 60 * 1000,
  })

  const modelsQuery = useQuery({
    queryKey: ['dashboard', 'overview', 'user-models', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const result = requireServerSuccess(await getUserModels())
      return result.success ? (result.data ?? []) : []
    },
    staleTime: 5 * 60 * 1000,
  })

  const preferredKey = useMemo(
    () => getPreferredKey(apiKeysQuery.data ?? []),
    [apiKeysQuery.data]
  )

  const startSteps = useMemo<StartStep[]>(
    () => [
      {
        title: t('Create API Key'),
        description: t('Create a key for your app or service'),
        to: '/keys',
        icon: KeyRound,
        completed: Boolean(preferredKey),
      },
      {
        title: t('Add credits'),
        description: t('Keep enough balance before production traffic'),
        to: '/wallet',
        icon: CreditCard,
        completed: remainQuota > 0 || usedQuota > 0,
      },
      {
        title: t('Send a request'),
        description: t('Verify routing with Playground or your client'),
        to: '/playground',
        icon: TerminalSquare,
        completed: requestCount > 0,
      },
    ],
    [preferredKey, remainQuota, requestCount, t, usedQuota]
  )

  const quickActions = useMemo<QuickAction[]>(
    () => [
      {
        title: t('API Keys'),
        description: t('Create a key for your app or service'),
        to: '/keys',
        icon: KeyRound,
      },
      {
        title: t('Channels'),
        description: t('Configure upstream providers and routing.'),
        to: '/channels',
        icon: RadioTower,
        adminOnly: true,
      },
      {
        title: t('Usage Logs'),
        description: t('Inspect requests, errors, and billing details'),
        to: '/usage-logs',
        icon: FileText,
      },
      {
        title: t('Pricing'),
        description: t('Review model rates before scaling traffic'),
        to: '/pricing',
        icon: BookOpen,
      },
    ],
    [t]
  )

  const visibleQuickActions = useMemo(
    () => quickActions.filter((action) => !action.adminOnly || isAdmin),
    [isAdmin, quickActions]
  )

  const heroSignals = useMemo<HeroSignal[]>(
    () => [
      {
        label: t('Route active'),
        value: apiInfoItems.length > 0 ? t('Online') : t('Current domain'),
        icon: RadioTower,
        tone: 'info',
      },
      {
        label: t('Auth configured'),
        value: preferredKey ? t('Secured') : t('Needs API key'),
        icon: ShieldCheck,
        tone: 'success',
      },
      {
        label: t('Model selected'),
        value: modelsQuery.data?.[0] ?? t('Loading'),
        icon: Timer,
        tone: 'chart-4',
      },
    ],
    [apiInfoItems.length, modelsQuery.data, preferredKey, t]
  )

  const requestExample = useMemo<RequestExample>(() => {
    const endpoint = normalizeEndpoint(apiInfoItems[0]?.url)
    const model = modelsQuery.data?.[0] ?? 'gpt-4o-mini'
    const keyName = preferredKey?.name ?? t('No API key yet')
    const ready = Boolean(preferredKey?.id && model)

    return {
      endpoint,
      model,
      keyName,
      keyId: preferredKey?.id,
      displayKey: preferredKey
        ? formatDisplayKey(`sk-${preferredKey.key}`)
        : 'sk-...',
      ready,
    }
  }, [apiInfoItems, modelsQuery.data, preferredKey, t])

  const completedStepCount = startSteps.filter((step) => step.completed).length
  const setupComplete = completedStepCount === startSteps.length
  const setupStatusReady = apiKeysQuery.isFetched && Boolean(user)
  const setupGuideExpanded =
    manualSetupGuideExpanded ?? (setupStatusReady && !setupComplete)
  const handleSetupGuideToggle = () => {
    const nextExpanded = !setupGuideExpanded
    setManualSetupGuideExpanded(nextExpanded)
    saveSetupGuideExpanded(nextExpanded)
    if (!nextExpanded && setupComplete) {
      setupGuideToggleRef.current?.focus()
    }
  }

  return (
    <>
      <DashboardAnnouncementController />
      <SectionPageLayout>
        <SectionPageLayout.Breadcrumb>
          <div className='flex flex-wrap items-center gap-x-3 border-b [&_nav]:border-0'>
            <div className='min-w-0 flex-auto'>{props.navigation}</div>
            {setupStatusReady && setupComplete && (
              <Button
                ref={setupGuideToggleRef}
                variant='ghost'
                size='sm'
                className='text-muted-foreground hover:text-foreground h-auto min-h-7 max-w-[60vw] whitespace-normal'
                aria-expanded={setupGuideExpanded}
                aria-controls={setupGuideId}
                onClick={handleSetupGuideToggle}
              >
                {t('Setup guide')}
              </Button>
            )}
          </div>
        </SectionPageLayout.Breadcrumb>
        <SectionPageLayout.Content>
          <div className='flex flex-col gap-4'>
            <div id={setupGuideId} hidden={!setupGuideExpanded}>
              {setupGuideExpanded && (
                <section className='bg-card overflow-hidden rounded-md border'>
                  <div className='flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4 sm:px-5'>
                    <div className='flex items-center gap-3'>
                      <span className='bg-primary/10 text-primary grid size-9 place-items-center rounded-md'>
                        <TerminalSquare className='size-5' />
                      </span>
                      <div>
                        <h3 className='text-base font-semibold'>
                          {t('Start calling the API')}
                        </h3>
                        <p className='text-muted-foreground mt-1 text-xs'>
                          {t('Connect your app in three steps.')}
                        </p>
                      </div>
                    </div>
                    <div className='ml-auto flex items-center gap-3'>
                      <span className='text-muted-foreground text-xs'>
                        {t('Setup progress: {{completed}}/{{total}}', {
                          completed: completedStepCount,
                          total: startSteps.length,
                        })}
                      </span>
                      <Button
                        size='xs'
                        variant='ghost'
                        aria-expanded={setupGuideExpanded}
                        aria-controls={setupGuideId}
                        onClick={handleSetupGuideToggle}
                      >
                        {t('Hide setup guide')}
                      </Button>
                    </div>
                  </div>
                  <div className='grid min-w-0 gap-5 px-4 py-4 sm:px-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-6'>
                    <ol className='grid content-start gap-2'>
                      {startSteps.map((step, index) => (
                        <StartStepItem
                          key={step.title}
                          step={step}
                          index={index}
                          isLast={index === startSteps.length - 1}
                        />
                      ))}
                    </ol>
                    <RequestPreview
                      example={requestExample}
                      signals={heroSignals}
                    />
                  </div>
                  <div className='bg-muted/40 flex flex-wrap items-center gap-2 border-t px-4 py-2'>
                    <span className='text-muted-foreground text-xs'>
                      {t('Recommended actions')}
                    </span>
                    {visibleQuickActions.map((action) => (
                      <CompactQuickAction key={action.title} action={action} />
                    ))}
                  </div>
                </section>
              )}
            </div>
            {!setupGuideExpanded && !setupComplete && (
              <CardStaggerContainer>
                <CardStaggerItem className='bg-card overflow-hidden rounded-md border shadow-xs'>
                  <div className='relative overflow-hidden px-4 py-3 sm:px-5'>
                    <div className='relative flex flex-wrap items-center justify-between gap-3'>
                      <div className='flex min-w-0 items-center gap-3'>
                        <span className='bg-background/70 flex size-9 shrink-0 items-center justify-center rounded-sm border shadow-xs'>
                          <Check
                            className='text-success size-4'
                            aria-hidden='true'
                          />
                        </span>
                        <div className='min-w-0'>
                          <div className='flex items-center gap-2'>
                            <h3 className='truncate text-sm font-semibold'>
                              {t('Setup guide')}
                            </h3>
                            <span className='text-muted-foreground bg-background/60 rounded-md border px-2 py-0.5 text-xs'>
                              {t('Setup progress: {{completed}}/{{total}}', {
                                completed: completedStepCount,
                                total: startSteps.length,
                              })}
                            </span>
                          </div>
                          <p className='text-muted-foreground line-clamp-1 text-xs'>
                            {t('Setup guide is collapsed. Expand it anytime.')}
                          </p>
                        </div>
                      </div>

                      <div className='flex flex-wrap items-center gap-2'>
                        {visibleQuickActions.map((action) => (
                          <CompactQuickAction
                            key={action.title}
                            action={action}
                          />
                        ))}
                        <Button
                          variant='outline'
                          size='sm'
                          className='bg-background/70 h-8 min-w-28'
                          aria-expanded={setupGuideExpanded}
                          aria-controls={setupGuideId}
                          onClick={handleSetupGuideToggle}
                        >
                          <ChevronDown data-icon='inline-start' />
                          {t('Show setup guide')}
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardStaggerItem>
              </CardStaggerContainer>
            )}

            <SummaryCards user={user} />

            <div className='grid items-stretch gap-4 lg:auto-cols-fr lg:grid-flow-col'>
              <PerformanceHealthPanel />
              {showAnnouncementsPanel && <AnnouncementsPanel />}
              {showContactPanel && <ContactPanel />}
            </div>
            <div className='grid items-start gap-4 empty:hidden lg:auto-cols-fr lg:grid-flow-col'>
              {showApiInfoPanel && <ApiInfoPanel />}
              {showFAQPanel && <FAQPanel />}
              {showUptimePanel && <UptimePanel />}
            </div>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    </>
  )
}
