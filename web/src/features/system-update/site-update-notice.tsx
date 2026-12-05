import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import { compareSystemVersions, parseSystemVersion } from './releases'

const snoozeMs = 30 * 60 * 1000

export function SiteUpdateNotice({
  serverVersion,
}: {
  serverVersion: unknown
}) {
  // For installations built without a release tag, remember the first live
  // server version seen by this page. A later status refresh detects upgrades.
  const version = typeof serverVersion === 'string' ? serverVersion.trim() : ''
  const [pageVersion, setPageVersion] = useState<string>(
    import.meta.env.VITE_REACT_APP_VERSION || ''
  )
  useEffect(() => {
    if (!parseSystemVersion(pageVersion) && parseSystemVersion(version)) {
      setPageVersion(version)
    }
  }, [pageVersion, version])
  if (compareSystemVersions(pageVersion, version) !== -1) return null
  return <RefreshReminder key={version} />
}

function RefreshReminder() {
  const { t } = useTranslation()
  const [until, setUntil] = useState(0)
  useEffect(() => {
    if (until <= Date.now()) return
    const timer = window.setTimeout(() => setUntil(0), until - Date.now())
    return () => window.clearTimeout(timer)
  }, [until])
  if (until > Date.now()) return null
  function snooze() {
    setUntil(Date.now() + snoozeMs)
  }
  return (
    <aside
      aria-labelledby='site-update-heading'
      className='bg-card text-card-foreground fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 rounded-lg border p-4 shadow-md sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-sm'
    >
      <div role='status'>
        <h2 id='site-update-heading' className='text-sm font-semibold'>
          {t('Site updated')}
        </h2>
        <p className='text-muted-foreground mt-1 text-sm'>
          {t(
            'Refresh the page to use the latest version. Some features may be unavailable until you refresh.'
          )}
        </p>
      </div>
      <div className='mt-3 flex gap-2'>
        <Button size='sm' onClick={() => window.location.reload()}>
          {t('Refresh now')}
        </Button>
        <Button variant='ghost' size='sm' onClick={snooze}>
          {t('Remind me later')}
        </Button>
      </div>
    </aside>
  )
}
