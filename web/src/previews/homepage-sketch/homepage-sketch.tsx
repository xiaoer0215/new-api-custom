import {
  ArrowRight01Icon,
  CheckmarkCircle01Icon,
  Copy01Icon,
  Menu01Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useState } from 'react'

import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'

const serviceRows = ['核心服务', '账户中心', '网络连接', '用户入口']

const chartBars = [
  { id: 'bar-01', height: 42, tone: 'base' },
  { id: 'bar-02', height: 51, tone: 'base' },
  { id: 'bar-03', height: 48, tone: 'base' },
  { id: 'bar-04', height: 63, tone: 'base' },
  { id: 'bar-05', height: 69, tone: 'mint' },
  { id: 'bar-06', height: 57, tone: 'base' },
  { id: 'bar-07', height: 72, tone: 'base' },
  { id: 'bar-08', height: 64, tone: 'base' },
  { id: 'bar-09', height: 76, tone: 'accent' },
  { id: 'bar-10', height: 69, tone: 'base' },
  { id: 'bar-11', height: 83, tone: 'base' },
  { id: 'bar-12', height: 75, tone: 'mint' },
  { id: 'bar-13', height: 67, tone: 'base' },
  { id: 'bar-14', height: 86, tone: 'base' },
  { id: 'bar-15', height: 72, tone: 'base' },
  { id: 'bar-16', height: 81, tone: 'accent' },
  { id: 'bar-17', height: 65, tone: 'base' },
  { id: 'bar-18', height: 74, tone: 'base' },
  { id: 'bar-19', height: 85, tone: 'mint' },
  { id: 'bar-20', height: 68, tone: 'base' },
  { id: 'bar-21', height: 78, tone: 'base' },
  { id: 'bar-22', height: 61, tone: 'base' },
  { id: 'bar-23', height: 80, tone: 'base' },
  { id: 'bar-24', height: 72, tone: 'accent' },
  { id: 'bar-25', height: 89, tone: 'mint' },
  { id: 'bar-26', height: 75, tone: 'base' },
  { id: 'bar-27', height: 82, tone: 'base' },
  { id: 'bar-28', height: 66, tone: 'base' },
  { id: 'bar-29', height: 79, tone: 'base' },
  { id: 'bar-30', height: 87, tone: 'mint' },
  { id: 'bar-31', height: 73, tone: 'base' },
  { id: 'bar-32', height: 84, tone: 'base' },
] as const

const chartToneClasses = {
  accent: 'bg-[#ff9277]',
  base: 'bg-[#426c52]',
  mint: 'bg-[#70a57d]',
} as const

const infoRows = [
  {
    number: '01',
    title: '服务状态清晰',
    description: '查看当前运行状态与近期服务信息。',
  },
  {
    number: '02',
    title: '账户入口集中',
    description: '常用账户入口集中呈现，管理与查找更直接。',
  },
  {
    number: '03',
    title: '支持信息易找',
    description: '服务指南与支持渠道清晰可见，需要时快速找到。',
  },
]

