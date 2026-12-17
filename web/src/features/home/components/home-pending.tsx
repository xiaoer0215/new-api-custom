/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useTranslation } from 'react-i18next'

export function HomePending() {
  const { t } = useTranslation()
  return (
    <main
      role='status'
      aria-label={t('Loading...')}
      className='mx-auto flex min-h-[65svh] max-w-5xl flex-col items-center justify-center gap-5 px-6'
    >
      <div
        aria-hidden
        className='bg-muted h-10 w-2/3 max-w-xl rounded-lg motion-safe:animate-pulse'
      />
      <div
        aria-hidden
        className='bg-muted h-4 w-full max-w-lg rounded-md motion-safe:animate-pulse'
      />
      <div
        aria-hidden
        className='bg-muted h-4 w-2/3 max-w-sm rounded-md motion-safe:animate-pulse'
      />
    </main>
  )
}
