import { Mail } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { TelegramIcon } from '@/components/icons/telegram-icon'
import { PublicLayout } from '@/components/layout/components/public-layout'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  CONTACT_LABELS,
  contactHref,
  getContactDraft,
} from '@/features/dashboard/lib/contact-methods'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'

function getContactDisplayAddress(address: string, href: string) {
  if (href.startsWith('mailto:')) return address || href.slice('mailto:'.length)
  const telegramUsername = href.match(
    /^https:\/\/t\.me\/([a-z][a-z0-9_]{3,31})$/i
  )?.[1]
  return telegramUsername ? `@${telegramUsername}` : address || href
}

export function RegionRestricted(props: { returnTo: string }) {
  const { t, i18n } = useTranslation()
  const { status } = useStatus()
  const { systemName } = useSystemConfig()
  const [contactOpen, setContactOpen] = useState(false)
  const chinese = (i18n.resolvedLanguage || i18n.language || '').startsWith(
    'zh'
  )
  const siteName = systemName || 'New API'
  const contactItems = getContactDraft(status ?? {})
    .flatMap((method) => {
      if (!method.enabled) return []
      const href = contactHref(method)
      const supportedMethod =
        method.kind === 'email' ||
        method.kind === 'telegram_group' ||
        (method.kind.startsWith('legacy_') && href.startsWith('mailto:'))
      if (!supportedMethod || !href) return []
      return [
        {
          key: href.startsWith('mailto:') ? 'email' : 'telegram_group',
          title:
            (chinese
              ? method.title_zh || method.title
              : method.title || method.title_zh) ||
            t(CONTACT_LABELS[method.kind]),
          caption: chinese
            ? method.caption_zh || method.caption
            : method.caption || method.caption_zh,
          address: method.address || href.replace(/^mailto:/, ''),
          displayAddress: getContactDisplayAddress(method.address, href),
          href,
        },
      ]
    })
    .slice(0, 2)
  if (
    status?.contact_methods == null &&
    contactItems.length < 2 &&
    status?.telegram_group_enabled &&
    typeof status.telegram_group_url === 'string'
  ) {
    const address = status.telegram_group_url
    const href = contactHref({
      kind: 'telegram_group',
      enabled: true,
      address,
      image: '',
      title: '',
      title_zh: '',
      caption: '',
      caption_zh: '',
    })
    if (href) {
      contactItems.push({
        key: 'telegram_group',
        title: t(CONTACT_LABELS.telegram_group),
        caption: '',
        address,
        displayAddress: getContactDisplayAddress(address, href),
        href,
      })
    }
  }
  const hasContact = contactItems.length > 0
  const openPreviousPage = () => {
    if (window.history.length > 1) {
      window.history.back()
      return
    }
    window.location.assign(props.returnTo)
  }

  return (
    <PublicLayout
      showMainContainer={false}
      headerProps={{
        showLanguageSwitcher: true,
        showNavigation: false,
        showThemeSwitch: true,
        showAuthButtons: false,
        showNotifications: false,
      }}
    >
      <main className='grid min-h-svh items-center px-6 pt-24 pb-12 sm:px-8 sm:pt-28'>
        <section
          aria-labelledby='region-notice-title'
          className='mx-auto flex w-full max-w-[520px] flex-col items-center text-center'
        >
          <h1
            id='region-notice-title'
            className='text-foreground text-xl leading-snug font-semibold tracking-tight wrap-anywhere sm:text-2xl'
          >
            {t('{{siteName}} is unavailable in your region.', {
              siteName,
            })}
          </h1>
          <div className='mt-6 flex flex-wrap items-center justify-center gap-2.5'>
            <Button
              variant='outline'
              className='border-border/70 bg-muted/30 text-muted-foreground hover:bg-muted hover:text-foreground h-9 min-w-24 rounded-md px-4'
              onClick={() => setContactOpen(true)}
            >
              {t('Support team')}
            </Button>
            <Button
              variant='outline'
              className='border-border/70 bg-muted/30 text-muted-foreground hover:bg-muted hover:text-foreground h-9 min-w-24 rounded-md px-4'
              onClick={openPreviousPage}
            >
              {t('Back')}
            </Button>
          </div>
        </section>
      </main>

      <Dialog open={contactOpen} onOpenChange={setContactOpen}>
        <DialogContent className='rounded-md [&_button]:cursor-pointer'>
          <DialogHeader>
            <DialogTitle>{t('Support team')}</DialogTitle>
            <DialogDescription>
              {t(
                'Use one of the configured contact methods and include the page URL if you need a region check.'
              )}
            </DialogDescription>
          </DialogHeader>
          {hasContact ? (
            <div className='grid gap-3'>
              {contactItems.map((item) => (
                <div
                  key={item.key}
                  className='flex min-w-0 items-start gap-3 rounded-md border p-4'
                >
                  <div className='bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-md'>
                    {item.key === 'email' ? (
                      <Mail className='size-4' aria-hidden />
                    ) : (
                      <TelegramIcon className='size-4' />
                    )}
                  </div>
                  <div className='min-w-0 flex-1'>
                    <div className='text-muted-foreground text-xs'>
                      {item.title}
                    </div>
                    <div className='mt-1 flex min-w-0 items-center gap-1'>
                      <a
                        href={item.href}
                        target={
                          item.key === 'telegram_group' ? '_blank' : undefined
                        }
                        rel={
                          item.key === 'telegram_group'
                            ? 'noopener noreferrer'
                            : undefined
                        }
                        className='text-foreground decoration-border hover:decoration-foreground min-w-0 text-sm font-medium break-all underline underline-offset-4'
                      >
                        {item.displayAddress}
                      </a>
                      {item.key === 'telegram_group' && (
                        <CopyButton
                          value={item.displayAddress}
                          aria-label={t('Copy to clipboard')}
                          tooltip={t('Copy to clipboard')}
                          successTooltip={t('Copied!')}
                          className='size-7 rounded-sm'
                          iconClassName='size-3.5'
                        />
                      )}
                    </div>
                    {item.caption && (
                      <p className='text-muted-foreground mt-1 text-xs whitespace-pre-line'>
                        {item.caption}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className='text-muted-foreground rounded-md border p-4 text-sm leading-6'>
              {t(
                'Contact details are not available yet. Please try again later.'
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PublicLayout>
  )
}
