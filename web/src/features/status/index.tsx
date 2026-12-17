import { AlertCircle, CheckCircle2, Clock3, Gauge, Server } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { localizedAnnouncements } from '@/features/dashboard/lib/announcement-languages'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '-'
  const totalSeconds = Math.floor(ms / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)

  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

function getStartTime(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const numeric = Number(value)
    if (Number.isFinite(numeric)) return numeric
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

export function StatusPage() {
  const { t, i18n } = useTranslation()
  const { status, loading } = useStatus()
  const { systemName } = useSystemConfig()

  const data = (status ?? {}) as Record<string, unknown>
  const healthy = !loading && !!status
  const version = typeof data.version === 'string' ? data.version : '-'
  const startTime = getStartTime(data.start_time)
  const uptime = startTime > 0 ? formatDuration(Date.now() - startTime) : '-'
  const apiInfo = Array.isArray(data.api_info)
    ? (data.api_info as Array<Record<string, unknown>>)
    : []
  const announcements = localizedAnnouncements(
    status,
    i18n.resolvedLanguage || i18n.language
  )
  const faq = Array.isArray(data.faq)
    ? (data.faq as Array<Record<string, unknown>>)
    : []

  const featureRows = [
    { label: t('Platform API'), value: t('Operational') },
    { label: t('Web application'), value: t('Operational') },
    {
      label: t('Announcements'),
      value:
        data.announcements_enabled === false ? t('Disabled') : t('Enabled'),
    },
    {
      label: t('Top Notice'),
      value: data.top_notice_enabled === false ? t('Disabled') : t('Enabled'),
    },
    {
      label: t('FAQ'),
      value: data.faq_enabled === false ? t('Disabled') : t('Enabled'),
    },
  ]

  return (
    <main className='bg-background text-foreground min-h-screen px-3 py-5 sm:px-6 sm:py-8'>
      <div className='mx-auto max-w-5xl space-y-5'>
        <header className='space-y-2 text-center'>
          <p className='text-muted-foreground text-sm'>{systemName}</p>
          <h1 className='text-2xl font-semibold tracking-tight'>
            {t('System Status')}
          </h1>
          <p className='text-muted-foreground'>
            {t('Current service availability and platform health')}
          </p>
        </header>

        <section className='bg-card rounded-lg border p-4 sm:p-5'>
          <div className='flex items-center gap-4'>
            {healthy ? (
              <CheckCircle2 className='text-success size-8' />
            ) : (
              <AlertCircle className='size-10 text-amber-500' />
            )}
            <div>
              <h2 className='text-base font-semibold'>
                {healthy
                  ? t('All systems operational')
                  : t('Checking system status')}
              </h2>
              <p className='text-muted-foreground text-sm'>
                {healthy
                  ? t('No known service interruptions')
                  : t('Please wait while the service status is checked')}
              </p>
            </div>
          </div>
        </section>

        <section className='grid gap-4 md:grid-cols-3'>
          <div className='bg-card rounded-xl border p-5'>
            <Server className='text-primary mb-3 size-5' />
            <h3 className='font-medium'>{t('Version')}</h3>
            <p className='text-muted-foreground mt-1 text-sm'>{version}</p>
          </div>
          <div className='bg-card rounded-xl border p-5'>
            <Clock3 className='text-primary mb-3 size-5' />
            <h3 className='font-medium'>{t('Uptime')}</h3>
            <p className='text-muted-foreground mt-1 text-sm'>{uptime}</p>
          </div>
          <div className='bg-card rounded-xl border p-5'>
            <Gauge className='text-primary mb-3 size-5' />
            <h3 className='font-medium'>{t('System Name')}</h3>
            <p className='text-muted-foreground mt-1 text-sm'>{systemName}</p>
          </div>
        </section>

        {apiInfo.length > 0 && (
          <section className='bg-card rounded-lg border p-4 sm:p-5'>
            <h2 className='mb-4 text-lg font-semibold'>{t('API Addresses')}</h2>
            <div className='space-y-3'>
              {apiInfo.map((item, index) => (
                <div
                  key={`${String(item.name ?? item.title ?? index)}`}
                  className='bg-muted/30 rounded-xl border px-4 py-3'
                >
                  <p className='font-medium'>
                    {String(item.name ?? item.title ?? t('API Addresses'))}
                  </p>
                  <p className='text-muted-foreground mt-1 text-sm break-all'>
                    {String(item.url ?? item.address ?? item.value ?? '')}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {announcements.length > 0 && (
          <section className='bg-card rounded-lg border p-4 sm:p-5'>
            <h2 className='mb-4 text-lg font-semibold'>{t('Announcements')}</h2>
            <div className='space-y-3'>
              {announcements.map((item, index) => (
                <article
                  key={`${String(item.title ?? item.content ?? index)}`}
                  className='bg-muted/30 rounded-xl border px-4 py-3'
                >
                  <h3 className='font-medium'>
                    {String(item.title ?? t('Announcements'))}
                  </h3>
                  <p className='text-muted-foreground mt-1 text-sm whitespace-pre-wrap'>
                    {String(item.content ?? item.description ?? '')}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {faq.length > 0 && (
          <section className='bg-card rounded-lg border p-4 sm:p-5'>
            <h2 className='mb-4 text-lg font-semibold'>{t('FAQ')}</h2>
            <div className='space-y-3'>
              {faq.map((item, index) => (
                <article
                  key={`${String(item.question ?? item.title ?? index)}`}
                  className='bg-muted/30 rounded-xl border px-4 py-3'
                >
                  <h3 className='font-medium'>
                    {String(item.question ?? item.title ?? '')}
                  </h3>
                  <p className='text-muted-foreground mt-1 text-sm whitespace-pre-wrap'>
                    {String(item.answer ?? item.content ?? '')}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className='bg-card rounded-lg border p-4 sm:p-5'>
          <h2 className='mb-4 text-lg font-semibold'>{t('Status')}</h2>
          <div className='grid gap-3 md:grid-cols-2'>
            {featureRows.map((item) => (
              <div
                key={item.label}
                className='bg-muted/30 flex items-center justify-between rounded-xl border px-4 py-3'
              >
                <span className='text-sm font-medium'>{item.label}</span>
                <span className='text-muted-foreground text-sm'>
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className='bg-card rounded-lg border p-4 sm:p-5'>
          <h2 className='mb-4 text-lg font-semibold'>{t('Top Notice')}</h2>
          <p className='text-muted-foreground text-sm'>
            {data.top_notice_enabled === false ? t('Disabled') : t('Enabled')}
          </p>
        </section>
      </div>
    </main>
  )
}
