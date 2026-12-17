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
import { FileText, Receipt, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout/components/public-layout'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useStatus } from '@/hooks/use-status'
import { isHttpUrl } from '@/lib/content-format'
import { cn } from '@/lib/utils'

import './legal-header.css'

import { LegalArticle } from './legal-article'
import type { LegalDocumentResponse } from './types'

const links = [
  {
    key: 'user-agreement',
    enabled: 'user_agreement_enabled',
    to: '/user-agreement',
    label: 'User Agreement',
    icon: FileText,
  },
  {
    key: 'privacy-policy',
    enabled: 'privacy_policy_enabled',
    to: '/privacy-policy',
    label: 'Privacy Policy',
    icon: ShieldCheck,
  },
  {
    key: 'topup-refund-policy',
    enabled: 'topup_refund_policy_enabled',
    to: '/topup-refund-policy',
    label: 'Top-up and Refund Policy',
    icon: Receipt,
  },
] as const

// Keep the decorative pattern stable while switching documents and themes.
const lights = Array.from({ length: 78 }, (_, index) => {
  const x = (index * 61) % 101
  const y = (index * index * 11 + index * 23) % 99
  return {
    left: `${x}%`,
    top: `${y}%`,
    width: 2 + (index % 4),
    animationDelay: `${-(index % 13)}s`,
    animationDuration: `${4 + (index % 5)}s`,
  }
})

type LegalDocumentProps = {
  title: string
  queryKey: (typeof links)[number]['key']
  fetchDocument: () => Promise<LegalDocumentResponse>
  emptyMessage: string
}

export function LegalDocument({
  title,
  queryKey,
  fetchDocument,
  emptyMessage,
}: LegalDocumentProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const visibleLinks = links.filter((link) => status?.[link.enabled])
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [queryKey],
    queryFn: fetchDocument,
    staleTime: 10 * 60 * 1000,
  })
  const content = data?.data?.trim() ?? ''
  let body
  if (isLoading) {
    body = (
      <div aria-busy className='space-y-4'>
        <Skeleton className='h-5 w-2/3' />
        <Skeleton className='h-4 w-full' />
      </div>
    )
  } else if (isError || data?.success === false) {
    body = (
      <div className='space-y-4'>
        <p>{data?.message || t('Request failed')}</p>
        <Button variant='outline' onClick={() => void refetch()}>
          {t('Retry')}
        </Button>
      </div>
    )
  } else if (!content) {
    body = <p className='text-muted-foreground'>{emptyMessage}</p>
  } else if (isHttpUrl(content)) {
    body = (
      <div className='space-y-4'>
        <p>
          {t(
            'The administrator configured an external link for this document.'
          )}
        </p>
        <Button
          render={
            <a href={content} target='_blank' rel='noopener noreferrer' />
          }
        >
          {t('View document')}
        </Button>
      </div>
    )
  } else {
    body = <LegalArticle key={queryKey} content={content} title={title} />
  }

  return (
    <PublicLayout>
      <header className='legal-header relative isolate mx-auto max-w-6xl overflow-hidden px-4 py-8 text-center sm:py-12'>
        <div aria-hidden='true' className='legal-header-lights'>
          {lights.map((style) => (
            <i key={style.left} style={style} />
          ))}
        </div>
        <h1 className='relative text-2xl font-semibold tracking-tight sm:text-[28px]'>
          {title}
        </h1>
      </header>
      <div
        className={cn(
          'mx-auto max-w-6xl items-start gap-6 px-1 py-4 md:gap-10 md:py-10',
          visibleLinks.length > 0 && 'grid md:grid-cols-[11rem_minmax(0,1fr)]'
        )}
      >
        {visibleLinks.length > 0 && (
          <nav
            aria-label={t('Legal')}
            className='bg-background sticky top-16 z-10 border-b py-2 md:border-0 md:py-0'
          >
            <h2 className='text-muted-foreground mb-3 hidden px-3 text-sm font-semibold md:block'>
              {t('Legal')}
            </h2>
            <div className='flex flex-wrap gap-1 md:flex-col'>
              {visibleLinks.map(({ key, to, label, icon: Icon }) => (
                <Link
                  key={key}
                  to={to}
                  aria-current={key === queryKey ? 'page' : undefined}
                  className={cn(
                    buttonVariants({ variant: 'ghost' }),
                    'h-10 justify-start gap-2 px-3',
                    key === queryKey && 'bg-muted text-foreground'
                  )}
                >
                  <Icon aria-hidden />
                  {t(label)}
                </Link>
              ))}
            </div>
          </nav>
        )}
        <div className='min-w-0'>{body}</div>
      </div>
    </PublicLayout>
  )
}
