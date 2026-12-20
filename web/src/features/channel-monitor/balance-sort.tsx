import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import type { MonitorBalanceSort } from './monitor-balance'

export function BalanceSort(props: {
  value: MonitorBalanceSort
  onChange: (value: MonitorBalanceSort) => void
}) {
  const { t } = useTranslation()
  let Icon = ArrowUpDown
  if (props.value === 'asc') Icon = ArrowUp
  if (props.value === 'desc') Icon = ArrowDown

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button
            variant='ghost'
            size='sm'
            className='h-7 gap-1 px-1.5 text-xs'
            aria-label={`${t('Sort')} · ${t('Balance')}`}
          />
        }
      >
        {t('Balance')}
        <Icon aria-hidden className='size-3.5' />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='min-w-36'>
        <DropdownMenuRadioGroup
          value={props.value}
          onValueChange={(value) => {
            if (value === 'default' || value === 'asc' || value === 'desc') {
              props.onChange(value)
            }
          }}
        >
          <DropdownMenuRadioItem value='desc'>
            <ArrowDown aria-hidden className='size-4' />
            {t('Descending')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value='asc'>
            <ArrowUp aria-hidden className='size-4' />
            {t('Ascending')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value='default'>
            <ArrowUpDown aria-hidden className='size-4' />
            {t('Default')}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
