import {
  ArrowRight01Icon,
  ArrowTurnBackwardIcon,
  ArrowUpRight01Icon,
  Download01Icon,
  File02Icon,
  GithubIcon,
  RefreshIcon,
  SlidersHorizontalIcon,
  Tick02Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useEffect, useState } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'

const repo = 'xiaoer0215/new-api-custom'
const latest = 'v1.0.6'
const installed = 'v1.0.5'
const previous = 'v1.0.4'
const repoUrl = `https://github.com/${repo}`
const stages = ['准备', '下载', '重启', '完成']
const stageText = [
  '正在准备更新',
  '正在下载发布版本',
  '正在等待服务重连',
  '安装完成',
]
const examples = [
  { label: '可更新', step: -1 },
  { label: '下载中', step: 1 },
  { label: '重连中', step: 2 },
  { label: '已完成', step: 3 },
] as const

type Operation = 'install' | 'rollback'

export default function CustomUpdateSketch() {
  const [currentVersion, setCurrentVersion] = useState(installed)
  const [previousVersion, setPreviousVersion] = useState(previous)
  const [step, setStep] = useState(-1)
  const [active, setActive] = useState<Operation | null>(null)
  const [confirmation, setConfirmation] = useState<Operation | null>(null)
  const [check, setCheck] = useState<'idle' | 'checking' | 'checked'>('idle')
  const [rolledBack, setRolledBack] = useState(false)
  const isBusy = step >= 0 && step < 3
  const isCurrent = currentVersion === latest

  useEffect(() => {
    if (!active) return

    const timer = window.setTimeout(() => {
      if (step < 2) {
        setStep(step + 1)
        return
      }

      setCurrentVersion(active === 'install' ? latest : previousVersion)
      setPreviousVersion(currentVersion)
      setRolledBack(active === 'rollback')
      setStep(3)
      setActive(null)
    }, [1000, 2400, 1750][step])

    return () => window.clearTimeout(timer)
  }, [active, currentVersion, previousVersion, step])

  useEffect(() => {
    if (check !== 'checking') return
    const timer = window.setTimeout(() => setCheck('checked'), 550)
    return () => window.clearTimeout(timer)
  }, [check])

  const rollback = confirmation === 'rollback'
  let statusText = stageText[step] ?? '等待安装'
  if (rolledBack) statusText = '回退完成'
  else if (active === 'rollback') statusText = '正在回退并重启服务'

  const checkLabel = {
    idle: '更新来源 · GitHub Releases',
    checking: '正在检查 GitHub 发布版本…',
    checked: '刚刚检查',
  }[check]

  return (
    <div className='bg-background text-foreground min-h-dvh'>
      <div className='bg-muted/35 border-b'>
        <div className='mx-auto flex min-h-13 max-w-[1144px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-8'>
          <div className='text-muted-foreground flex min-w-0 flex-wrap items-center gap-2 text-xs sm:text-sm'>
            <span>系统设置</span>
            <HugeiconsIcon icon={ArrowRight01Icon} size={12} />
            <span>运维</span>
            <HugeiconsIcon icon={ArrowRight01Icon} size={12} />
            <span className='text-foreground font-medium'>自定义更新源</span>
          </div>
          <span className='text-muted-foreground text-xs'>
            交互草图 · 模拟操作
          </span>
        </div>
      </div>

      <main className='mx-auto max-w-[1144px] px-4 pt-7 pb-12 sm:px-8 sm:pt-10'>
        <header className='mb-7 flex flex-wrap items-center justify-between gap-4 sm:mb-8'>
          <div className='flex min-w-0 items-center gap-3.5'>
            <div className='bg-primary/8 text-primary border-primary/15 grid size-10 shrink-0 place-items-center rounded-md border sm:size-11'>
              <HugeiconsIcon icon={SlidersHorizontalIcon} size={21} />
            </div>
            <div className='min-w-0'>
              <h1 className='text-xl leading-tight font-semibold sm:text-2xl'>
                自定义更新源
              </h1>
              <a
                className='text-muted-foreground hover:text-foreground mt-1 inline-flex max-w-full items-center gap-1.5 text-xs sm:text-sm'
                href={repoUrl}
                target='_blank'
                rel='noreferrer'
              >
                <HugeiconsIcon
                  icon={GithubIcon}
                  size={14}
                  className='shrink-0'
                />
                <span className='[overflow-wrap:anywhere]'>{repo}</span>
                <HugeiconsIcon
                  icon={ArrowUpRight01Icon}
                  size={12}
                  className='shrink-0'
                />
              </a>
            </div>
          </div>
          <Badge variant='success' className='h-6 gap-1.5'>
            <span className='size-1.5 rounded-full bg-current' />
            更新服务就绪
          </Badge>
        </header>

        <section
          aria-label='版本与更新操作'
          className='overflow-hidden rounded-lg border'
        >
          <div className='bg-muted/40 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-5 sm:gap-6 sm:px-6 sm:py-6'>
            <div className='min-w-0'>
              <p className='text-muted-foreground text-xs sm:text-sm'>
                当前版本
              </p>
              <p className='mt-1.5 font-mono text-2xl leading-tight font-semibold tabular-nums sm:text-3xl'>
                {currentVersion}
              </p>
            </div>
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              size={20}
              className='text-muted-foreground'
            />
            <div className='min-w-0'>
              <p className='text-muted-foreground text-xs sm:text-sm'>
                最新发布
              </p>
              <div className='mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5'>
                <p className='text-primary font-mono text-2xl leading-tight font-semibold tabular-nums sm:text-3xl'>
                  {latest}
                </p>
                <Badge
                  variant={isCurrent ? 'success' : 'outline'}
                  className={cn(
                    !isCurrent && 'border-primary/20 bg-primary/8 text-primary'
                  )}
                >
                  {isCurrent ? '已是最新' : '有可用更新'}
                </Badge>
              </div>
            </div>
          </div>
          <Separator />
          <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3 sm:px-6'>
            <span
              aria-live='polite'
              className='text-muted-foreground text-xs sm:text-sm'
            >
              {checkLabel}
            </span>
            <div className='flex flex-wrap items-center gap-2'>
              <Button
                type='button'
                variant='outline'
                className='h-9 px-3'
                disabled={isBusy || check === 'checking'}
                onClick={() => setCheck('checking')}
              >
                <HugeiconsIcon
                  icon={RefreshIcon}
                  className={cn(
                    check === 'checking' && 'motion-safe:animate-spin'
                  )}
                />{' '}
                检查更新
              </Button>
              <Button
                type='button'
                className='bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:border-primary focus-visible:ring-primary/30 h-9 px-3'
                disabled={isBusy || isCurrent || check === 'checking'}
                onClick={() => setConfirmation('install')}
              >
                <HugeiconsIcon icon={Download01Icon} /> 安装 {latest}
              </Button>
            </div>
          </div>
        </section>

        <div className='mt-8 grid min-w-0 gap-7 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:gap-0'>
          <section className='min-w-0 md:pe-9' aria-labelledby='release-title'>
            <div className='flex flex-wrap items-start justify-between gap-x-2 gap-y-1'>
              <h2
                id='release-title'
                className='flex items-center gap-2 text-base font-semibold'
              >
                <HugeiconsIcon
                  icon={File02Icon}
                  size={18}
                  className='text-muted-foreground'
                />{' '}
                更新日志
              </h2>
              <Button
                variant='ghost'
                size='sm'
                className='text-muted-foreground -me-2 -mt-0.5'
                render={
                  <a
                    href={`${repoUrl}/releases/tag/${latest}`}
                    target='_blank'
                    rel='noreferrer'
                  />
                }
              >
                查看 GitHub 发布 <HugeiconsIcon icon={ArrowUpRight01Icon} />
              </Button>
            </div>
            <Separator className='mt-3 mb-5' />
            <div className='border-primary/60 border-s-2 ps-4 sm:ps-5'>
              <p className='font-mono text-base font-semibold'>{latest}</p>
              <ul className='text-foreground/85 marker:text-primary mt-3 list-disc space-y-2 ps-4 text-sm leading-7'>
                <li>
                  整理自定义更新页的进度状态判断，统一处理无阶段信息和服务重启期间的进度提示。
                </li>
              </ul>
              <Button
                variant='link'
                size='sm'
                className='mt-2.5 h-auto px-0 py-1'
                render={
                  <a
                    href={`${repoUrl}/compare/${installed}...${latest}`}
                    target='_blank'
                    rel='noreferrer'
                  />
                }
              >
                查看完整改动 <HugeiconsIcon icon={ArrowUpRight01Icon} />
              </Button>
            </div>
          </section>

          <section
            className='min-w-0 border-t pt-6 md:border-s md:border-t-0 md:ps-8 md:pt-0'
            aria-labelledby='progress-title'
          >
            <h2 id='progress-title' className='text-base font-semibold'>
              更新进度
            </h2>
            <div className='mt-3 flex flex-wrap items-center justify-between gap-2'>
              <p
                role='status'
                className={cn(
                  'text-sm',
                  step === 3
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-muted-foreground'
                )}
              >
                {statusText}
              </p>
              {step >= 0 && (
                <span className='text-muted-foreground font-mono text-xs'>
                  {step + 1} / {stages.length}
                </span>
              )}
            </div>
            <Progress
              aria-label='更新阶段'
              aria-valuetext={statusText}
              value={Math.max(step, 0)}
              max={3}
              className='mt-3 [&_[data-slot=progress-indicator]]:motion-reduce:transition-none [&_[data-slot=progress-track]]:h-1.5'
            />
            <ol className='mt-2 grid grid-cols-4 gap-1 text-xs'>
              {stages.map((stage, index) => (
                <li
                  key={stage}
                  aria-current={index === step ? 'step' : undefined}
                  className={cn(
                    'text-muted-foreground',
                    index === 3 && 'text-end',
                    index === step && 'text-foreground font-semibold'
                  )}
                >
                  {stage}
                </li>
              ))}
            </ol>
            {step === 2 && (
              <Alert className='mt-4'>
                <AlertDescription>
                  服务正在重启，连接恢复后会继续检测结果。
                </AlertDescription>
              </Alert>
            )}
            <Separator className='mt-5 mb-4' />
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div>
                <p className='text-sm font-medium'>可回退版本</p>
                <p className='text-muted-foreground mt-1 font-mono text-xs'>
                  {previousVersion}
                </p>
              </div>
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={isBusy}
                onClick={() => setConfirmation('rollback')}
              >
                <HugeiconsIcon icon={ArrowTurnBackwardIcon} /> 回退版本
              </Button>
            </div>
          </section>
        </div>

        <footer className='text-muted-foreground mt-9 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4 text-xs'>
          <span>预览状态</span>
          <div className='flex flex-wrap gap-1.5' aria-label='模拟状态'>
            {examples.map(({ label, step: exampleStep }) => (
              <Button
                key={label}
                type='button'
                size='xs'
                variant={step === exampleStep && !active ? 'outline' : 'ghost'}
                aria-pressed={step === exampleStep && !active}
                onClick={() => {
                  setActive(null)
                  setCheck('idle')
                  setRolledBack(false)
                  setStep(exampleStep)
                  setCurrentVersion(exampleStep === 3 ? latest : installed)
                  setPreviousVersion(exampleStep === 3 ? installed : previous)
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </footer>
      </main>

      <AlertDialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader className='text-start'>
            <AlertDialogTitle>
              {rollback ? `回退到 ${previousVersion}` : `安装 ${latest}`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              当前版本为 {currentVersion}
              。切换后会重启服务。本次操作仅演示草图交互。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <Button
              type='button'
              variant={rollback ? 'destructive' : 'default'}
              onClick={() => {
                setRolledBack(false)
                setStep(0)
                setActive(confirmation)
                setConfirmation(null)
              }}
            >
              <HugeiconsIcon icon={Tick02Icon} /> 确认
              {rollback ? '回退' : '安装'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
