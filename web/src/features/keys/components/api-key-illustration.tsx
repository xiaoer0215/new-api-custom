import { useId } from 'react'

export function ApiKeyIllustration() {
  const id = useId()
  return (
    <svg
      aria-hidden='true'
      viewBox='0 0 360 136'
      className='text-primary pointer-events-none absolute inset-y-0 end-0 -z-10 hidden h-full w-[clamp(13rem,27cqi,25rem)] select-none @min-[1050px]/keys:block'
      fill='none'
    >
      <defs>
        <linearGradient id={`${id}-surface`} x2='0.8' y2='1'>
          <stop stopColor='var(--card)' />
          <stop
            offset='1'
            stopColor='color-mix(in srgb, currentColor 13%, var(--card))'
          />
        </linearGradient>
        <linearGradient id={`${id}-key`} x2='0.85' y2='1'>
          <stop stopColor='color-mix(in srgb, currentColor 60%, white)' />
          <stop offset='0.6' stopColor='currentColor' />
          <stop
            offset='1'
            stopColor='color-mix(in srgb, currentColor 83%, black)'
          />
        </linearGradient>
        <pattern
          id={`${id}-grid`}
          width='16'
          height='16'
          patternUnits='userSpaceOnUse'
        >
          <circle cx='1' cy='1' r='1' fill='currentColor' opacity='.15' />
        </pattern>
        <path
          id={`${id}-shape`}
          fillRule='evenodd'
          d='M-24-9a26 26 0 1 1 0 18H-47l-5 6h-8V9h-9l-5 6h-8V9h-9l-10-10 8-8Zm31 1a8 8 0 1 0 0 16 8 8 0 1 0 0-16Z'
        />
      </defs>
      <rect x='46' width='314' height='136' fill={`url(#${id}-grid)`} />
      <g stroke='currentColor' strokeWidth='1.25' strokeLinejoin='round'>
        <path
          opacity='.21'
          d='M3 70h54l20-20h56M51 94h28l14-14h30M235 95h32l19-19h74M244 44h42l16-16h53'
        />
        <path
          opacity='.3'
          strokeDasharray='3 5'
          d='M39 22h30l16 16h48m96 72h50l20-20h45'
        />
        <g fill='var(--card)' opacity='.65'>
          <circle cx='57' cy='70' r='3' />
          <circle cx='302' cy='28' r='3' />
          <circle cx='286' cy='76' r='3' />
        </g>
        <g transform='rotate(-9 167 64)'>
          <rect
            x='109'
            y='29'
            width='127'
            height='83'
            rx='10'
            fill='currentColor'
            opacity='.09'
          />
          <rect
            x='104'
            y='22'
            width='127'
            height='83'
            rx='10'
            fill={`url(#${id}-surface)`}
            strokeOpacity='.38'
          />
          <path d='M104 43h127' opacity='.2' />
          <g fill='currentColor' stroke='none' opacity='.5'>
            <circle cx='116' cy='33' r='2.25' />
            <circle cx='124' cy='33' r='2.25' />
            <circle cx='132' cy='33' r='2.25' />
          </g>
          <path
            d='m127 56-7 7 7 7m17-14 7 7-7 7m-5-17-7 20'
            strokeLinecap='round'
            strokeWidth='2.6'
            opacity='.82'
          />
          <path
            d='M163 59h44m-44 8h27M121 86h26'
            strokeLinecap='round'
            strokeWidth='4'
            opacity='.19'
          />
        </g>
      </g>
      <g transform='translate(240 62) rotate(-30)'>
        <use
          href={`#${id}-shape`}
          transform='translate(-3 6)'
          fill='currentColor'
          opacity='.13'
        />
        <use
          href={`#${id}-shape`}
          transform='translate(-1 3)'
          fill='color-mix(in srgb, currentColor 76%, black)'
        />
        <use
          href={`#${id}-shape`}
          fill={`url(#${id}-key)`}
          stroke='white'
          strokeOpacity='.56'
        />
        <path
          d='M-88-3h61m5-6a24 24 0 0 1 40-7'
          stroke='white'
          strokeWidth='2'
          strokeLinecap='round'
          opacity='.42'
        />
      </g>
      <path
        fill='currentColor'
        opacity='.6'
        d='M81 95q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8Zm175-83q1 5 6 6-5 1-6 6-1-5-6-6 5-1 6-6Z'
      />
    </svg>
  )
}
