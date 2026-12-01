import { Link } from '@tanstack/react-router'
import { ContactRound, Copy, Mail, Ticket, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useTranslation } from 'react-i18next'

import { TelegramIcon } from '@/components/icons/telegram-icon'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { IconBadge } from '@/components/ui/icon-badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  CONTACT_LABELS,
  contactHref,
  getPublicContacts,
  type ContactMethod,
} from '@/features/dashboard/lib/contact-methods'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { useStatus } from '@/hooks/use-status'
import { resolveSiteAssetUrl } from '@/lib/site-assets'

import { PanelWrapper } from '../ui/panel-wrapper'

const contactIcons = {
  telegram_group: TelegramIcon,
  telegram_personal: TelegramIcon,
  email: Mail,
  ticket: Ticket,
  legacy_primary: ContactRound,
  legacy_secondary: ContactRound,
}

function ContactCode(props: { image: string; href: string; title: string }) {
  const { t } = useTranslation()
  const code = props.image ? (
    <img
      src={props.image}
      alt={props.title}
      className='size-full object-contain'
    />
  ) : (
    <QRCodeSVG
      value={props.href}
      size={320}
      marginSize={4}
      className='size-full'
    />
  )
  return (
    <Dialog>
      <DialogTrigger
        aria-label={t('Enlarge contact image')}
        render={
          <Button
            variant='outline'
            className='mx-auto flex h-auto max-w-full cursor-zoom-in flex-col gap-2 rounded-sm border-0 bg-transparent p-0 shadow-none hover:bg-transparent'
          />
        }
      >
        <span className='block aspect-square w-52 max-w-full rounded-sm border bg-white p-1.5 sm:w-56'>
          {code}
        </span>
      </DialogTrigger>
      <DialogContent showCloseButton={false} className='rounded-md sm:max-w-md'>
        <div className='flex items-center justify-between gap-3'>
          <DialogTitle className='min-w-0 break-words'>
            {props.title}
          </DialogTitle>
          <DialogClose
            aria-label={t('Close')}
            render={<Button size='icon-sm' variant='ghost' />}
          >
            <X aria-hidden='true' />
          </DialogClose>
        </div>
        <div className='mx-auto aspect-square w-full max-w-[min(24rem,65dvh)] rounded-sm bg-white p-2'>
          {code}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function contactTitle(method: ContactMethod, language: string) {
  return language.toLowerCase().startsWith('zh')
    ? method.title_zh || method.title
    : method.title || method.title_zh
}

function ContactCard(props: {
  method: ContactMethod
  labelledByTab?: boolean
}) {
  const { t, i18n } = useTranslation()
  const { copyToClipboard } = useCopyToClipboard()
  const method = props.method
  const chinese = (i18n.resolvedLanguage || i18n.language || '')
    .toLowerCase()
    .startsWith('zh')
  const customTitle = contactTitle(
    method,
    i18n.resolvedLanguage || i18n.language || ''
  )
  const caption = chinese
    ? method.caption_zh || method.caption
    : method.caption || method.caption_zh
  const title = customTitle || t(CONTACT_LABELS[method.kind])
  const href = contactHref(method)
  const email = href.startsWith('mailto:')
  const telegram =
    method.kind === 'telegram_group' || method.kind === 'telegram_personal'
  const ticket = method.kind === 'ticket'
  const image = resolveSiteAssetUrl(method.image)
  const hasCode = Boolean(image || (telegram && href))
  const address = email ? href.slice('mailto:'.length) : href
  const Icon = contactIcons[method.kind]
  let action = t('Open link')
  if (ticket) action = t('Open support tickets')
  if (email) action = t('Send email')
  if (method.kind === 'telegram_group') action = t('Join Telegram group')
  if (method.kind === 'telegram_personal') action = t('Message on Telegram')

  return (
    <article className='my-auto grid w-full min-w-0 justify-items-center gap-3 py-3 text-center'>
      {!props.labelledByTab && (
        <div className='flex max-w-full min-w-0 items-center justify-center gap-2'>
          <IconBadge size='sm' tone='info'>
            <Icon aria-hidden='true' />
          </IconBadge>
          <h3 className='min-w-0 text-sm font-semibold break-words'>{title}</h3>
        </div>
      )}
      <div className='grid w-full min-w-0 justify-items-center gap-3'>
        {hasCode && <ContactCode title={title} image={image} href={href} />}
        <div className='max-w-full min-w-0 space-y-2 empty:hidden'>
          {(email || (telegram && method.address)) && (
            <p dir='ltr' className='text-sm font-medium break-all'>
              {telegram ? method.address : address}
            </p>
          )}
          {caption && caption !== address && (
            <p className='text-muted-foreground text-xs leading-relaxed break-words whitespace-pre-line'>
              {caption}
            </p>
          )}
          {href && (
            <div className='flex flex-wrap items-center justify-center gap-2'>
              {ticket ? (
                <Link
                  to='/ticket'
                  className={buttonVariants({
                    size: 'sm',
                    variant: 'info',
                    className:
                      'h-auto min-h-8 rounded-sm py-1 whitespace-normal',
                  })}
                >
                  {action}
                </Link>
              ) : (
                <a
                  href={href}
                  target={/^https?:\/\//i.test(href) ? '_blank' : undefined}
                  rel={
                    /^https?:\/\//i.test(href)
                      ? 'noopener noreferrer'
                      : undefined
                  }
                  className={buttonVariants({
                    size: 'sm',
                    variant: 'info',
                    className:
                      'h-auto min-h-8 max-w-full rounded-sm py-1 whitespace-normal',
                  })}
                >
                  {action}
                </a>
              )}
              {!ticket && (
                <Button
                  size='sm'
                  variant='ghost'
                  className='h-auto min-h-8 max-w-full rounded-sm py-1 text-start whitespace-normal'
                  onClick={() => copyToClipboard(address)}
                >
                  <Copy aria-hidden='true' />
                  {email ? t('Copy email') : t('Copy link')}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

export function ContactPanel() {
  const { t, i18n } = useTranslation()
  const { status, loading } = useStatus()
  const contacts = getPublicContacts(status).slice(0, 2)
  if (!contacts.length) return null
  return (
    <PanelWrapper
      title={
        <span className='flex items-center gap-2'>
          <IconBadge tone='info' size='sm'>
            <ContactRound />
          </IconBadge>
          {t('Contact Panel')}
        </span>
      }
      description={t('Platform contact information')}
      loading={loading}
      className='flex flex-col lg:h-[490px]'
      contentClassName='flex min-h-0 flex-1 flex-col p-4 sm:p-4 lg:overflow-y-auto [scrollbar-width:thin]'
    >
      {contacts.length === 1 ? (
        <ContactCard method={contacts[0]} />
      ) : (
        <Tabs
          key={contacts.map((m) => m.kind).join('-')}
          defaultValue={contacts[0].kind}
          className='flex-1'
        >
          <TabsList
            aria-label={t('Contact Panel')}
            className='grid w-full grid-cols-2 rounded-sm'
          >
            {contacts.map((m) => {
              const Icon = contactIcons[m.kind]
              return (
                <TabsTrigger
                  key={m.kind}
                  value={m.kind}
                  className='min-w-0 rounded-sm'
                >
                  <Icon aria-hidden='true' className='size-4' />
                  <span className='truncate'>
                    {contactTitle(m, i18n.language) ||
                      t(CONTACT_LABELS[m.kind])}
                  </span>
                </TabsTrigger>
              )
            })}
          </TabsList>
          {contacts.map((m) => (
            <TabsContent
              key={m.kind}
              value={m.kind}
              className='flex flex-col data-[hidden]:hidden [&[hidden]]:hidden'
            >
              <ContactCard method={m} labelledByTab />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </PanelWrapper>
  )
}
