/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useId } from 'react'

export function ChatWelcomeMark() {
  const id = useId()
  return (
    <svg
      aria-hidden='true'
      viewBox='0 0 80 72'
      fill='none'
      className='mx-auto mb-4 h-[58px] w-auto sm:h-16'
    >
      <defs>
        <linearGradient id={id + '-reply'} x1='0' y1='0' x2='1' y2='1'>
          <stop stopColor='#b69aff' />
          <stop offset='1' stopColor='#7547ed' />
        </linearGradient>
        <linearGradient id={id + '-chat'} x1='0' y1='0' x2='0.9' y2='1'>
          <stop stopColor='#4bd4fa' />
          <stop offset='.5' stopColor='#398aff' />
          <stop offset='1' stopColor='#4453e6' />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id}-reply)`}
        d='M36 24h17c11 0 19 7.6 19 18 0 5.2-2.2 9.4-6.2 13l1.4 7.6c.3 1.7-1.3 2.8-2.7 2.1l-9.6-5.1H42C31.4 59.6 24 52 24 42s4.2-18 12-18Z'
      />
      <path
        d='M28 12h12c11.7 0 20 8.4 20 19s-8.3 19-20 19H28l-12 7c-1.6.9-3.5-.4-3.1-2.3l1.9-9.3A18.9 18.9 0 0 1 8 31c0-10.6 8.3-19 20-19Z'
        fill={`url(#${id}-chat)`}
        className='stroke-background'
        strokeWidth='3'
        strokeLinejoin='round'
      />
      <path
        fill='white'
        d='M33 19.5c.3-1.2 2-1.2 2.3 0 1.6 6.5 3.7 8.7 10.1 10.2 1.2.3 1.2 2 0 2.3-6.4 1.5-8.5 3.7-10.1 10.2-.3 1.2-2 1.2-2.3 0C31.4 35.7 29.4 33.5 23 32c-1.2-.3-1.2-2 0-2.3 6.4-1.5 8.4-3.7 10-10.2Z'
      />
      <path
        fill='#9b78ff'
        d='M61 3q1.2 6.7 8 8-6.8 1.3-8 8-1.2-6.7-8-8 6.8-1.3 8-8Z'
      />
      <circle cx='9' cy='12' r='2' fill='#70c5ff' />
    </svg>
  )
}
