import {
  ArrowLeft01Icon,
  ArrowUpRight01Icon,
  Database01Icon,
  Moon01Icon,
  Refresh01Icon,
  Router02Icon,
  SecurityCheckIcon,
  Sun03Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

type PreviewTheme = 'light' | 'dark'
type AccessLayout = 'map' | 'notice' | 'ledger'

const layouts: AccessLayout[] = ['map', 'notice', 'ledger']
const languages = [
  { value: 'zh', label: '简体中文' },
  { value: 'en', label: 'English' },
]

const noticeItems = [
  {
    title: 'Regional access is restricted',
    description: 'The restriction applies only to your current region.',
    icon: Router02Icon,
  },
  {
    title: 'Account status',
    description:
      'Your account status is unaffected by the regional access restriction.',
    icon: SecurityCheckIcon,
  },
  {
    title: 'Balance and existing data',
    description: 'Your balance and existing data remain unchanged.',
    icon: Database01Icon,
  },
] as const

function getNoticeItemClass(
  style: 'lines' | 'tiles' | 'ledger',
  dark: boolean
) {
  if (style === 'tiles') {
    return dark
      ? 'flex min-w-0 flex-col gap-4 rounded-md border border-[#34445a] bg-[#142033]/85 p-4'
      : 'bg-card flex min-w-0 flex-col gap-4 rounded-md border p-4'
  }

  if (style === 'ledger') {
    return 'grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-[#ddd9d0] py-4 last:border-b-0 dark:border-[#354152]'
  }

  return 'flex items-start gap-4 border-b border-[#ddd9d0] py-4 last:border-b-0 dark:border-[#354152]'
}

function getLayoutButtonClass(active: boolean, dark: boolean) {
  if (!active) return 'text-muted-foreground h-8 min-w-8 rounded-sm px-2'
  return dark
    ? 'h-8 min-w-8 rounded-sm bg-[#d84b3b]/15 px-2 text-[#ef9484]'
    : 'h-8 min-w-8 rounded-sm bg-[#d84b3b]/10 px-2 text-[#c94d3e]'
}

function getCanvasClass(dark: boolean) {
  if (dark) {
    return 'flex flex-1 items-center bg-[radial-gradient(ellipse_at_12%_0%,rgba(41,103,137,0.22),transparent_45%),radial-gradient(ellipse_at_90%_35%,rgba(82,66,152,0.16),transparent_42%),linear-gradient(155deg,#101d2c_0%,#0d1523_56%,#0a111e_100%)] px-4 py-10 sm:px-8 sm:py-14'
  }
  return 'bg-background/60 flex flex-1 items-center bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-size-[40px_40px] px-4 py-10 bg-blend-soft-light sm:px-8 sm:py-14'
}

function getAccessHeadingClass(dark: boolean, compact: boolean) {
  if (compact && dark) {
    return 'max-w-[42rem] text-[clamp(1.8rem,3vw,2.5rem)] leading-[1.2] font-semibold tracking-[-0.035em] text-balance text-[#f1f4fa]'
  }
  if (compact) {
    return 'text-foreground max-w-[42rem] text-[clamp(1.8rem,3vw,2.5rem)] leading-[1.2] font-semibold tracking-[-0.035em] text-balance'
  }
  if (dark) {
    return 'max-w-[42rem] text-[clamp(2rem,3.8vw,3rem)] leading-[1.22] font-semibold tracking-[-0.035em] text-balance text-[#f1f4fa]'
  }
  return 'text-foreground max-w-[42rem] text-[clamp(2rem,3.8vw,3rem)] leading-[1.22] font-semibold tracking-[-0.035em] text-balance'
}

function readLayout(): AccessLayout {
  const value = new URLSearchParams(window.location.search).get('layout')
  return layouts.includes(value as AccessLayout)
    ? (value as AccessLayout)
    : 'map'
}

function updateQuery(key: string, value: string) {
  const url = new URL(window.location.href)
  url.searchParams.set(key, value)
  window.history.replaceState(null, '', url)
}

export function RegionBlockedSketch() {
  const { t, i18n } = useTranslation()
  const [theme, setTheme] = useState<PreviewTheme>(() =>
    new URLSearchParams(window.location.search).get('theme') === 'dark'
      ? 'dark'
      : 'light'
  )
  const [layout, setLayout] = useState<AccessLayout>(readLayout)
  const [contactOpen, setContactOpen] = useState(false)
  const language = i18n.language.startsWith('zh') ? 'zh' : 'en'
  const dark = theme === 'dark'

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en'
    return () => document.documentElement.classList.remove('dark')
  }, [dark, language])

  const languageSelect = (
    <Select
      items={languages}
      value={language}
      onValueChange={(value) => {
        if (value !== 'en' && value !== 'zh') return
        localStorage.setItem('i18nextLng', value)
        void i18n.changeLanguage(value)
      }}
    >
      <SelectTrigger
        aria-label={t('Language')}
        className='h-8 w-24 rounded-sm sm:w-32'
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {languages.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  function changeLayout(next: AccessLayout) {
    setLayout(next)
    updateQuery('layout', next)
  }

  return (
    <div className='bg-background text-foreground flex min-h-svh flex-col'>
      <header
        className={
          dark
            ? 'border-b border-[#26364a] bg-[#0d1725]/85 text-[#eef3fa]'
            : 'bg-background/90 border-b'
        }
      >
        <div className='mx-auto flex min-h-14 max-w-7xl items-center gap-2 px-4 py-2 sm:gap-4 sm:px-8'>
          <div className='flex shrink-0 items-center gap-2.5'>
            <span aria-hidden className='h-5 w-[3px] bg-[#d84b3b]' />
            <strong className='text-sm tracking-tight'>New API</strong>
          </div>
          <nav
            aria-label={t('Preview')}
            className='ml-auto flex items-center gap-1 sm:gap-1.5'
          >
            {layouts.map((value, index) => (
              <Button
                key={value}
                type='button'
                variant='ghost'
                size='sm'
                aria-label={t('Preview design {{number}}', {
                  number: index + 1,
                })}
                aria-pressed={layout === value}
                className={getLayoutButtonClass(layout === value, dark)}
                onClick={() => changeLayout(value)}
              >
                0{index + 1}
              </Button>
            ))}
          </nav>
          {languageSelect}
        </div>
      </header>

      <main className={getCanvasClass(dark)}>
        <div
          data-testid='access-layout'
          data-layout={layout}
          className='w-full'
        >
          {layout === 'map' && (
            <MapLayout dark={dark} onContact={() => setContactOpen(true)} />
          )}
          {layout === 'notice' && (
            <NoticeLayout dark={dark} onContact={() => setContactOpen(true)} />
          )}
          {layout === 'ledger' && (
            <LedgerLayout dark={dark} onContact={() => setContactOpen(true)} />
          )}
        </div>
      </main>

      <footer
        className={
          dark
            ? 'border-t border-[#202c3d] bg-[#0a111e] text-[#8392a5]'
            : 'bg-background text-muted-foreground border-t'
        }
      >
        <div className='mx-auto flex min-h-12 max-w-7xl items-center justify-between gap-3 px-4 py-2 text-xs sm:px-8'>
          <span>© {new Date().getFullYear()} New API</span>
          <span className='hidden sm:inline'>{t('Preview')}</span>
          <div role='group' aria-label={t('Theme')} className='flex gap-1'>
            {(['light', 'dark'] as const).map((value) => (
              <Button
                key={value}
                type='button'
                size='sm'
                variant={theme === value ? 'secondary' : 'ghost'}
                className='h-8 rounded-sm px-2.5'
                aria-pressed={theme === value}
                onClick={() => {
                  setTheme(value)
                  updateQuery('theme', value)
                }}
              >
                <HugeiconsIcon
                  icon={value === 'light' ? Sun03Icon : Moon01Icon}
                  aria-hidden='true'
                />
                {value === 'light' ? t('Light') : t('Dark')}
              </Button>
            ))}
          </div>
        </div>
      </footer>

      <Dialog open={contactOpen} onOpenChange={setContactOpen}>
        <DialogContent
          className={
            dark
              ? 'rounded-lg border-[#304158] bg-[#101a2a] text-[#edf3fc]'
              : 'rounded-lg'
          }
        >
          <DialogHeader>
            <DialogTitle>{t('Contact support')}</DialogTitle>
            <DialogDescription>
              {t('Preview')} · {t('Not configured')}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AccessHeading(props: {
  dark: boolean
  showCode?: boolean
  compact?: boolean
}) {
  const { t } = useTranslation()

  return (
    <div className='min-w-0'>
      <div className='mb-4 flex flex-wrap items-center gap-2'>
        <span
          aria-hidden
          className={
            props.dark ? 'size-1.5 bg-[#df5948]' : 'size-1.5 bg-[#df5948]'
          }
        />
        <span
          className={
            props.dark
              ? 'text-[11px] font-semibold tracking-[0.14em] text-[#e28a7e] uppercase'
              : 'text-[11px] font-semibold tracking-[0.14em] text-[#c94d3e] uppercase'
          }
        >
          {t('Access notice')}
        </span>
        {props.showCode !== false && (
          <Badge
            variant='outline'
            className={
              props.dark
                ? 'rounded-sm border-[#46566a] bg-transparent px-1.5 py-0 font-mono text-[10px] text-[#bdc8d7]'
                : 'text-muted-foreground rounded-sm px-1.5 py-0 font-mono text-[10px]'
            }
          >
            HTTP 403
          </Badge>
        )}
      </div>
      <h1 className={getAccessHeadingClass(props.dark, props.compact ?? false)}>
        {t('Access to {{siteName}} is not available in this region', {
          siteName: 'New API',
        })}
      </h1>
      <p
        className={
          props.dark
            ? 'mt-4 max-w-[40rem] text-sm leading-7 text-[#bbc7d6]'
            : 'text-muted-foreground mt-4 max-w-[40rem] text-sm leading-7'
        }
      >
        {t(
          'Sorry, access to this platform is not available in your current region. The regional access restriction does not affect your account status, balance, or existing data.'
        )}
      </p>
    </div>
  )
}

function NoticeRows(props: {
  dark: boolean
  style: 'lines' | 'tiles' | 'ledger'
}) {
  const { t } = useTranslation()

  return (
    <div
      data-testid='region-notice-list'
      className={props.style === 'tiles' ? 'grid gap-3 md:grid-cols-3' : 'grid'}
    >
      {noticeItems.map((item, index) => (
        <article
          key={item.title}
          className={getNoticeItemClass(props.style, props.dark)}
        >
          {props.style === 'ledger' ? (
            <span className='text-muted-foreground font-mono text-xs'>
              0{index + 1}
            </span>
          ) : (
            <span
              aria-hidden
              className={
                props.dark
                  ? 'flex size-8 shrink-0 items-center justify-center rounded-sm bg-[#24364a] text-[11px] font-semibold text-[#c9eaff]'
                  : 'bg-muted text-primary flex size-8 shrink-0 items-center justify-center rounded-sm text-[11px] font-semibold'
              }
            >
              0{index + 1}
            </span>
          )}
          <div className='flex min-w-0 flex-1 items-start gap-3'>
            <div className='min-w-0 flex-1'>
              <h2
                className={
                  props.dark
                    ? 'text-[13px] leading-5 font-semibold text-[#eef3fa]'
                    : 'text-foreground text-[13px] leading-5 font-semibold'
                }
              >
                {t(item.title)}
              </h2>
              <p
                className={
                  props.dark
                    ? 'mt-1 text-xs leading-5 text-[#afbdce]'
                    : 'text-muted-foreground mt-1 text-xs leading-5'
                }
              >
                {t(item.description)}
              </p>
            </div>
          </div>
          <HugeiconsIcon
            icon={item.icon}
            data-testid='region-notice-icon'
            className={
              props.dark
                ? 'mt-1 size-5 shrink-0 text-[#b2665d]'
                : 'mt-1 size-5 shrink-0 text-[#cf5a4b]'
            }
            strokeWidth={1.6}
            aria-hidden='true'
          />
        </article>
      ))}
    </div>
  )
}

function getPrimaryActionClass(
  tone: 'coral' | 'teal' | 'ochre',
  dark: boolean
) {
  if (tone === 'teal') {
    return dark
      ? 'h-10 rounded-sm bg-[#29b7a0] px-4 font-medium text-[#071814] hover:bg-[#48cab4]'
      : 'h-10 rounded-sm bg-[#167b6c] px-4 text-white hover:bg-[#126a5d]'
  }
  if (tone === 'ochre') {
    return dark
      ? 'h-10 rounded-sm bg-[#c38b40] px-4 font-medium text-[#21180d] hover:bg-[#d39b4e]'
      : 'h-10 rounded-sm bg-[#a66525] px-4 text-white hover:bg-[#8d531d]'
  }
  return 'h-10 rounded-sm bg-[#d84b3b] px-4 text-white hover:bg-[#c84335]'
}

function Actions(props: {
  dark: boolean
  onContact: () => void
  tone?: 'coral' | 'teal' | 'ochre'
}) {
  const { t } = useTranslation()
  const tone = props.tone ?? 'coral'

  return (
    <div className='flex flex-wrap items-center gap-2.5'>
      <Button
        type='button'
        className={getPrimaryActionClass(tone, props.dark)}
        onClick={props.onContact}
      >
        {t('Contact support')}
        <HugeiconsIcon
          icon={ArrowUpRight01Icon}
          data-icon='inline-end'
          aria-hidden='true'
        />
      </Button>
      <Button
        type='button'
        variant='outline'
        className={
          props.dark
            ? 'h-10 rounded-sm border-[#526075] bg-transparent px-4 text-[#e5ebf3] hover:bg-[#1b293c]'
            : 'h-10 rounded-sm px-4'
        }
        onClick={() => window.history.back()}
      >
        <HugeiconsIcon
          icon={ArrowLeft01Icon}
          data-icon='inline-start'
          aria-hidden='true'
        />
        {t('Return to previous page')}
      </Button>
      <Button
        type='button'
        variant='ghost'
        className={
          props.dark
            ? 'h-10 rounded-sm px-3 text-[#bdc8d7] hover:bg-[#192638]'
            : 'text-muted-foreground h-10 rounded-sm px-3'
        }
        onClick={() => window.location.reload()}
      >
        <HugeiconsIcon
          icon={Refresh01Icon}
          data-icon='inline-start'
          aria-hidden='true'
        />
        {t('Check again')}
      </Button>
    </div>
  )
}

function MapLayout(props: { dark: boolean; onContact: () => void }) {
  const { t } = useTranslation()

  return (
    <section
      aria-label={t('Access notice')}
      data-layout='map'
      className='mx-auto grid w-full max-w-6xl items-center gap-8 lg:grid-cols-[minmax(20rem,0.9fr)_minmax(0,1.1fr)] lg:gap-14'
    >
      <MapIllustration dark={props.dark} />
      <div className='min-w-0'>
        <AccessHeading dark={props.dark} compact />
        <div className='mt-5'>
          <NoticeRows dark={props.dark} style='lines' />
        </div>
        <div className='mt-6 border-t border-[#ddd9d0] pt-5 dark:border-[#354152]'>
          <Actions dark={props.dark} onContact={props.onContact} />
        </div>
      </div>
    </section>
  )
}

function NoticeLayout(props: { dark: boolean; onContact: () => void }) {
  const { t } = useTranslation()

  return (
    <section
      aria-label={t('Access notice')}
      data-layout='notice'
      className='mx-auto w-full max-w-6xl'
    >
      <div
        className={
          props.dark
            ? 'rounded-md border border-[#324157] bg-[#111b2b]/90 p-6 shadow-[0_24px_70px_-45px_rgba(70,130,180,0.5)] sm:p-10 lg:p-12'
            : 'bg-card rounded-md border p-6 shadow-[0_24px_70px_-52px_rgba(25,35,50,0.45)] sm:p-10 lg:p-12'
        }
      >
        <div className='flex flex-wrap items-start justify-between gap-8'>
          <AccessHeading dark={props.dark} showCode={false} />
          <div
            className={
              props.dark
                ? 'border-l-2 border-[#df5948] pl-4 text-[#c3cddd]'
                : 'text-muted-foreground border-l-2 border-[#df5948] pl-4'
            }
          >
            <p className='font-mono text-[10px] tracking-[0.18em] uppercase'>
              {t('HTTP response')}
            </p>
            <p className='mt-1 font-mono text-2xl font-semibold'>403</p>
          </div>
        </div>
        <div className='mt-8 border-y border-[#ddd9d0] py-5 lg:mt-10 dark:border-[#354152]'>
          <p
            className={
              props.dark
                ? 'mb-4 text-xs font-medium tracking-wide text-[#c6d1df]'
                : 'text-muted-foreground mb-4 text-xs font-medium tracking-wide'
            }
          >
            {t('Access notice')}
          </p>
          <NoticeRows dark={props.dark} style='tiles' />
        </div>
        <div className='mt-6'>
          <Actions dark={props.dark} onContact={props.onContact} />
        </div>
      </div>
    </section>
  )
}

function LedgerLayout(props: { dark: boolean; onContact: () => void }) {
  const { t } = useTranslation()

  return (
    <section
      aria-label={t('Access notice')}
      data-layout='ledger'
      className={
        props.dark
          ? 'mx-auto grid w-full max-w-6xl overflow-hidden rounded-md border border-[#304056] bg-[#111b2b]/90 shadow-[0_24px_70px_-45px_rgba(70,130,180,0.5)] md:grid-cols-[15rem_minmax(0,1fr)]'
          : 'bg-card mx-auto grid w-full max-w-6xl overflow-hidden rounded-md border shadow-[0_24px_70px_-52px_rgba(25,35,50,0.45)] md:grid-cols-[15rem_minmax(0,1fr)]'
      }
    >
      <aside
        className={
          props.dark
            ? 'flex items-center gap-4 border-b border-[#304056] bg-[#172437] px-6 py-5 md:flex-col md:items-start md:justify-between md:border-r md:border-b-0 md:px-8 md:py-9'
            : 'bg-muted/40 flex items-center gap-4 border-b px-6 py-5 md:flex-col md:items-start md:justify-between md:border-r md:border-b-0 md:px-8 md:py-9'
        }
      >
        <HugeiconsIcon
          icon={SecurityCheckIcon}
          className={
            props.dark ? 'size-10 text-[#e06b59]' : 'size-10 text-[#d84b3b]'
          }
          strokeWidth={1.45}
          aria-hidden='true'
        />
        <div>
          <p
            className={
              props.dark
                ? 'text-[10px] tracking-[0.18em] text-[#adbdcf] uppercase'
                : 'text-muted-foreground text-[10px] tracking-[0.18em] uppercase'
            }
          >
            {t('HTTP response')}
          </p>
          <p
            className={
              props.dark
                ? 'mt-1 font-mono text-4xl font-semibold tracking-tight text-[#f2f4f8]'
                : 'text-foreground mt-1 font-mono text-4xl font-semibold tracking-tight'
            }
          >
            403
          </p>
          <p
            className={
              props.dark
                ? 'mt-2 text-xs text-[#c45446]'
                : 'mt-2 text-xs font-medium text-[#c94d3e]'
            }
          >
            {t('Regional access is restricted')}
          </p>
        </div>
      </aside>
      <div className='min-w-0 px-6 py-7 sm:px-9 sm:py-9 lg:px-12 lg:py-11'>
        <AccessHeading dark={props.dark} showCode={false} />
        <div className='mt-5 border-t border-[#ddd9d0] dark:border-[#354152]'>
          <NoticeRows dark={props.dark} style='ledger' />
        </div>
        <div className='mt-5'>
          <Actions dark={props.dark} onContact={props.onContact} />
        </div>
      </div>
    </section>
  )
}

function MapIllustration(props: { dark: boolean }) {
  const stroke = props.dark ? '#ba8984' : '#d8aaa5'
  const accent = props.dark ? '#e67867' : '#d84b3b'
  const fill = props.dark ? '#172335' : '#fffdfb'

  return (
    <div
      aria-hidden='true'
      data-testid='route-map-illustration'
      className='mx-auto w-full max-w-[29rem] px-2 sm:px-5 lg:px-0'
    >
      <svg viewBox='0 0 420 350' className='h-auto w-full'>
        <ellipse
          cx='205'
          cy='310'
          rx='142'
          ry='12'
          fill={props.dark ? '#07101b' : '#e5e7e6'}
          opacity='0.55'
        />
        <path
          d='M36 119 147 84l104 34 120-36v166l-120 38-104-35-111 35Z'
          fill={fill}
        />
        <path
          d='m36 119 111-35v167L36 286Z'
          fill={props.dark ? '#1a293b' : '#fff'}
          stroke={stroke}
          strokeWidth='1.2'
        />
        <path
          d='m147 84 104 34v168l-104-35Z'
          fill={props.dark ? '#1b2b3d' : '#fdfaf8'}
          stroke={stroke}
          strokeWidth='1.2'
        />
        <path
          d='m251 118 120-36v166l-120 38Z'
          fill={props.dark ? '#182638' : '#fff'}
          stroke={stroke}
          strokeWidth='1.2'
        />
        <path
          d='m36 169 111-34 104 34 120-37M36 222l111-35 104 35 120-37'
          fill='none'
          stroke={stroke}
          strokeWidth='1'
          opacity='.75'
        />
        <path
          d='M73 107v168m112-211v207m120-178v201'
          fill='none'
          stroke={stroke}
          strokeWidth='1'
          opacity='.62'
        />
        <path
          d='M72 241c34-14 51-19 72-26 20-7 25-15 25-35v-12l52 15'
          fill='none'
          stroke={accent}
          strokeWidth='2.2'
          strokeLinecap='round'
          strokeDasharray='4 7'
        />
        <circle
          cx='73'
          cy='241'
          r='5'
          fill={fill}
          stroke={accent}
          strokeWidth='2'
        />
        <path
          d='M220 185v35'
          stroke={accent}
          strokeWidth='3'
          strokeLinecap='round'
        />
        <path
          d='M256 35c-24 0-43 19-43 43 0 29 43 71 43 71s43-42 43-71c0-24-19-43-43-43Z'
          fill={fill}
          stroke={accent}
          strokeWidth='1.7'
        />
        <path
          d='M246 82v-9a10 10 0 0 1 20 0v9m-23 0h26a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3h-26a3 3 0 0 1-3-3V85a3 3 0 0 1 3-3Z'
          fill='none'
          stroke={accent}
          strokeWidth='1.8'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
        <circle cx='256' cy='92' r='1.8' fill={accent} />
        <path
          d='M256 94v5'
          stroke={accent}
          strokeWidth='1.6'
          strokeLinecap='round'
        />
        <path
          d='M59 44h10m-5-5v10M354 282h10m-5-5v10'
          stroke={stroke}
          strokeWidth='1.2'
          opacity='.7'
        />
      </svg>
    </div>
  )
}