export function HomepageSketch() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [legalTitle, setLegalTitle] = useState('用户协议')
  const [legalOpen, setLegalOpen] = useState(false)

  const showLegalPreview = (title: string) => {
    setLegalTitle(title)
    setLegalOpen(true)
  }

  return (
    <div className='min-h-svh bg-[#101613] text-[#f3f5f1]'>
      <header className='border-b border-white/[0.08] bg-[#101613]'>
        <nav
          aria-label='主导航'
          className='relative mx-auto flex min-h-[68px] w-[min(1180px,calc(100%-48px))] items-center gap-8 max-md:w-[calc(100%-32px)]'
        >
          <a
            aria-label='Něz Apǐ 首页'
            className='flex shrink-0 items-center gap-2.5 text-[15px] font-semibold'
            href='#home'
          >
            <span className='grid size-[30px] place-items-center rounded-md border border-[#d6ff65]/40 text-[15px] text-[#d6ff65]'>
              N
            </span>
            <span>Něz Apǐ</span>
          </a>
          <div
            className={`${menuOpen ? 'grid' : 'hidden'} absolute top-[67px] right-0 left-0 z-20 gap-1 border border-white/10 bg-[#101613] p-2 text-sm text-[#bbc5bd] shadow-xl md:static md:ml-auto md:flex md:items-center md:gap-7 md:border-0 md:bg-transparent md:p-0 md:text-xs md:shadow-none`}
            data-open={menuOpen}
            id='homepage-nav'
          >
            <a
              className='px-2 py-2 hover:text-[#d6ff65] md:p-0'
              href='#home'
              onClick={() => setMenuOpen(false)}
            >
              首页
            </a>
            <a
              className='px-2 py-2 hover:text-[#d6ff65] md:p-0'
              href='#status'
              onClick={() => setMenuOpen(false)}
            >
              服务状态
            </a>
            <a
              className='px-2 py-2 hover:text-[#d6ff65] md:p-0'
              href='#details'
              onClick={() => setMenuOpen(false)}
            >
              服务说明
            </a>
            <a
              className='px-2 py-2 hover:text-[#d6ff65] md:p-0'
              href='#contact'
              onClick={() => setMenuOpen(false)}
            >
              联系我们
            </a>
          </div>
          <div className='ml-auto flex shrink-0 items-center gap-2 md:ml-0'>
            <Button
              className='h-9 border-white/15 px-3 text-[#e9eee9] hover:bg-white/5 hover:text-white max-sm:hidden'
              render={<a href='https://ne.aineapi.com/zh-TW/login' />}
              variant='outline'
            >
              登录
            </Button>
            <Button
              className='h-9 bg-[#d6ff65] px-3.5 text-[#152018] hover:bg-[#e2ff8f]'
              render={<a href='https://ne.aineapi.com/zh-TW/sign-in' />}
            >
              创建账户 <HugeiconsIcon icon={ArrowRight01Icon} size={15} />
            </Button>
            <Button
              aria-controls='homepage-nav'
              aria-expanded={menuOpen}
              aria-label={menuOpen ? '关闭导航菜单' : '打开导航菜单'}
              className='size-9 border-white/15 text-white hover:bg-white/5 md:hidden'
              onClick={() => setMenuOpen((open) => !open)}
              size='icon'
              variant='outline'
            >
              <HugeiconsIcon icon={Menu01Icon} size={17} />
            </Button>
          </div>
        </nav>
      </header>

      <main>
        <section
          className='relative isolate overflow-hidden bg-[#101613]'
          id='home'
        >
          <div
            aria-hidden='true'
            className='pointer-events-none absolute inset-y-0 right-0 -z-10 w-[46%] border-l border-white/[0.055] bg-[linear-gradient(rgba(225,240,228,.035)_1px,transparent_1px),linear-gradient(90deg,rgba(225,240,228,.035)_1px,transparent_1px)] bg-[size:44px_44px] max-lg:w-full max-lg:border-0 max-lg:opacity-35'
          />
          <div className='mx-auto grid min-h-[610px] w-[min(1180px,calc(100%-48px))] grid-cols-[.88fr_1.12fr] items-center gap-14 py-16 max-lg:w-[min(760px,calc(100%-48px))] max-lg:grid-cols-1 max-lg:gap-10 max-lg:py-14 max-sm:w-[calc(100%-32px)] max-sm:gap-8 max-sm:py-11'>
            <div className='max-w-[520px]'>
              <div className='flex items-center gap-2.5 text-[10px] font-semibold tracking-[.14em] text-[#87dfba]'>
                <span className='size-1.5 rounded-[2px] bg-[#ff9277]' />
                NĚZ APǏ <span className='text-[#66756c]'>/</span> SERVICE
                GATEWAY
              </div>
              <h1 className='mt-6 text-[58px] leading-[1.15] font-semibold tracking-normal text-[#f4f6f2] max-sm:mt-4 max-sm:text-[42px]'>
                连接稳定，
                <br />
                <span className='text-[#d6ff65]'>服务始终在线。</span>
              </h1>
              <p className='mt-5 max-w-[430px] text-[14px] leading-7 text-[#a8b4ab] max-sm:text-[13px] max-sm:leading-6'>
                清晰掌握服务状态，轻松管理账户与连接信息。简洁的服务入口，让日常使用直接、可靠。
              </p>
              <div className='mt-7 flex flex-wrap gap-2.5'>
                <Button
                  className='h-10 bg-[#d6ff65] px-4 text-[#152018] hover:bg-[#e2ff8f]'
                  render={<a href='https://ne.aineapi.com/zh-TW/sign-in' />}
                >
                  立即开始 <HugeiconsIcon icon={ArrowRight01Icon} size={15} />
                </Button>
                <Button
                  className='h-10 border-white/15 px-4 text-white hover:bg-white/5'
                  render={<a href='#details' />}
                  variant='outline'
                >
                  了解服务
                </Button>
              </div>
              <div className='mt-8 flex max-w-[430px] items-center gap-3 rounded-md border border-white/10 bg-white/[0.035] px-3.5 py-3'>
                <span className='grid size-8 shrink-0 place-items-center rounded bg-[#7de0bd]/10 text-[#7de0bd]'>
                  <HugeiconsIcon icon={Copy01Icon} size={16} />
                </span>
                <div className='min-w-0 flex-1'>
                  <div className='text-[9px] font-medium tracking-[.12em] text-[#78877d]'>
                    服务地址
                  </div>
                  <div className='mt-1 truncate font-mono text-xs text-[#e2e9e3]'>
                    https://ne.aineapi.com/
                  </div>
                </div>
                <CopyButton
                  aria-label='复制服务地址'
                  className='size-8 border-white/15 text-[#a6e9c5] hover:bg-white/5'
                  size='icon'
                  value='https://ne.aineapi.com/'
                />
              </div>
              <div className='mt-8 grid max-w-[430px] grid-cols-3 border-t border-white/10 pt-5'>
                <div className='pr-3'>
                  <strong className='text-xl font-semibold'>99.9%</strong>
                  <span className='mt-1.5 block text-[9px] text-[#829087]'>
                    服务可用率
                  </span>
                </div>
                <div className='border-l border-white/10 px-4'>
                  <strong className='text-xl font-semibold'>&lt;1s</strong>
                  <span className='mt-1.5 block text-[9px] text-[#829087]'>
                    平均响应
                  </span>
                </div>
                <div className='border-l border-white/10 pl-4'>
                  <strong className='text-xl font-semibold'>24/7</strong>
                  <span className='mt-1.5 block text-[9px] text-[#829087]'>
                    全天候运行
                  </span>
                </div>
              </div>
              <div className='mt-2.5 text-[9px] text-[#66746b]'>
                数据为设计示意，非实时服务状态。
              </div>
            </div>

            <div
              className='relative flex min-h-[405px] items-center justify-end max-lg:justify-center max-sm:min-h-[340px]'
              id='status'
            >
              <Card className='w-full max-w-[540px] gap-0 border-white/10 bg-[#151e1a] py-0 text-white ring-0'>
                <CardHeader className='flex grid-cols-[1fr_auto] items-center gap-4 border-b border-white/10 px-5 py-4 max-sm:px-4'>
                  <div className='flex items-center gap-2.5'>
                    <span className='grid size-8 place-items-center rounded-md border border-[#7de0bd]/20 bg-[#7de0bd]/10 text-[#7de0bd]'>
                      <HugeiconsIcon icon={CheckmarkCircle01Icon} size={17} />
                    </span>
                    <div>
                      <CardTitle className='text-sm font-medium text-white'>
                        服务运行摘要
                      </CardTitle>
                      <p className='mt-1 text-[9px] text-[#839087]'>
                        系统状态一览
                      </p>
                    </div>
                  </div>
                  <Badge className='h-6 rounded-sm border border-[#7de0bd]/20 bg-[#7de0bd]/10 px-2 text-[9px] font-medium text-[#a9e8c8]'>
                    <span className='mr-1 size-1.5 rounded-full bg-[#7de0bd]' />
                    全部正常
                  </Badge>
                </CardHeader>
                <CardContent className='px-5 py-5 max-sm:px-4'>
                  <div className='flex items-end justify-between gap-4'>
                    <div>
                      <strong className='text-[34px] leading-none font-semibold'>
                        99.9%
                      </strong>
                      <p className='mt-2 text-[10px] text-[#8a978e]'>
                        近 30 日服务可用率
                      </p>
                    </div>
                    <span className='pb-1 text-[9px] text-[#7c897f]'>
                      过去 24 小时
                    </span>
                  </div>
                  <div
                    aria-label='服务状态示意图'
                    className='mt-5 flex h-[116px] items-end gap-1 border-b border-white/10 bg-[repeating-linear-gradient(to_bottom,transparent_0_28px,rgba(225,240,228,.07)_29px_30px)]'
                    role='img'
                  >
                    {chartBars.map((bar) => (
                      <span
                        aria-hidden='true'
                        className={`min-w-0 flex-1 rounded-t-[2px] ${chartToneClasses[bar.tone]}`}
                        key={bar.id}
                        style={{ height: `${bar.height}%` }}
                      />
                    ))}
                  </div>
                  <div className='mt-2 flex justify-between text-[8px] text-[#77857b]'>
                    <span>24 小时前</span>
                    <span>现在</span>
                  </div>
                  <Separator className='my-4 bg-white/10' />
                  <div className='grid grid-cols-2 gap-2'>
                    {serviceRows.map((label) => (
                      <div
                        className='flex min-h-10 items-center justify-between gap-2 rounded border border-white/[0.09] bg-white/[0.02] px-2.5'
                        key={label}
                      >
                        <span className='flex items-center gap-2 text-[9px] text-[#b8c4ba]'>
                          <i className='size-1.5 rounded-full bg-[#7de0bd]' />
                          {label}
                        </span>
                        <span className='text-[8px] text-[#8ed7aa]'>正常</span>
                      </div>
                    ))}
                  </div>
                  <div className='mt-4 flex items-center justify-between text-[8px] text-[#77857b]'>
                    <span>面板数据为设计示意</span>
                    <span className='flex gap-1.5'>
                      <Badge
                        variant='outline'
                        className='h-5 rounded-sm border-white/10 px-1.5 text-[8px] text-[#a3b0a6]'
                      >
                        GLOBAL
                      </Badge>
                      <Badge
                        variant='outline'
                        className='h-5 rounded-sm border-white/10 px-1.5 text-[8px] text-[#a3b0a6]'
                      >
                        24/7
                      </Badge>
                    </span>
                  </div>
                </CardContent>
              </Card>
              <div className='absolute -right-3 bottom-1 flex items-center gap-2 border border-[#d6ff65]/20 bg-[#19231d] px-3 py-2 text-[9px] text-[#d9e7d6] max-sm:right-0'>
                <span className='size-1.5 rounded-[2px] bg-[#ff9277]' />
                状态透明 · 一目了然
              </div>
            </div>
          </div>
        </section>

        <section
          className='border-y border-white/[0.08] bg-[#131b17]'
          aria-label='服务特点'
        >
          <div className='mx-auto flex min-h-[72px] w-[min(1180px,calc(100%-48px))] items-center justify-between gap-6 max-md:w-[calc(100%-32px)] max-sm:flex-col max-sm:items-start max-sm:justify-center max-sm:gap-3 max-sm:py-4'>
            <span className='text-[10px] font-medium text-[#a8b4aa]'>
              为日常服务连接而设计
            </span>
            <div className='flex flex-wrap gap-x-6 gap-y-2 text-[10px] text-[#d5ded5] max-sm:gap-x-4'>
              <span className='flex items-center gap-2'>
                <i className='size-1.5 rounded-[2px] bg-[#ff9277]' />
                稳定运行
              </span>
              <span className='flex items-center gap-2'>
                <i className='size-1.5 rounded-[2px] bg-[#7de0bd]' />
                安全传输
              </span>
              <span className='flex items-center gap-2'>
                <i className='size-1.5 rounded-[2px] bg-[#d6ff65]' />
                全天候服务
              </span>
              <span className='flex items-center gap-2'>
                <i className='size-1.5 rounded-[2px] bg-[#a9b8ab]' />
                信息清晰
              </span>
            </div>
          </div>
        </section>

        <section
          className='bg-[#f3f5f1] py-20 text-[#1b2520] max-md:py-14 max-sm:py-12'
          id='details'
        >
          <div className='mx-auto w-[min(1180px,calc(100%-48px))] max-md:w-[calc(100%-32px)]'>
            <div className='grid grid-cols-[.9fr_1.1fr] items-end gap-12 max-md:grid-cols-1 max-md:gap-4'>
              <div>
                <div className='text-[9px] font-semibold tracking-[.14em] text-[#d06b56]'>
                  DESIGNED FOR CLARITY
                </div>
                <h2 className='mt-3 text-[34px] leading-[1.3] font-semibold max-sm:text-[27px]'>
                  需要的信息，
                  <br />
                  清楚呈现。
                </h2>
              </div>
              <p className='mb-1 max-w-[430px] text-xs leading-6 text-[#6a776e]'>
                服务入口将常用信息与支持集中整理。从查看状态到管理账户，减少繁琐步骤，让每个环节都更容易掌握。
              </p>
            </div>
            <div className='mt-9 border-y border-[#d9e0d9]'>
              {infoRows.map((row) => (
                <article
                  className='grid min-h-[82px] grid-cols-[56px_minmax(160px,.7fr)_1.3fr_20px] items-center gap-5 border-b border-[#d9e0d9] last:border-b-0 max-sm:min-h-[90px] max-sm:grid-cols-[32px_1fr_20px] max-sm:gap-2.5 max-sm:py-3'
                  key={row.number}
                >
                  <span className='font-mono text-[10px] text-[#d06b56]'>
                    {row.number}
                  </span>
                  <h3 className='text-[13px] font-medium'>{row.title}</h3>
                  <p className='text-[11px] leading-5 text-[#6e7b72] max-sm:col-start-2'>
                    {row.description}
                  </p>
                  <HugeiconsIcon
                    className='justify-self-end text-[#4f6c57]'
                    icon={ArrowRight01Icon}
                    size={16}
                  />
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className='bg-[#1a2821]' id='contact'>
          <div className='mx-auto flex min-h-[155px] w-[min(1180px,calc(100%-48px))] items-center justify-between gap-6 max-md:w-[calc(100%-32px)] max-sm:flex-col max-sm:items-start max-sm:justify-center max-sm:py-7'>
            <div>
              <h2 className='text-[21px] font-semibold'>准备好开始了吗？</h2>
              <p className='mt-2 text-[11px] text-[#a0aca3]'>
                登录或创建账户，进入服务控制台。
              </p>
            </div>
            <Button
              className='h-10 bg-[#d6ff65] px-4 text-[#152018] hover:bg-[#e2ff8f]'
              render={<a href='https://ne.aineapi.com/zh-TW/sign-in' />}
            >
              创建账户 <HugeiconsIcon icon={ArrowRight01Icon} size={15} />
            </Button>
          </div>
        </section>
      </main>

      <footer className='bg-[#0b100e]'>
        <div className='mx-auto w-[min(1180px,calc(100%-48px))] py-6 max-md:w-[calc(100%-32px)]'>
          <div className='flex items-center justify-between gap-6 max-sm:flex-col max-sm:items-start max-sm:gap-5'>
            <a
              className='flex items-center gap-2.5 text-sm font-semibold'
              href='#home'
            >
              <span className='grid size-7 place-items-center rounded-md border border-[#d6ff65]/40 text-[#d6ff65]'>
                N
              </span>
              Něz Apǐ
            </a>
            <nav
              aria-label='法律与支持信息'
              className='flex flex-wrap justify-end gap-x-5 gap-y-3 text-[10px] text-[#a2aea4] max-sm:justify-start'
            >
              <Button
                className='h-auto rounded-none p-0 text-[10px] text-[#a2aea4] hover:bg-transparent hover:text-[#d6ff65]'
                onClick={() => showLegalPreview('用户协议')}
                variant='link'
              >
                用户协议
              </Button>
              <a
                className='hover:text-[#d6ff65]'
                href='https://ne.aineapi.com/zh-TW/privacy-policy'
              >
                隐私政策
              </a>
              <Button
                className='h-auto rounded-none p-0 text-[10px] text-[#a2aea4] hover:bg-transparent hover:text-[#d6ff65]'
                onClick={() => showLegalPreview('服务条款')}
                variant='link'
              >
                服务条款
              </Button>
              <Button
                className='h-auto rounded-none p-0 text-[10px] text-[#a2aea4] hover:bg-transparent hover:text-[#d6ff65]'
                onClick={() => showLegalPreview('Cookie 政策')}
                variant='link'
              >
                Cookie 政策
              </Button>
              <a className='hover:text-[#d6ff65]' href='#contact'>
                联系支持
              </a>
            </nav>
          </div>
          <Separator className='my-5 bg-white/10' />
          <div className='flex justify-between gap-3 text-[9px] text-[#6f7d73] max-sm:flex-col'>
            <span>© 2026 Něz Apǐ. All rights reserved.</span>
            <span>服务状态为设计示意。</span>
          </div>
        </div>
      </footer>

      <Dialog onOpenChange={setLegalOpen} open={legalOpen}>
        <DialogContent className='border-white/10 bg-[#151e1a] text-white sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>{legalTitle}</DialogTitle>
            <DialogDescription className='text-[#a1aca4]'>
              此页面为首页设计草图，正式文件内容及链接待服务方确认。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              className='bg-[#d6ff65] text-[#152018] hover:bg-[#e2ff8f]'
              onClick={() => setLegalOpen(false)}
            >
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
